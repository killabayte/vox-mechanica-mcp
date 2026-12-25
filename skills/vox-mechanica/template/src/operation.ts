/**
 * The only supported operation, `GetEntityByName` of the Backstage catalog:
 * one bounded request and the owner rule, as `api/operation.md` describes them.
 * Nothing in this file can be changed from `access.json`.
 */

import { request as httpRequest, validateHeaderValue } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pipeline } from 'node:stream';
import type { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';

export const OPERATION_ID = 'GetEntityByName';
export const TOKEN_ENV = 'BACKSTAGE_TOKEN';

/** A service name: the input of the tool and the entries of the allow list. */
export const SERVICE_PATTERN = '^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$';
/** A group name that may leave the server as `ownerTeam`. */
export const GROUP_PATTERN = '^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$';
export const NAME_MAX_LENGTH = 63;

const GROUP_PREFIX = 'group:default/';
const GROUP_NAME = new RegExp(GROUP_PATTERN);
/** The path of the one request, after the base address. The service name follows as one encoded segment. */
export const ENTITY_PATH = '/entities/by-name/component/default/';
export const TIMEOUT_MS = 5_000;
export const MAX_RESPONSE_BYTES = 256 * 1024;

export type Lookup = { ownerTeam: string } | { refusal: 'OWNER_UNAVAILABLE' | 'SOURCE_UNAVAILABLE' };

const OWNER_UNAVAILABLE: Lookup = { refusal: 'OWNER_UNAVAILABLE' };
const SOURCE_UNAVAILABLE: Lookup = { refusal: 'SOURCE_UNAVAILABLE' };

/**
 * The value of the Authorization header. It is built once, at startup, so that
 * a token that cannot be sent as it is stops the server before it serves a
 * call. The messages never quote the token.
 */
export function authorizationHeader(token: string): string {
  if (token !== token.trim()) throw new Error(`The value of ${TOKEN_ENV} begins or ends with white space.`);
  const value = `Bearer ${token}`;
  try {
    validateHeaderValue('authorization', value);
  } catch {
    throw new Error(`The value of ${TOKEN_ENV} cannot be sent in an Authorization header.`);
  }
  return value;
}

/**
 * Makes the one request for a validated service name and applies the owner
 * rule. It never throws, and nothing the API sent is kept except a group name
 * that passed the rule.
 */
export async function findOwnerTeam(baseUrl: string, authorization: string, service: string): Promise<Lookup> {
  try {
    const url = new URL(`${baseUrl}${ENTITY_PATH}${encodeURIComponent(service)}`);
    const answer = await getOnce(url, authorization);
    if (answer.status === 404) return OWNER_UNAVAILABLE;
    if (answer.status !== 200) return SOURCE_UNAVAILABLE;
    const entity: unknown = JSON.parse(answer.text);
    if (!isRecord(entity)) return SOURCE_UNAVAILABLE;
    const ownerTeam = owningGroup(entity, service);
    return ownerTeam === undefined ? OWNER_UNAVAILABLE : { ownerTeam };
  } catch {
    return SOURCE_UNAVAILABLE;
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
async function getOnce(url: URL, authorization: string): Promise<{ status: number; text: string }> {
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  const request = send(url, {
    method: 'GET',
    agent: false,
    headers: { authorization, accept: 'application/json', 'accept-encoding': 'gzip' },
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
  }, TIMEOUT_MS);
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
      if (size > MAX_RESPONSE_BYTES) throw new Error('The response is over the size limit.');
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

/** The owner rule. Returns the group name, or `undefined` when a step does not hold. */
function owningGroup(entity: Record<string, unknown>, service: string): string | undefined {
  // 1. Entity match.
  const metadata = entity['metadata'];
  if (entity['kind'] !== 'Component' || !isRecord(metadata)) return undefined;
  if (metadata['namespace'] !== 'default' || metadata['name'] !== service) return undefined;

  // 2. Exactly one `ownedBy` relation. `spec.owner` is not read.
  const relations: unknown[] = Array.isArray(entity['relations']) ? entity['relations'] : [];
  const owners = relations.filter((relation) => isRecord(relation) && relation['type'] === 'ownedBy');
  if (owners.length !== 1) return undefined;

  // 3. A group in `default`, with the prefix written exactly so.
  const target = (owners[0] as Record<string, unknown>)['targetRef'];
  if (typeof target !== 'string' || !target.startsWith(GROUP_PREFIX)) return undefined;

  // 4. The group name.
  const name = target.slice(GROUP_PREFIX.length);
  return name.length >= 1 && name.length <= NAME_MAX_LENGTH && GROUP_NAME.test(name) ? name : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
