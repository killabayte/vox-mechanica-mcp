/**
 * The server: every tool with its checks around it, in this order. The input
 * schema, the rate limit, the allow list, the token, one request or one program,
 * the function `run` of the tool, the output schema, no token in the result, and its size.
 * Before the request of a change stands the question to the person.
 */

import { isDeepStrictEqual } from 'node:util';
import { CLIENT_CAPABILITIES_META_KEY, McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import type { CallToolResult, ClientCapabilities, InputRequiredResult, JsonSchemaType, ServerContext, StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import type { z } from 'zod';
import { runProgram } from './command.js';
import type { Launch } from './command.js';
import { QUESTION_LIMIT, QUESTION_MS, Questions, canAsk, questionText } from './confirmation.js';
import type { Question } from './confirmation.js';
import { prepare, read, write } from './http.js';
import type { Answer } from './http.js';
import { isUsable, variablesOf } from './tool.js';
import type { HttpWrite, Tool } from './tool.js';

export const RATE_LIMIT_CALLS = 60;
export const RATE_WINDOW_MS = 60_000;

/** Everything that can go wrong, and what the agent should do about it. */
export const ERRORS = {
  INVALID_INPUT: 'Correct the arguments so that they fit the input schema.',
  NOT_ALLOWED: 'The owner has not allowed this input. Stop and say so.',
  NOT_CONFIGURED: 'A token, a variable or a program that this tool needs is missing. Ask the operator to set it up.',
  RATE_LIMITED: 'Too many calls. Wait a minute before the next one.',
  UNAVAILABLE: 'The source does not establish the answer. Say so and do not guess.',
  SOURCE_ERROR: 'The source failed or refused. Report it and do not guess.',
  LIMIT_EXCEEDED: 'The request or the answer is too large. Make it smaller if the input allows it.',
  NOT_CONFIRMED: 'There was no valid confirmation. This attempt sent no request. Stop and tell the person. Do not try again by yourself.',
  OUTCOME_UNKNOWN: 'The change may have been made. Do not repeat it. Ask the person to check the destination.',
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
  address?: (reviewed: string) => string;
  launch?: (reviewed: Launch) => Launch;
}

/** Returns the factory that a transport calls. The rate limit belongs to the process, not to one connection. */
export function createServerFactory({ name, version, tools, variable, now, address = (reviewed) => reviewed, launch = (reviewed) => reviewed }: ServerOptions): () => McpServer {
  const admit = rateLimiter(now, RATE_LIMIT_CALLS);
  const admitQuestion = rateLimiter(now, QUESTION_LIMIT);

  /** What stops a call before anything is prepared for it. */
  function refusal(tool: Tool, input: Record<string, unknown>): ErrorCode | undefined {
    if (tool.allow !== 'any' && !tool.allow.some((rule) => Object.entries(rule).every(([field, value]) => input[field] === value))) return 'NOT_ALLOWED';
    const missing = variablesOf(tool.source).find((name) => !isUsable(variable(name)));
    if (missing === undefined) return undefined;
    note(tool, `the environment variable ${missing} is not set, or its value cannot be used`);
    return 'NOT_CONFIGURED';
  }

  const secretOf = ({ source }: Tool): string | undefined => (source.token === undefined ? undefined : variable(source.token.env));

  /** One reading call. */
  async function look(tool: Tool, input: Record<string, unknown>): Promise<CallToolResult> {
    if (!admit()) return failed('RATE_LIMITED');
    const refused = refusal(tool, input);
    if (refused !== undefined) return failed(refused);
    const { source, limits } = tool;
    const secret = secretOf(tool);
    let answer: Answer;
    if (source.kind === 'command') {
      answer = await runProgram(source, input, variable, limits, launch);
    } else {
      const operation = prepare(source, input, secret);
      answer = 'failure' in operation ? operation : await read(operation, address(operation.address), limits);
    }
    if ('failure' in answer) {
      note(tool, answer.detail);
      return failed(answer.failure);
    }
    const result = resultOf(tool, input, answer.body, secret);
    return typeof result === 'string' ? failed(result) : result;
  }

  /** One change. The first round asks the person. The second one comes with the answer and sends the request, or does not. */
  async function change(tool: Tool, source: HttpWrite, input: Record<string, unknown>, question: Question | undefined, mcpReq: ServerContext['mcpReq'], questions: Questions, server: McpServer): Promise<CallToolResult | InputRequiredResult> {
    if (!question && !admit()) return failed('RATE_LIMITED');
    const refused = refusal(tool, input);
    if (refused !== undefined) return failed(refused);
    const secret = secretOf(tool);
    const operation = prepare(source, input, secret);
    if ('failure' in operation) {
      note(tool, operation.detail);
      return failed(operation.failure);
    }

    if (!question) {
      const text = questionText(tool.name, source, operation);
      if (text === undefined) return failed('LIMIT_EXCEEDED');
      if (secret !== undefined && text.includes(secret)) {
        note(tool, 'the question would show the token');
        return failed('INVALID_INPUT');
      }
      if (!canAsk(mcpReq.envelope === undefined ? server.server.getClientCapabilities() : (mcpReq.envelope as Record<string, unknown>)[CLIENT_CAPABILITIES_META_KEY] as ClientCapabilities | undefined)) {
        note(tool, 'this host cannot show the question to the person');
        return failed('NOT_CONFIRMED');
      }
      return admitQuestion() ? questions.ask(tool.name, input, operation, text) : failed('RATE_LIMITED');
    }

    if (!questions.isApproved(question, tool.name, input, operation, mcpReq)) return failed('NOT_CONFIRMED');
    const answer = await write(question.operation, address(question.operation.address), tool.limits);
    if ('failure' in answer) {
      note(tool, answer.detail);
      return failed(answer.failure);
    }
    const result = resultOf(tool, input, answer.body, secret);
    // The request was sent. Whatever is wrong with the answer, the change may be there.
    return typeof result === 'string' ? failed('OUTCOME_UNKNOWN') : result;
  }

  return () => {
    const questions = new Questions(now);
    const server = new McpServer(
      { name, version },
      {
        cacheHints: { 'tools/list': { ttlMs: 0, cacheScope: 'private' } },
        requestState: { verify: (id) => questions.take(id) },
        // For hosts of the earlier revisions the SDK sends the question itself: once, and for as long as it is valid.
        inputRequired: { maxRounds: 1, roundTimeoutMs: QUESTION_MS },
        // Standard output carries only the protocol.
        logger: { warn: (...args: unknown[]) => console.error(...args) },
      },
    );
    for (const tool of tools) {
      const { source } = tool;
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: reported<Record<string, unknown>>(tool.input, tool.inputJson, `INVALID_INPUT. ${ERRORS.INVALID_INPUT}`),
          outputSchema: checked(tool.outputJson),
          annotations: source.kind === 'http-write' ? { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true } : { readOnlyHint: true, openWorldHint: true },
        },
        async (input, { mcpReq }) => {
          // `null` is a name that no open question has: used, too old, or never given.
          const question = mcpReq.requestState<Question | null>();
          const isAnswer = question !== undefined || mcpReq.inputResponses !== undefined || mcpReq.droppedInputResponseKeys !== undefined;
          // An answer without its question, or for a tool that asks nothing, does nothing.
          if (isAnswer && (!question || source.kind !== 'http-write')) return failed('NOT_CONFIRMED');
          return source.kind === 'http-write' ? change(tool, source, input, question ?? undefined, mcpReq, questions, server) : look(tool, input);
        },
      );
    }
    return server;
  };
}

/** The declared fields of the answer for the agent, or what is wrong with them. */
function resultOf(tool: Tool, input: Record<string, unknown>, body: unknown, secret: string | undefined): CallToolResult | ErrorCode {
  try {
    const value = tool.run(input, body);
    if (value === null) return 'UNAVAILABLE';
    const result = tool.output.safeParse(value);
    if (!result.success) {
      note(tool, `run returned what the output does not declare: ${result.error.issues.map((issue) => `${issue.code} at ${issue.path.join('.') || 'the top'}`).join(', ')}`);
      return 'TOOL_ERROR';
    }
    // The agent sees this schema and can check the data against it, so a second look must change nothing and refuse nothing.
    if (!isDeepStrictEqual(tool.output.safeParse(result.data).data, result.data)) {
      note(tool, 'the output schema converts a value. Do this in run');
      return 'TOOL_ERROR';
    }
    const text = JSON.stringify(result.data);
    if (secret !== undefined && text.includes(JSON.stringify(secret).slice(1, -1))) {
      note(tool, 'the answer repeats the token in a field of the result');
      return 'SOURCE_ERROR';
    }
    if (Buffer.byteLength(text, 'utf8') > tool.limits.resultBytes) return 'LIMIT_EXCEEDED';
    return { content: [{ type: 'text', text }], structuredContent: result.data };
  } catch (error) {
    // The message can quote the answer, so only the kind of the error is noted.
    note(tool, `run or the output schema stopped with ${error instanceof Error ? error.constructor.name : 'an error'}`);
    return 'TOOL_ERROR';
  }
}

/** An error for the agent: a fixed code and what to do next. Nothing from the source and nothing from the input. */
function failed(code: ErrorCode): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: code, next: ERRORS[code] }) }] };
}

/** One line for the operator on standard error. It never holds a value of the input, the answer or a token. */
function note(tool: Tool, text: string): void {
  console.error(`${tool.name}: ${text}`);
}

/** At most `limit` in any 60 seconds for the whole process. What is refused is not counted. */
function rateLimiter(now: () => number, limit: number): () => boolean {
  const admitted: number[] = [];
  return () => {
    const time = now();
    while (admitted.length > 0 && time - admitted[0]! > RATE_WINDOW_MS) admitted.shift();
    if (admitted.length >= limit) return false;
    admitted.push(time);
    return true;
  };
}

/** The reviewed JSON schema of a result. `resultOf` has checked the data, and a refusal after that could hide a change that was made. */
function checked(json: Record<string, unknown>): StandardSchemaWithJSON<Record<string, unknown>, Record<string, unknown>> {
  const standard = fromJsonSchema<Record<string, unknown>>(json as JsonSchemaType)['~standard'];
  return { '~standard': { ...standard, validate: (value: unknown) => ({ value: value as Record<string, unknown> }) } };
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
