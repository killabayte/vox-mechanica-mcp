/**
 * The server: every tool with its checks around it, in this order. The input
 * schema, the rate limit, the allow list, the token, one request or one program,
 * the function `run` of the tool, the output schema, no token in the result, and its size.
 */

import { McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import type { CallToolResult, JsonSchemaType, StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { runProgram } from './command.js';
import type { Launch } from './command.js';
import { get } from './http.js';
import { isUsable, variablesOf } from './tool.js';
import type { Tool } from './tool.js';

export const RATE_LIMIT_CALLS = 60;
export const RATE_WINDOW_MS = 60_000;

/** Everything that can go wrong, and what the agent should do about it. */
export const ERRORS = {
  INVALID_INPUT: 'Correct the arguments so that they fit the input schema.',
  NOT_ALLOWED: 'The owner has not allowed this input. Stop and say so.',
  NOT_CONFIGURED: 'A token, a variable or a program that this tool needs is missing. Ask the operator to set it up.',
  RATE_LIMITED: 'Too many calls. Wait a minute before the next one.',
  UNAVAILABLE: 'The source does not establish the answer. Say so and do not guess.',
  SOURCE_ERROR: 'The source failed. Report it and do not guess.',
  LIMIT_EXCEEDED: 'The answer is too large. Ask for less if the input allows it.',
  TOOL_ERROR: 'The tool itself has a defect. Report it to its owner.',
} as const;
export type ErrorCode = keyof typeof ERRORS;

export interface ServerOptions {
  name: string;
  version: string;
  tools: readonly Tool[];
  /** The value of an environment variable. Only the names in the tool files and in `command.ts` are asked for. */
  variable: (name: string) => string | undefined;
  /** Milliseconds on a clock that does not go back. */
  now: () => number;
  /** Where requests for an address go, and what is started for a program. Only the check changes them, to its mock. */
  baseUrl?: (reviewed: string) => string;
  launch?: (reviewed: Launch) => Launch;
}

/** Returns the factory that a transport calls. The rate limit belongs to the process, not to one connection. */
export function createServerFactory({ name, version, tools, variable, now, baseUrl = (reviewed) => reviewed, launch = (reviewed) => reviewed }: ServerOptions): () => McpServer {
  const admit = rateLimiter(now);

  async function call(tool: Tool, input: Record<string, unknown>): Promise<CallToolResult> {
    if (!admit()) return failed('RATE_LIMITED');
    if (tool.allow !== 'any' && !tool.allow.some((rule) => Object.entries(rule).every(([field, value]) => input[field] === value))) {
      return failed('NOT_ALLOWED');
    }
    const { source } = tool;
    const secret = source.token === undefined ? undefined : variable(source.token.env);
    const missing = variablesOf(source).find((name) => !isUsable(variable(name)));
    if (missing !== undefined) {
      note(tool, `the environment variable ${missing} is not set, or its value cannot be used`);
      return failed('NOT_CONFIGURED');
    }
    const answer =
      source.kind === 'command'
        ? await runProgram(source, input, variable, tool.limits, launch)
        : await get(source, baseUrl(source.baseUrl), input, secret, tool.limits);
    if ('failure' in answer) {
      note(tool, answer.detail);
      return failed(answer.failure);
    }

    let value: unknown;
    try {
      value = tool.run(input, answer.body);
    } catch (error) {
      // The message can quote the answer, so only the kind of the error is noted.
      note(tool, `run stopped with ${error instanceof Error ? error.constructor.name : 'an error'}`);
      return failed('TOOL_ERROR');
    }
    if (value === null) return failed('UNAVAILABLE');
    const result = tool.output.safeParse(value);
    if (!result.success) {
      note(tool, `run returned what the output does not declare: ${result.error.issues.map((issue) => `${issue.code} at ${issue.path.join('.') || 'the top'}`).join(', ')}`);
      return failed('TOOL_ERROR');
    }
    const text = JSON.stringify(result.data);
    if (secret !== undefined && text.includes(JSON.stringify(secret).slice(1, -1))) {
      note(tool, 'the answer repeats the token in a field of the result');
      return failed('SOURCE_ERROR');
    }
    if (Buffer.byteLength(text, 'utf8') > tool.limits.resultBytes) return failed('LIMIT_EXCEEDED');
    return { content: [{ type: 'text', text }], structuredContent: result.data };
  }

  return () => {
    const server = new McpServer(
      { name, version },
      {
        cacheHints: { 'tools/list': { ttlMs: 0, cacheScope: 'private' } },
        // Standard output carries only the protocol.
        logger: { warn: (...args: unknown[]) => console.error(...args) },
      },
    );
    for (const tool of tools) {
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: reported<Record<string, unknown>>(tool.input, tool.inputJson, `INVALID_INPUT. ${ERRORS.INVALID_INPUT}`),
          outputSchema: reported<Record<string, unknown>>(tool.output, tool.outputJson, 'TOOL_ERROR'),
          annotations: { readOnlyHint: true, openWorldHint: true },
        },
        async (input) => call(tool, input),
      );
    }
    return server;
  };
}

/** An error for the agent: a fixed code and what to do next. Nothing from the source and nothing from the input. */
function failed(code: ErrorCode): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: code, next: ERRORS[code] }) }] };
}

/** One line for the operator on standard error. It never holds a value of the input, the answer or a token. */
function note(tool: Tool, text: string): void {
  console.error(`${tool.name}: ${text}`);
}

/** At most 60 calls in any 60 seconds for the whole process. A refused call is not counted. */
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

/** The reviewed JSON schema for the client, and Zod for the validation. A mismatch gives one fixed sentence that quotes nothing. */
function reported<T>(schema: z.ZodObject, json: Record<string, unknown>, sentence: string): StandardSchemaWithJSON<T, T> {
  const standard = fromJsonSchema<T>(json as JsonSchemaType)['~standard'];
  return {
    '~standard': {
      ...standard,
      validate: (value: unknown) => {
        const outcome = schema.safeParse(value);
        return outcome.success ? { value: outcome.data as T } : { issues: [{ message: sentence }] };
      },
    },
  };
}
