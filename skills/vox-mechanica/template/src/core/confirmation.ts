/**
 * The question to the person before a change. It shows the exact request. The
 * answer counts once, for this request only, and for five minutes. The request
 * waits here and never comes from outside: what goes through the agent's host
 * is a random name for it.
 */

import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { acceptedContent, inputRequired } from '@modelcontextprotocol/server';
import type { ClientCapabilities, InputRequiredResult, ServerContext } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Operation } from './http.js';
import type { HttpWrite } from './tool.js';

/** At most this many questions in a minute, so that nobody is tired into a yes. */
export const QUESTION_LIMIT = 2;
export const QUESTION_MS = 300_000;
const QUESTION_BYTES = 4 * 1024;

/** A request that waits for its answer. */
export interface Question {
  id: string;
  tool: string;
  input: Record<string, unknown>;
  operation: Operation;
  expiresAt: number;
}

const FORM = {
  type: 'object' as const,
  properties: { approve: { type: 'boolean' as const, title: 'I approve this exact change once.', default: false } },
};
const YES = z.strictObject({ approve: z.literal(true) });

/** The open questions of one connection. */
export class Questions {
  readonly #open = new Map<string, Question>();
  readonly #now: () => number;

  constructor(now: () => number) {
    this.#now = now;
  }

  /** Keeps the request and returns the question for the host. */
  ask(tool: string, input: Record<string, unknown>, operation: Operation, message: string): InputRequiredResult {
    for (const [id, { expiresAt }] of this.#open) if (this.#now() >= expiresAt) this.#open.delete(id);
    const id = randomBytes(32).toString('base64url');
    this.#open.set(id, { id, tool, input, operation, expiresAt: this.#now() + QUESTION_MS });
    return inputRequired({ inputRequests: { [id]: inputRequired.elicit({ message, requestedSchema: FORM }) }, requestState: id });
  }

  /** Takes a question out as soon as its name comes back, before anything else is looked at. So no answer counts twice. */
  take(id: string): Question | null {
    const question = this.#open.get(id) ?? null;
    this.#open.delete(id);
    return question;
  }

  /** Whether the person said yes to exactly this call, and in time. */
  isApproved(question: Question, tool: string, input: Record<string, unknown>, operation: Operation, { inputResponses, droppedInputResponseKeys = [], signal }: ServerContext['mcpReq']): boolean {
    return (
      isDeepStrictEqual([question.tool, question.input, question.operation], [tool, input, operation]) &&
      isDeepStrictEqual([...Object.keys(inputResponses ?? {}), ...droppedInputResponseKeys], [question.id]) &&
      acceptedContent(inputResponses, question.id, YES) !== undefined &&
      this.#now() < question.expiresAt &&
      !signal.aborted
    );
  }
}

/** The complete text of the question, or `undefined` when it is too long to be read. It is never shortened. */
export function questionText(tool: string, source: HttpWrite, { method, address, headers, body }: Operation): string | undefined {
  const shown = Object.entries(headers).map(([header, value]) => `\n  ${header}: ${value}`).join('') || ' none';
  const token = source.token === undefined ? 'none' : `${source.token.env}, in the header ${source.token.header ?? 'Authorization'}`;
  const text = [
    `Confirm one change by ${tool}`,
    `${method} ${address}\nHeaders:${shown}\nToken: ${token}`,
    `JSON body:\n${body}`,
    'Approve only if you have read the entire request and want this change.',
  ].join('\n\n');
  return Buffer.byteLength(text, 'utf8') > QUESTION_BYTES ? undefined : text;
}

/** Whether the host says that it can show a form. An empty declaration of the earlier revisions means forms. */
export function canAsk(capabilities: ClientCapabilities | undefined): boolean {
  const elicitation = capabilities?.elicitation;
  return elicitation !== undefined && (elicitation.form !== undefined || elicitation.url === undefined);
}
