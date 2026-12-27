/**
 * The one request that a tool makes: its address, its headers and its answer.
 * Nothing here can be changed from a file in `src/tools/`.
 */

import { request as httpRequest, validateHeaderValue } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pipeline } from 'node:stream';
import type { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { fieldOf } from './tool.js';
import type { ErrorCode } from './server.js';
import type { Body, HttpGet, HttpWrite, Limits } from './tool.js';

const USER_AGENT = 'vox-mechanica-mcp';

/** What came of a request or a program. Only `body` holds anything that it sent. */
export type Answer = { body: unknown } | Failure;

export class TooLarge extends Error {}

type Failure = { failure: ErrorCode; detail: string };

/** A complete request, before anything is sent. */
export interface Operation {
  method: string;
  address: string;
  /** The fixed headers of the tool. */
  headers: Record<string, string>;
  /** The header with the token. It is sent and never shown. */
  credential: Record<string, string>;
  /** The exact text of the body of a change. */
  body?: string;
}

/** The largest body of a change, in bytes. A person has to read it. */
export const BODY_BYTES = 2 * 1024;

/** Builds the one request of a tool for one input. `token` is the value of the variable that the source names. */
export function prepare(source: HttpGet | HttpWrite, input: Record<string, unknown>, token: string | undefined): Operation | Failure {
  const credential = tokenHeader(source, token);
  if (credential === undefined) return { failure: 'NOT_CONFIGURED', detail: 'the token cannot be sent in a header' };
  const address = addressFor(source, input);
  if (address === undefined) return { failure: 'INVALID_INPUT', detail: 'a value does not fit its place in the address' };
  // A copy: a request that waits for its answer must not change with the definition.
  const headers = { ...source.headers };
  if (source.kind === 'http-get') return { method: 'GET', address, headers, credential };
  if (token !== undefined && [...Object.values(input).map(String), JSON.stringify(source)].some((text) => text.includes(token))) {
    return { failure: 'INVALID_INPUT', detail: 'the request would show the token outside its header' };
  }
  const body = jsonText(filled(source.body, input));
  if (Buffer.byteLength(body, 'utf8') > BODY_BYTES) return { failure: 'LIMIT_EXCEEDED', detail: `the body is over ${BODY_BYTES} bytes` };
  return { method: source.method, address, headers, credential, body };
}

/** The body with the values of the input in their places. */
function filled(body: Body, input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body)
      .map(([key, value]): [string, unknown] => {
        if (typeof value === 'object' && value !== null) return [key, filled(value, input)];
        const field = typeof value === 'string' ? fieldOf(value) : undefined;
        return [key, field === undefined ? value : input[field]];
      })
      .filter(([, value]) => value !== undefined),
  );
}

/**
 * JSON that shows a person everything it holds: characters that are invisible,
 * change the direction of the text or look like a line or a space of their own
 * are written as `\uXXXX`. For the API it is the same value.
 */
function jsonText(value: unknown): string {
  // `JSON.stringify` has escaped the line breaks of the values. Those that are left belong to the layout.
  return JSON.stringify(value, null, 2).replace(/(?![\n ])[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/gu, (character) =>
    Array.from({ length: character.length }, (_, index) => `\\u${character.charCodeAt(index).toString(16).padStart(4, '0')}`).join(''),
  );
}

/**
 * The complete address for one input, or `undefined` when a value would change
 * the path, as `..` would, or is not valid Unicode. Every value is encoded and
 * takes exactly the place that the definition gives it.
 */
function addressFor(source: HttpGet | HttpWrite, input: Record<string, unknown>): string | undefined {
  const { baseUrl } = source;
  const used = [...source.path.split('/'), ...Object.values(source.query ?? {})].map(fieldOf).filter((field) => field !== undefined);
  // Half of a surrogate pair cannot be encoded.
  if (used.some((field) => /\p{Surrogate}/u.test(String(input[field] ?? '')))) return undefined;
  if (source.path.split('/').some((segment) => fieldOf(segment) !== undefined && String(input[fieldOf(segment)!]) === '')) return undefined;
  const path = source.path
    .split('/')
    .map((segment) => {
      const field = fieldOf(segment);
      return field === undefined ? segment : encodeURIComponent(String(input[field]));
    })
    .join('/');
  const url = new URL(baseUrl + path);
  // The parser removes `.` and `..`. A path that it changed is not the path that was reviewed.
  if (url.href !== baseUrl + path) return undefined;
  for (const [key, value] of Object.entries(source.query ?? {})) {
    const field = fieldOf(value);
    const sent = field === undefined ? value : input[field];
    if (sent !== undefined) url.searchParams.append(key, String(sent));
  }
  return url.href;
}

/** The header that carries the token, or `undefined` when the token cannot be sent as it is. */
function tokenHeader(source: HttpGet | HttpWrite, token: string | undefined): Record<string, string> | undefined {
  if (source.token === undefined) return {};
  const name = (source.token.header ?? 'authorization').toLowerCase();
  const value = `${source.token.prefix ?? (source.token.header === undefined ? 'Bearer ' : '')}${token}`;
  try {
    validateHeaderValue(name, value);
  } catch {
    return undefined;
  }
  return { [name]: value };
}

/** Makes a reading request and reads its JSON. `url` is where it goes. It never throws, and `detail` never quotes the API. */
export async function read(operation: Operation, url: string, limits: Limits): Promise<Answer> {
  try {
    const { status, text } = await requestOnce(operation, new URL(url), [200], limits);
    if (status === 404) return { failure: 'UNAVAILABLE', detail: 'the API answered 404' };
    if (status !== 200) return { failure: 'SOURCE_ERROR', detail: `the API answered ${status}` };
    try {
      return { body: JSON.parse(text) as unknown };
    } catch {
      return { failure: 'SOURCE_ERROR', detail: 'the answer is not JSON' };
    }
  } catch (error) {
    if (error instanceof TooLarge) return { failure: 'LIMIT_EXCEEDED', detail: `the answer is over ${limits.responseBytes} bytes` };
    return { failure: 'SOURCE_ERROR', detail: 'no complete answer arrived in time' };
  }
}

/** The answers with which an API says that it has not made the change. */
const REFUSED = [400, 401, 403, 404, 405, 415, 422];

/**
 * Sends a change once and reads its JSON. Only a clear refusal means that
 * nothing was changed. After anything else, such as a deadline or an answer
 * that cannot be read, nobody here knows it, so it is never sent again.
 */
export async function write(operation: Operation, url: string, limits: Limits): Promise<Answer> {
  try {
    const { status, text } = await requestOnce(operation, new URL(url), [200, 201], limits);
    if (REFUSED.includes(status)) return { failure: 'SOURCE_ERROR', detail: `the API refused the change with ${status}` };
    if (status !== 200 && status !== 201) return { failure: 'OUTCOME_UNKNOWN', detail: `the API answered ${status}` };
    return { body: JSON.parse(text) as unknown };
  } catch {
    return { failure: 'OUTCOME_UNKNOWN', detail: 'no complete JSON answer arrived in time' };
  }
}

/**
 * Sends one request on a connection of its own and returns the status and, for
 * a status in `answers`, the decoded body as UTF-8. The HTTP client of Node follows no
 * redirect and repeats nothing. The wait for the response ends with the
 * response, an error, a connection that closes without a response, or the
 * deadline. The request and its connection are destroyed at the deadline, on
 * an error, when the body is over the size limit, and after the answer.
 */
async function requestOnce(
  { method, headers, credential, body: sent }: Operation,
  url: URL,
  answers: number[],
  { responseBytes, timeoutMs }: Limits,
): Promise<{ status: number; text: string }> {
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const request = send(url, {
    method,
    agent: false,
    headers: {
      accept: 'application/json',
      ...Object.fromEntries(Object.entries(headers).map(([header, value]) => [header.toLowerCase(), value])),
      ...credential,
      ...(sent === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(sent, 'utf8') }),
      'accept-encoding': 'gzip',
      'user-agent': USER_AGENT,
    },
  });
  // An error that comes after the response has begun must not end the process.
  request.on('error', () => {});
  let giveUp: (reason: Error) => void = () => {};
  const answered = new Promise<IncomingMessage>((resolve, reject) => {
    giveUp = reject;
    request.once('response', resolve);
    request.once('error', reject);
    // For example an answer that switches protocols: the client closes the connection and reports nothing else.
    request.once('close', () => reject(new Error('The connection closed without a response.')));
  });
  let body: Readable | undefined;
  const timer = setTimeout(() => {
    const expired = new Error('The deadline has passed.');
    giveUp(expired);
    request.destroy(expired);
    body?.destroy(expired);
  }, timeoutMs);
  try {
    request.end(sent);
    const response = await answered;
    const status = response.statusCode ?? 0;
    if (!answers.includes(status)) return { status, text: '' };
    body = decodedBody(response);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let size = 0;
    for await (const chunk of body as AsyncIterable<Buffer>) {
      size += chunk.byteLength;
      if (size > responseBytes) throw new TooLarge();
      text += decoder.decode(chunk, { stream: true });
    }
    return { status, text: text + decoder.decode() };
  } finally {
    clearTimeout(timer);
    request.destroy();
    body?.destroy();
  }
}

/** The body as it was sent, or unpacked when the API used the one encoding that the request allows. */
function decodedBody(response: IncomingMessage): Readable {
  const encoding = response.headers['content-encoding']?.toLowerCase() ?? 'identity';
  if (encoding === 'identity') return response;
  if (encoding === 'gzip') return pipeline(response, createGunzip(), () => {});
  throw new Error('The response has an encoding that the request did not allow.');
}
