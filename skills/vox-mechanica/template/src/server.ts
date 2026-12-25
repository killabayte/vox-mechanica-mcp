/**
 * The server: one tool, the rate limit, the allow list and the two forms of a
 * result. Both entry points, the production one and the one of the check,
 * start this code.
 */

import { readFileSync } from 'node:fs';
import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import type { CallToolResult, JsonSchemaType, StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import type { Contract } from './contract.js';
import { GROUP_PATTERN, NAME_MAX_LENGTH, SERVICE_PATTERN, authorizationHeader, findOwnerTeam } from './operation.js';

export const TOOL_NAME = 'get_service_owner';
export const RATE_LIMIT_CALLS = 60;
export const RATE_WINDOW_MS = 60_000;

const INPUT_SCHEMA: JsonSchemaType = {
  type: 'object',
  properties: {
    service: {
      type: 'string',
      description: 'Exact name of the service in the catalog.',
      minLength: 1,
      maxLength: NAME_MAX_LENGTH,
      pattern: SERVICE_PATTERN,
    },
  },
  required: ['service'],
  additionalProperties: false,
};

const OUTPUT_SCHEMA: JsonSchemaType = {
  type: 'object',
  anyOf: [
    {
      properties: {
        service: { type: 'string', minLength: 1, maxLength: NAME_MAX_LENGTH, pattern: SERVICE_PATTERN },
        ownerTeam: { type: 'string', minLength: 1, maxLength: NAME_MAX_LENGTH, pattern: GROUP_PATTERN },
      },
      required: ['service', 'ownerTeam'],
      additionalProperties: false,
    },
    {
      properties: {
        code: { type: 'string', enum: ['RATE_LIMITED', 'NOT_ALLOWED', 'OWNER_UNAVAILABLE', 'SOURCE_UNAVAILABLE'] },
      },
      required: ['code'],
      additionalProperties: false,
    },
  ],
};

type Refusal = 'RATE_LIMITED' | 'NOT_ALLOWED' | 'OWNER_UNAVAILABLE' | 'SOURCE_UNAVAILABLE';
type Output = { service: string; ownerTeam: string } | { code: Refusal };

export interface ServerOptions {
  contract: Contract;
  /** Where the request goes. The production entry point passes the address of the contract. */
  baseUrl: string;
  token: string;
  /** Milliseconds on a clock that does not go back. */
  now: () => number;
}

/**
 * Returns the factory that `serveStdio` calls. The rate limit and the
 * Authorization header belong to the process, not to one instance of the server.
 */
export function createServerFactory({ contract, baseUrl, token, now }: ServerOptions): () => McpServer {
  const tool = contract.tools.get_service_owner;
  const allowed = new Set(tool.allow.map((entry) => entry.service));
  const authorization = authorizationHeader(token);
  const admit = rateLimiter(now);
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

  return () => {
    const server = new McpServer(
      { name: contract.server, version },
      {
        cacheHints: { 'tools/list': { ttlMs: 0, cacheScope: 'private' } },
        // Standard output carries only the protocol.
        logger: { warn: (...args: unknown[]) => console.error(...args) },
      },
    );
    server.registerTool(
      TOOL_NAME,
      {
        description: tool.description,
        inputSchema: reviewedSchema<{ service: string }>(INPUT_SCHEMA, 'the arguments do not match the input schema'),
        outputSchema: reviewedSchema<Output>(OUTPUT_SCHEMA, 'the result does not match the output schema'),
        annotations: { readOnlyHint: true },
      },
      async ({ service }) => {
        if (!admit()) return result({ code: 'RATE_LIMITED' });
        if (!allowed.has(service)) return result({ code: 'NOT_ALLOWED' });
        const lookup = await findOwnerTeam(baseUrl, authorization, service);
        return result('refusal' in lookup ? { code: lookup.refusal } : { service, ownerTeam: lookup.ownerTeam });
      },
    );
    return server;
  };
}

/** Structured data and one text block with the same compact JSON. A refusal is an error. */
function result(output: Output): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(output) }],
    structuredContent: output,
    ...('code' in output ? { isError: true } : {}),
  };
}

/**
 * Admits at most 60 calls in any 60 seconds. A rate-limited call is not
 * counted. Every admitted call counts, including one later refused by the
 * access check or the lookup. A call stops counting once more than 60 seconds
 * have passed since it.
 */
function rateLimiter(now: () => number): () => boolean {
  const admitted: number[] = [];
  return () => {
    const time = now();
    while (admitted.length > 0 && time - admitted[0]! > RATE_WINDOW_MS) admitted.shift();
    if (admitted.length >= RATE_LIMIT_CALLS) return false;
    admitted.push(time);
    return true;
  };
}

/**
 * A schema that the client receives as it is written here and that the SDK
 * validates with. A value that does not match is reported with one fixed
 * sentence, so the size of a rejection does not depend on what was sent.
 */
function reviewedSchema<T>(schema: JsonSchemaType, failure: string): StandardSchemaWithJSON<T, T> {
  const standard = fromJsonSchema<T>(schema)['~standard'];
  return {
    '~standard': {
      ...standard,
      validate: async (value: unknown) => {
        const outcome = await standard.validate(value);
        return outcome.issues === undefined ? outcome : { issues: [{ message: failure }] };
      },
    },
  };
}
