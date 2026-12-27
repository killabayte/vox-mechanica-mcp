/**
 * What a tool is. One file in `src/tools/` describes one tool with
 * `defineTool`: what the agent may send, which request or which program answers
 * it or makes the change, and which fields the agent gets back. A definition that is not complete or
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

/** One local program that only reads. The core starts it without a shell. */
export interface Command {
  kind: 'command';
  /** The name of the program, looked up in `PATH`, or its absolute path. */
  program: string;
  /** The arguments, each in its place: fixed text, or `{field}` for a whole argument from a required field of the input. */
  args: readonly string[];
  /** What the program writes: `run` gets the parsed JSON, or the text as it is. */
  format: 'json' | 'text';
  /** The exit codes that mean only "there is no such thing", as 404 does for an API. Any other code that is not 0 is a failure. */
  noAnswerCodes?: readonly number[];
  /** The folder in which it runs, as an absolute path. `/` by default. */
  cwd?: string;
  /** Further environment variables that it needs, by name. By itself it gets only what `command.ts` lists. */
  env?: readonly string[];
  /** The environment variable that holds a token for the program. A result that repeats its value is refused. */
  token?: { env: string };
}

/** The JSON body of a change: fixed values, and `{field}` for the whole value of a field, with its type. A field left out is not sent. */
export type Body = { readonly [key: string]: string | number | boolean | null | Body };

/**
 * One HTTPS request that changes something. The core sends it once, and only
 * after the person has confirmed exactly this request. The API must answer 200
 * or 201 with JSON when the change is complete.
 */
export interface HttpWrite extends Omit<HttpGet, 'kind'> {
  kind: 'http-write';
  method: 'POST' | 'PUT' | 'PATCH';
  body: Body;
}

export type Source = HttpGet | HttpWrite | Command;

export interface Limits {
  /** The longest wait for the answer, in milliseconds. */
  timeoutMs: number;
  /** The largest answer of the API or the program that is read, in bytes. */
  responseBytes: number;
  /** The largest answer for the agent, in bytes of JSON. */
  resultBytes: number;
}

export const DEFAULT_LIMITS: Limits = { timeoutMs: 5_000, responseBytes: 256 * 1024, resultBytes: 4 * 1024 };
const LARGEST_LIMITS: Limits = { timeoutMs: 30_000, responseBytes: 8 * 1024 * 1024, resultBytes: 64 * 1024 };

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
  source: Source;
  /** What the agent gets: a `z.strictObject` whose texts and lists have a largest size. Nothing else of the answer leaves the server. */
  output: O;
  limits?: Partial<Limits>;
  /**
   * Turns the answer of the API or the program into the result. `null` means that
   * the answer does not establish what was asked. It makes no request of its own.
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
  source: Source;
  output: z.ZodObject;
  outputJson: Record<string, unknown>;
  limits: Limits;
  run(input: Record<string, unknown>, body: unknown): unknown;
}

/** Headers that belong to the core or to the connection. */
const CORE_HEADERS = ['authorization', 'connection', 'content-length', 'cookie', 'host', 'transfer-encoding', 'accept-encoding', 'user-agent'];
/** Further headers that a change must not set: what the body is, and what would turn the method into another one. */
const WRITE_HEADERS = ['content-type', 'content-encoding', 'expect', 'x-http-method', 'x-http-method-override', 'x-method-override'];
const HEADER_NAME = /^[A-Za-z0-9-]+$/;
const HEADER_VALUE = /^[\t\x20-\x7e]+$/;
const PLACEHOLDER = /^\{([A-Za-z][A-Za-z0-9_]*)\}$/;
const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Programs that run whatever they are given. A script of your own is a program by its absolute path. */
const RUNNERS = ['sh', 'bash', 'dash', 'zsh', 'ksh', 'csh', 'tcsh', 'fish', 'cmd', 'powershell', 'pwsh', 'env', 'sudo', 'su', 'doas', 'xargs'];
/** The types of a field that can be an argument or a value in a body. */
const SINGLE = ['string', 'number', 'integer', 'boolean'];
const LITERAL_SEGMENT = /^(?!\.{1,2}$)[A-Za-z0-9._~@:+,=-]+$/;

/** The environment variables that a source needs. The person has to name them in the registration of the server. */
export const variablesOf = (source: Source): string[] => [...(source.kind === 'command' ? (source.env ?? []) : []), ...(source.token === undefined ? [] : [source.token.env])];

/** Whether the value of a needed variable can be used. A host that does not know a variable can pass its reference on as text: `${NAME}`. */
export const isUsable = (value: string | undefined): value is string => value !== undefined && value !== '' && value === value.trim() && !/^\$\{.*\}$/.test(value);

/** The field that a path segment, a query value or an argument stands for, or `undefined` for fixed text. */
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
  wrong.push(...(source.kind === 'command' ? commandProblems(source, inputJson) : httpProblems(source, fields, required)));

  if (source.kind === 'http-write') wrong.push(...writeProblems(source, inputJson, allow as 'any' | readonly Record<string, unknown>[]));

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
  for (const key of ['timeoutMs', 'responseBytes', 'resultBytes'] as const) {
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

/** What is wrong with the address, the headers or the token of a request. */
function httpProblems(source: HttpGet | HttpWrite, fields: Record<string, unknown>, required: string[]): string[] {
  const wrong: string[] = [];
  const must = (holds: boolean, text: string): void => {
    if (!holds) wrong.push(text);
  };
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
  const reserved = source.kind === 'http-write' ? [...CORE_HEADERS, ...WRITE_HEADERS] : CORE_HEADERS;
  const tokenHeader = (source.token?.header ?? 'authorization').toLowerCase();
  const names = Object.keys(source.headers ?? {}).map((header) => header.toLowerCase());
  must(new Set(names).size === names.length, 'source.headers has the same header twice');
  for (const [header, value] of Object.entries(source.headers ?? {})) {
    must(HEADER_NAME.test(header), `source.headers has the name "${header}", which is not a header name`);
    must(![...reserved, tokenHeader].includes(header.toLowerCase()), `source.headers must not set ${header}: the core sets it`);
    must(HEADER_VALUE.test(value), `source.headers.${header} must be plain text`);
  }
  if (source.token !== undefined) {
    must(/^[A-Z][A-Z0-9_]*$/.test(source.token.env), 'source.token.env must be the name of an environment variable in capital letters');
    must(HEADER_NAME.test(tokenHeader) && (tokenHeader === 'authorization' || !reserved.includes(tokenHeader)), 'source.token.header is not a header that can carry a token');
  }
  return wrong;
}

/** What is wrong with the method, the target or the body of a change. */
function writeProblems(source: HttpWrite, input: Record<string, unknown>, allow: 'any' | readonly Record<string, unknown>[]): string[] {
  const wrong: string[] = [];
  const must = (holds: boolean, text: string): void => {
    if (!holds) wrong.push(text);
  };
  const fields = (input['properties'] ?? {}) as Record<string, Record<string, unknown>>;
  const check = (node: unknown, place: string): void => {
    if (typeof node === 'string') {
      const field = fieldOf(node);
      if (field === undefined) must(!/[{}]/.test(node), `${place} must be fixed text or one {field}`);
      else must(SINGLE.includes(String(fields[field]?.['type'])), `${place} uses {${field}}, which is not a text, a number or a boolean of the input`);
    } else if (typeof node === 'object' && node !== null && !Array.isArray(node)) {
      for (const [key, value] of Object.entries(node)) {
        must(/^[^\p{C}{}]+$/u.test(key), `${place} has a key that is not plain text`);
        check(value, `${place}.${key}`);
      }
    } else {
      must(node === null || typeof node === 'boolean' || Number.isFinite(node), `${place} must be a text, a number, a boolean, null or an object of these`);
    }
  };
  must(['POST', 'PUT', 'PATCH'].includes(source.method), "source.method must be 'POST', 'PUT' or 'PATCH'");
  must(typeof source.body === 'object' && source.body !== null, 'source.body must be an object');
  check(source.body, 'source.body');
  const chosen = [...source.path.split('/'), ...Object.values(source.query ?? {})].map(fieldOf).filter((field) => field !== undefined);
  const isHeld = allow !== 'any' && allow.every((rule) => Object.keys(rule).some((field) => chosen.includes(field)));
  must(chosen.length === 0 || isHeld, `allow must name the permitted targets in every rule, because the input chooses a part of the address: ${chosen.join(', ')}`);
  return wrong;
}

/** What is wrong with a program or its arguments. */
function commandProblems(source: Command, input: Record<string, unknown>): string[] {
  const wrong: string[] = [];
  const must = (holds: boolean, text: string): void => {
    if (!holds) wrong.push(text);
  };
  const required = (input['required'] ?? []) as string[];
  const fields = (input['properties'] ?? {}) as Record<string, Record<string, unknown>>;
  const name = source.program.split('/').at(-1)!.toLowerCase().replace(/\.exe$/, '');
  must(/^[A-Za-z0-9._+-]+$/.test(source.program) || isAbsolutePath(source.program), 'source.program must be the name of a program or its absolute path');
  must(!RUNNERS.includes(name), `source.program must not be ${name}, which runs what it is given. Name the program itself, or your script by its absolute path`);
  for (const argument of source.args) {
    const field = fieldOf(argument);
    if (field === undefined) {
      const inside = Object.keys(fields).find((key) => argument.includes(`{${key}}`));
      must(inside === undefined, `source.args has "${argument}". {${inside}} must be a whole argument`);
      must(!argument.includes('\0'), 'source.args has an argument with a zero byte');
    } else {
      must(required.includes(field), `source.args uses {${field}}, which is not a required field of the input`);
      must(SINGLE.includes(String(fields[field]?.['type'])), `source.args uses {${field}}, which is not a text, a number or a boolean`);
    }
  }
  must(source.format === 'json' || source.format === 'text', "source.format must be 'json' or 'text'");
  must((source.noAnswerCodes ?? []).every((code) => Number.isInteger(code) && code > 0 && code < 256), 'source.noAnswerCodes must be exit codes from 1 to 255');
  must(source.cwd === undefined || source.cwd === '/' || isAbsolutePath(source.cwd), 'source.cwd must be an absolute path without a slash at the end');
  for (const variable of variablesOf(source)) {
    must(VARIABLE.test(variable), `"${variable}" is not the name of an environment variable`);
    must(variable !== 'LC_ALL', 'LC_ALL is always C and cannot be named');
  }
  return wrong;
}

/** An absolute path written as it is used, without `.` or `..`. */
const isAbsolutePath = (path: string): boolean => /^(?:\/(?!\.{1,2}(?:\/|$))[^/\0]+)+$/.test(path);

/** The address must be written exactly as it is used, so that what is reviewed is where the token goes. */
function isReviewedAddress(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.username === '' && url.password === '' && !value.endsWith('/') && value === url.origin + (url.pathname === '/' ? '' : url.pathname);
}
