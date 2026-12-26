/**
 * What a tool is. One file in `src/tools/` describes one tool with
 * `defineTool`: what the agent may send, which request the core makes for it,
 * and which fields the agent gets back. A definition that is not complete or
 * not bounded stops the server before it serves a call.
 */

import { readdirSync } from 'node:fs';
import { z } from 'zod';

/** One HTTPS GET. The core builds and sends it. */
export interface HttpGet {
  kind: 'http-get';
  /** The HTTPS address of the API, written in full and without a trailing slash. */
  baseUrl: string;
  /** The path after the address. `{field}` takes one whole segment and is filled from the input. */
  path: string;
  /** Query parameters: a fixed text, or `{field}` for a field of the input. A field left out is not sent. */
  query?: Record<string, string>;
  /** Fixed headers, for example `Accept`. */
  headers?: Record<string, string>;
  /**
   * The environment variable that holds the token, and how the token is sent.
   * By default `Authorization: Bearer <token>`. Without this nothing is sent.
   */
  token?: { env: string; header?: string; prefix?: string };
}

export interface Limits {
  /** The largest answer of the API that is read, in bytes. */
  responseBytes: number;
  /** The largest answer for the agent, in bytes of JSON. */
  resultBytes: number;
}

export const DEFAULT_LIMITS: Limits = { responseBytes: 256 * 1024, resultBytes: 4 * 1024 };
const LARGEST_LIMITS: Limits = { responseBytes: 8 * 1024 * 1024, resultBytes: 64 * 1024 };

type Value = string | number | boolean;

export interface ToolDefinition<I extends z.ZodObject, O extends z.ZodObject> {
  /** Lower-case words joined by `_`, the same as the name of the file. */
  name: string;
  /** When the agent should use the tool, in one line. The model reads it. */
  description: string;
  /** What the agent sends: a `z.strictObject` whose texts and lists have a largest size. */
  input: I;
  /**
   * The permitted combinations of input values. A field that a rule leaves out
   * is held only by its schema. `'any'` permits every input that fits the schema.
   */
  allow: 'any' | readonly Partial<z.output<I>>[];
  source: HttpGet;
  /** What the agent gets: a `z.strictObject` whose texts and lists have a largest size. Nothing else leaves the server. */
  output: O;
  limits?: Partial<Limits>;
  /**
   * Turns the parsed answer of the API into the result. `null` means that the
   * answer does not establish what was asked. It makes no request of its own.
   */
  run(input: z.output<I>, body: unknown): z.input<O> | null;
}

/** A checked definition, as the core uses it. */
export interface Tool {
  name: string;
  description: string;
  input: z.ZodObject;
  inputJson: Record<string, unknown>;
  allow: 'any' | readonly Record<string, Value>[];
  source: HttpGet;
  output: z.ZodObject;
  outputJson: Record<string, unknown>;
  limits: Limits;
  run(input: Record<string, unknown>, body: unknown): unknown;
}

/** Headers that belong to the core or to the connection. */
const CORE_HEADERS = ['authorization', 'connection', 'content-length', 'cookie', 'host', 'transfer-encoding', 'accept-encoding', 'user-agent'];
const HEADER_NAME = /^[A-Za-z0-9-]+$/;
const PLACEHOLDER = /^\{([A-Za-z][A-Za-z0-9_]*)\}$/;
const LITERAL_SEGMENT = /^(?!\.{1,2}$)[A-Za-z0-9._~@:+,=-]+$/;

/** The field that a path segment or a query value stands for, or `undefined` for fixed text. */
export const fieldOf = (part: string): string | undefined => PLACEHOLDER.exec(part)?.[1];

export function defineTool<I extends z.ZodObject, O extends z.ZodObject>(definition: ToolDefinition<I, O>): Tool {
  const { name, description, input, output, source, allow } = definition;
  const wrong: string[] = [];
  const must = (holds: boolean, text: string): void => {
    if (!holds) wrong.push(text);
  };

  must(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(name) && name.length <= 64, 'name must be lower-case words joined by "_", at most 64 characters');
  must(/^[^\p{Cc}\p{Zl}\p{Zp}]{1,300}$/u.test(description), 'description must be one line of at most 300 characters');

  const inputJson = jsonSchema(input);
  const outputJson = jsonSchema(output);
  wrong.push(...unbounded(inputJson, 'input'), ...unbounded(outputJson, 'output'));

  const fields = input.shape as Record<string, z.ZodType>;
  const required = (inputJson['required'] ?? []) as string[];
  must(isReviewedAddress(source.baseUrl), 'source.baseUrl must be an HTTPS address written in full, without credentials, query, fragment or a trailing slash');
  must(source.path.startsWith('/'), 'source.path must begin with "/"');
  const segments = source.path.slice(1).split('/');
  for (const [index, segment] of segments.entries()) {
    // Only the end may be empty: `/` and `/items/{id}/` are addresses of their own.
    if (segment === '' && index === segments.length - 1) continue;
    const field = fieldOf(segment);
    if (field === undefined) must(LITERAL_SEGMENT.test(segment), `source.path has the segment "${segment}", which is neither plain text nor one {field}`);
    else must(required.includes(field), `source.path uses {${field}}, which is not a required field of the input`);
  }
  for (const [key, value] of Object.entries(source.query ?? {})) {
    const field = fieldOf(value);
    if (field === undefined) must(!/[{}]/.test(value), `source.query.${key} must be fixed text or one {field}`);
    else must(field in fields, `source.query.${key} uses {${field}}, which is not a field of the input`);
  }
  const tokenHeader = (source.token?.header ?? 'authorization').toLowerCase();
  for (const header of Object.keys(source.headers ?? {})) {
    must(HEADER_NAME.test(header), `source.headers has the name "${header}", which is not a header name`);
    must(![...CORE_HEADERS, tokenHeader].includes(header.toLowerCase()), `source.headers must not set ${header}: the core sets it`);
  }
  if (source.token !== undefined) {
    must(/^[A-Z][A-Z0-9_]*$/.test(source.token.env), 'source.token.env must be the name of an environment variable in capital letters');
    must(HEADER_NAME.test(tokenHeader) && (tokenHeader === 'authorization' || !CORE_HEADERS.includes(tokenHeader)), 'source.token.header is not a header that can carry a token');
  }

  if (allow !== 'any') {
    must(allow.length > 0, "allow must list what is permitted, or say 'any'");
    for (const rule of allow as readonly Record<string, unknown>[]) {
      must(Object.keys(rule).length > 0, "allow has an empty rule. Say 'any' to permit every valid input");
      for (const [field, value] of Object.entries(rule)) {
        const schema = fields[field];
        must(schema !== undefined && isValue(value) && schema.safeParse(value).data === value, `allow has a value for "${field}" that the input would not accept as it is written`);
      }
    }
  }

  const limits = { ...DEFAULT_LIMITS, ...definition.limits };
  for (const key of ['responseBytes', 'resultBytes'] as const) {
    must(Number.isInteger(limits[key]) && limits[key] > 0 && limits[key] <= LARGEST_LIMITS[key], `limits.${key} must be a whole number up to ${LARGEST_LIMITS[key]}`);
  }

  if (wrong.length > 0) throw new Error(`The tool "${name}" is not defined correctly:\n${wrong.map((text) => `- ${text}`).join('\n')}`);
  return { name, description, input, inputJson, allow, source, output, outputJson, limits, run: definition.run } as unknown as Tool;
}

/** Loads every built tool of a directory, in the order of their names. */
export async function loadTools(directory: URL): Promise<Tool[]> {
  const tools: Tool[] = [];
  for (const file of readdirSync(directory).filter((entry) => entry.endsWith('.js')).sort()) {
    const { default: tool } = (await import(new URL(file, directory).href)) as { default?: Tool };
    if (tool?.name === undefined) throw new Error(`src/tools/${file.replace(/\.js$/, '.ts')} has no default export made with defineTool.`);
    if (`${tool.name}.js` !== file) throw new Error(`The tool "${tool.name}" must be in src/tools/${tool.name}.ts.`);
    tools.push(tool);
  }
  if (tools.length === 0) throw new Error('There is no tool in src/tools/.');
  return tools;
}

const isValue = (value: unknown): value is Value => ['string', 'number', 'boolean'].includes(typeof value);

/** The schema as the agent sees it. `io: 'input'` keeps an object that is not strict visible as such. */
function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
  return json;
}

/** The places of a schema where an unlisted field, a text or a list of any size could pass. */
function unbounded(schema: unknown, place: string): string[] {
  const node = schema as Record<string, unknown>;
  const variants = (node['anyOf'] ?? node['oneOf']) as unknown[] | undefined;
  if (variants !== undefined) return variants.flatMap((variant) => unbounded(variant, place));
  if (node['enum'] !== undefined || 'const' in node) return [];
  switch (node['type']) {
    case 'object':
      return [
        ...(node['additionalProperties'] === false ? [] : [`${place} must be a z.strictObject`]),
        ...Object.entries((node['properties'] ?? {}) as Record<string, unknown>).flatMap(([key, child]) => unbounded(child, `${place}.${key}`)),
      ];
    case 'array':
      return [...(node['maxItems'] === undefined ? [`${place} needs a largest number of items: .max(n)`] : []), ...unbounded(node['items'] ?? {}, `${place}[]`)];
    case 'string':
      return node['maxLength'] === undefined ? [`${place} needs a largest length: .max(n)`] : [];
    case 'number':
    case 'integer':
    case 'boolean':
    case 'null':
      return [];
    default:
      return [`${place} has a type that the core cannot bound. Use strict objects, lists, texts, numbers, booleans and enums`];
  }
}

/** The address must be written exactly as it is used, so that what is reviewed is where the token goes. */
function isReviewedAddress(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.username === '' && url.password === '' && !value.endsWith('/') && value === url.origin + (url.pathname === '/' ? '' : url.pathname);
}
