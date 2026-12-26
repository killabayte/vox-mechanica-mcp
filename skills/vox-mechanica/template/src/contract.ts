/**
 * The contract `access.json`: its closed schema and the rules that the
 * supported operation adds. A file that does not pass stops the server.
 */

import { readFileSync } from 'node:fs';
import * as z from 'zod/v4';
import { NAME_MAX_LENGTH, OPERATION_ID, SERVICE_PATTERN, TOKEN_ENV } from './operation.js';

const SERVICE_NAME = new RegExp(SERVICE_PATTERN);
/**
 * The server name travels with every result, so its length counts towards the size of a result.
 * The check reads this limit to build the largest result that a contract permits.
 */
export const SERVER_NAME_MAX_LENGTH = 32;

const oneLine = z.string().regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u, 'Must be one line of text');

const contractSchema = z.strictObject({
  version: z.literal(1),
  server: z
    .string()
    .max(SERVER_NAME_MAX_LENGTH)
    .regex(SERVICE_NAME, 'Must consist of lower-case Latin letters, digits and hyphens'),
  upstream: z.strictObject({
    baseUrl: z
      .string()
      .refine(isReviewedAddress, 'Must be an HTTPS address written in full, without credentials, query, fragment or a trailing slash'),
    tokenEnv: z.literal(TOKEN_ENV),
  }),
  tools: z.strictObject({
    get_service_owner: z.strictObject({
      purpose: oneLine,
      description: z.string().regex(/^[\x20-\x7E]{1,160}$/, 'Must be one line of 1 to 160 printable ASCII characters'),
      // Both must name the supported operation, so they are equal to each other.
      operation: z.literal(OPERATION_ID),
      source: z.strictObject({ file: oneLine, operationId: z.literal(OPERATION_ID) }),
      allow: z
        .array(
          z.strictObject({
            service: z.string().max(NAME_MAX_LENGTH).regex(SERVICE_NAME, 'Must be a service name that the tool accepts'),
            reason: oneLine,
          }),
        )
        .refine((entries) => new Set(entries.map((entry) => entry.service)).size === entries.length, 'Must not list a service twice'),
      output: z.tuple([z.literal('service'), z.literal('ownerTeam')]),
      refusals: z.strictObject({
        outsideAllowList: z.literal('NOT_ALLOWED'),
        noMatchingEntityOrTeam: z.literal('OWNER_UNAVAILABLE'),
        upstreamFailure: z.literal('SOURCE_UNAVAILABLE'),
      }),
    }),
  }),
});

export type Contract = z.infer<typeof contractSchema>;

/** Reads and validates the contract. Throws with the reasons when it is not valid. */
export function readContract(file: URL): Contract {
  const text = readFileSync(file, 'utf8');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // The message of the parser can quote the file, so it is not passed on.
    throw new Error('access.json is not valid JSON.');
  }
  const result = contractSchema.safeParse(value);
  if (!result.success) throw new Error(`access.json is not valid.\n${z.prettifyError(result.error)}`);
  return result.data;
}

/**
 * The address must be written exactly as it is used, so that the reviewed text
 * and the destination of the token cannot differ.
 */
function isReviewedAddress(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === 'https:' &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '' &&
    !value.endsWith('/') &&
    value === url.origin + (url.pathname === '/' ? '' : url.pathname)
  );
}
