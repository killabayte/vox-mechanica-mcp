/**
 * The access card `ACCESS.md`: what every tool may read and what the agent
 * gets, in plain words. It is built from the definitions, so a change of
 * access is visible as a difference of the card.
 */

import { TIMEOUT_MS } from './http.js';
import { RATE_LIMIT_CALLS, RATE_WINDOW_MS } from './server.js';
import type { Tool } from './tool.js';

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

function section(tool: Tool): string[] {
  const { source } = tool;
  const query = Object.entries(source.query ?? {}).map(([key, value]) => `${key}=${value}`).join('&');
  const allowed =
    tool.allow === 'any'
      ? '**Any input that fits the schema**'
      : tool.allow.map((rule) => Object.entries(rule).map(([field, value]) => `\`${field}\` = \`${String(value)}\``).join(' and ')).join('<br>');
  const rows: [string, string][] = [
    ['Reads', `\`GET ${source.baseUrl}${source.path}${query === '' ? '' : `?${query}`}\``],
    ...Object.entries(source.headers ?? {}).map(([header, value]): [string, string] => [`Header ${header}`, code(value)]),
    ['Allowed', allowed],
    ['Agent sends', fields(tool.inputJson)],
    ['Agent receives', fields(tool.outputJson)],
    ['Token', source.token === undefined ? 'None is sent' : `From \`${source.token.env}\` in the header \`${source.token.header ?? 'Authorization'}\`, sent only to this address`],
    ['Size limits', `Answer of the API ${size(tool.limits.responseBytes)}, result for the agent ${size(tool.limits.resultBytes)}`],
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
    `**For every tool.** Reading only. One HTTPS request for a call, no redirects and no retries, ${TIMEOUT_MS / 1000} seconds at most. ${RATE_LIMIT_CALLS} calls in ${RATE_WINDOW_MS / 1000} seconds for the whole server. An input that is not valid or not allowed causes no request. Only the fields under "Agent receives" leave the server. Everyone who starts the server gets this access.`,
    '',
    ...tools.flatMap(section),
  ].join('\n');
}
