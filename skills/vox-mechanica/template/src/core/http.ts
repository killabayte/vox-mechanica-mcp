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
import type { HttpGet, Limits } from './tool.js';

const USER_AGENT = 'vox-mechanica-mcp';

/** What came of a request or a program. Only `body` holds anything that it sent. */
export type Answer = { body: unknown } | { failure: ErrorCode; detail: string };

export class TooLarge extends Error {}

/** Makes the one request of a tool. `baseUrl` is where it goes, `token` the value of the variable that the source names. */
export async function get(source: HttpGet, baseUrl: string, input: Record<string, unknown>, token: string | undefined, limits: Limits): Promise<Answer> {
  const credential = tokenHeader(source, token);
  if (credential === undefined) return { failure: 'NOT_CONFIGURED', detail: 'the token cannot be sent in a header' };
  const address = addressFor(source, baseUrl, input);
  if (address === undefined) return { failure: 'INVALID_INPUT', detail: 'a value does not fit its place in the address' };
  const headers = Object.fromEntries(Object.entries(source.headers ?? {}).map(([header, value]) => [header.toLowerCase(), value]));
  return getJson(address, { ...headers, ...credential }, limits.responseBytes, limits.timeoutMs);
}

/**
 * The complete address for one input, or `undefined` when a value would change
 * the path, as `..` would, or is not valid Unicode. Every value is encoded and
 * takes exactly the place that the definition gives it.
 */
function addressFor(source: HttpGet, baseUrl: string, input: Record<string, unknown>): URL | undefined {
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
  return url;
}

/** The header that carries the token, or `undefined` when the token cannot be sent as it is. */
function tokenHeader(source: HttpGet, token: string | undefined): Record<string, string> | undefined {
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

/** Makes the request and reads its JSON. It never throws, and `detail` never quotes the API. */
async function getJson(url: URL, headers: Record<string, string>, maxBytes: number, timeoutMs: number): Promise<Answer> {
  try {
    const { status, text } = await getOnce(url, headers, maxBytes, timeoutMs);
    if (status === 404) return { failure: 'UNAVAILABLE', detail: 'the API answered 404' };
    if (status !== 200) return { failure: 'SOURCE_ERROR', detail: `the API answered ${status}` };
    try {
      return { body: JSON.parse(text) as unknown };
    } catch {
      return { failure: 'SOURCE_ERROR', detail: 'the answer is not JSON' };
    }
  } catch (error) {
    if (error instanceof TooLarge) return { failure: 'LIMIT_EXCEEDED', detail: `the answer is over ${maxBytes} bytes` };
    return { failure: 'SOURCE_ERROR', detail: 'no complete answer arrived in time' };
  }
}

/**
 * Sends one GET on a connection of its own and returns the status and, for
 * status 200, the decoded body as UTF-8. The HTTP client of Node follows no
 * redirect and repeats nothing. The wait for the response ends with the
 * response, an error, a connection that closes without a response, or the
 * deadline. The request and its connection are destroyed at the deadline, on
 * an error, when the body is over the size limit, and after the answer.
 */
async function getOnce(url: URL, headers: Record<string, string>, maxBytes: number, timeoutMs: number): Promise<{ status: number; text: string }> {
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const request = send(url, {
    method: 'GET',
    agent: false,
    headers: { accept: 'application/json', ...headers, 'accept-encoding': 'gzip', 'user-agent': USER_AGENT },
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
    request.end();
    const response = await answered;
    const status = response.statusCode ?? 0;
    if (status !== 200) return { status, text: '' };
    body = decodedBody(response);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let size = 0;
    for await (const chunk of body as AsyncIterable<Buffer>) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new TooLarge();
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
