/**
 * The access card `ACCESS.md`: what every tool may read or change and what the
 * agent gets, in plain words. It is built from the definitions, so a change of
 * access is visible as a difference of the card.
 */

import { PASSED_ON } from './command.js';
import { QUESTION_LIMIT, QUESTION_MS } from './confirmation.js';
import { RATE_LIMIT_CALLS, RATE_WINDOW_MS } from './server.js';
import type { Command, HttpGet, HttpWrite, Tool } from './tool.js';

const size = (bytes: number): string => (bytes % 1024 === 0 ? `${bytes / 1024} KiB` : `${bytes} bytes`);
const cell = (text: string): string => text.replaceAll('|', '\\|');
const code = (text: string): string => (text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``);
/** What `words` says itself, and the bounds that Zod writes for every whole number. */
const SAID = ['type', 'maxLength', 'maxItems', 'items', 'properties', 'required', 'additionalProperties', 'description', 'default'];
const WHOLE = [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];

/** Every other rule of a schema, such as its pattern, so that no change of a rule stays out of the card. */
function rules(node: Record<string, unknown>): string {
  return Object.entries(node)
    .filter(([key, value]) => !SAID.includes(key) && !WHOLE.includes(value as number))
    .map(([key, value]) => `, ${key} ${code(typeof value === 'string' ? value : JSON.stringify(value))}`)
    .join('');
}

/** A schema in a few words: `text up to 63`, `list of up to 20: (name, state)`. */
function words(schema: unknown): string {
  const node = schema as Record<string, unknown>;
  const variants = (node['anyOf'] ?? node['oneOf']) as unknown[] | undefined;
  if (variants !== undefined) return variants.map(words).join(' or ');
  if (node['enum'] !== undefined) return `one of ${(node['enum'] as unknown[]).map(String).join(', ')}`;
  if ('const' in node) return `always ${String(node['const'])}`;
  if (node['type'] === 'array') return `list of up to ${String(node['maxItems'])}${rules(node)}: ${words(node['items'])}`;
  if (node['type'] === 'object') return `(${fields(node)})`;
  if (node['type'] === 'string') return `text up to ${String(node['maxLength'])}${rules(node)}`;
  return `${String(node['type'])}${rules(node)}`;
}

function fields(schema: Record<string, unknown>): string {
  const required = (schema['required'] ?? []) as string[];
  const entries = Object.entries((schema['properties'] ?? {}) as Record<string, unknown>);
  if (entries.length === 0) return 'nothing';
  return entries.map(([name, child]) => `\`${name}\`${required.includes(name) ? '' : ' (optional)'}: ${words(child)}`).join('; ');
}

/** An argument as one would type it. Nothing is ever given to a shell: the quotes are for the reader. */
const typed = (argument: string): string => (/^[A-Za-z0-9_./:=@%,+{}-]+$/.test(argument) ? argument : `'${argument.replaceAll("'", `'\\''`)}'`);

function requestRows(source: HttpGet | HttpWrite): [string, string][] {
  const query = Object.entries(source.query ?? {}).map(([key, value]) => `${key}=${value}`).join('&');
  return [
    [source.kind === 'http-write' ? 'Changes' : 'Reads', `\`${source.kind === 'http-write' ? source.method : 'GET'} ${source.baseUrl}${source.path}${query === '' ? '' : `?${query}`}\``],
    ...(source.kind === 'http-write' ? [['Sends', code(JSON.stringify(source.body))] satisfies [string, string]] : []),
    ...Object.entries(source.headers ?? {}).map(([header, value]): [string, string] => [`Header ${header}`, code(value)]),
    ['Token', source.token === undefined ? 'None is sent' : `From \`${source.token.env}\` in the header \`${source.token.header ?? 'Authorization'}\`, sent only to this address`],
  ];
}

function commandRows(source: Command): [string, string][] {
  return [
    ['Runs', code([source.program, ...source.args].map(typed).join(' '))],
    ['In the folder', code(source.cwd ?? '/')],
    ['Variables', `${['LC_ALL=C', ...PASSED_ON].map(code).join(', ')}${(source.env ?? []).length === 0 ? '' : `, and from the registration ${source.env!.map(code).join(', ')}`}`],
    ['Token', source.token === undefined ? 'None is passed on' : `From \`${source.token.env}\`, passed on to this program`],
  ];
}

function section(tool: Tool): string[] {
  const { source, limits } = tool;
  const allowed =
    tool.allow === 'any'
      ? '**Any input that fits the schema**'
      : tool.allow.map((rule) => Object.entries(rule).map(([field, value]) => `\`${field}\` = \`${String(value)}\``).join(' and ')).join('<br>');
  const rows: [string, string][] = [
    ...(source.kind === 'command' ? commandRows(source) : requestRows(source)),
    ...(source.kind === 'http-write'
      ? [
          [
            'Confirmation',
            `The server asks for confirmation before every change. It sends the request only after an affirmative answer. Your agent or a hook can answer without showing you the form. At most ${QUESTION_LIMIT} questions in ${RATE_WINDOW_MS / 1000} seconds, each valid for ${QUESTION_MS / 60_000} minutes and for one request`,
          ] satisfies [string, string],
        ]
      : []),
    ['Allowed', allowed],
    ['Agent sends', fields(tool.inputJson)],
    ['Agent receives', fields(tool.outputJson)],
    ['Limits', `${limits.timeoutMs / 1000} seconds, answer ${size(limits.responseBytes)}, result for the agent ${size(limits.resultBytes)}`],
  ];
  return [`## \`${tool.name}\``, '', tool.description, '', '| | |', '|---|---|', ...rows.map(([label, value]) => `| **${label}** | ${cell(value)} |`), ''];
}

/** The complete text of `ACCESS.md`. The same definitions give the same bytes. */
export function accessCard(server: string, tools: readonly Tool[]): string {
  return [
    `# Access of \`${server}\``,
    '',
    'Built by `npm run card` from the files in `src/tools/`. Do not edit it by hand: the check compares it with a fresh build.',
    '',
    `**For every tool.** One HTTPS request or one start of a local program for a call, no redirects and no retries. ${RATE_LIMIT_CALLS} calls in ${RATE_WINDOW_MS / 1000} seconds for the whole server. An input that is not valid or not allowed causes neither. Of the answer from the API or the program the agent gets only the fields under "Agent receives". Everyone who starts the server gets this access.`,
    '',
    ...(tools.some((tool) => tool.source.kind === 'command')
      ? ['**Local programs** run with the rights of the person who starts the server. The core fixes which program starts and with which arguments. What the program then does, and which settings of yours it reads, is up to the program.', '']
      : []),
    ...(tools.some((tool) => tool.source.kind === 'http-write')
      ? ['**Changes** are made by the tools with a row "Changes". The other tools for an API only read, with GET.', '']
      : []),
    ...tools.flatMap(section),
  ].join('\n');
}
