/**
 * The access card `ACCESS.md`: who gets which access, in plain words on one
 * screen. A reviewer reads a change of access as a difference of the card.
 *
 * The card has two sources. The contract `access.json` gives the server, the
 * address, the tool and the allowed services. The description of the
 * supported operation, `api/operation.md`, gives the rows `Request`, `Limits`,
 * `Returns` and `Data`. The request and the numbers of that description must
 * be the ones of the code, or no card is built.
 */

import type { Contract } from './contract.js';
import { ENTITY_PATH, MAX_RESPONSE_BYTES, TIMEOUT_MS } from './operation.js';
import { RATE_LIMIT_CALLS, RATE_WINDOW_MS, TOOL_NAME } from './server.js';

/**
 * The size limits of the tool definition and of a tool result, in bytes. The
 * server does not enforce them. The check measures both and compares these
 * numbers with the ones of its acceptance data.
 */
export const SIZE_LIMITS = { toolDefinitionBytes: 2048, toolResultBytes: 512 };

/** The line that opens the block of card rows in the description of the operation. A line of three backticks closes it. */
const ROWS_START = '```text card-rows';
const ROWS_END = '```';
/** The rows that the description of the operation owns, in the order of the card. */
const OPERATION_ROWS = ['Request', 'Limits', 'Returns', 'Data'];

const LABEL_WIDTH = 13;
const LINE_WIDTH = 80;
/** A whole number with a comma between the thousands, the same on every machine. */
const number = (value: number): string => String(value).replace(/\B(?=(?:\d{3})+$)/g, ',');

/** One fact of the card. A value that does not fit is continued on the next lines, under the value. */
function row(label: string, value: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(' ')) {
    if (line !== '' && LABEL_WIDTH + line.length + 1 + word.length > LINE_WIDTH) {
      lines.push(line);
      line = word;
    } else {
      line = line === '' ? word : `${line} ${word}`;
    }
  }
  lines.push(line);
  return lines.map((text, index) => `${(index === 0 ? label : '').padEnd(LABEL_WIDTH)}${text}`);
}

/**
 * Reads the four rows from the text of `api/operation.md`. Throws when the
 * text does not hold exactly one block with exactly these rows, or when the
 * request or a limit in it is not what the code does.
 */
function operationRows(description: string): string[][] {
  const lines = description.split(/\r?\n/);
  const starts = lines.flatMap((line, index) => (line === ROWS_START ? [index] : []));
  if (starts.length !== 1) {
    throw new Error(`api/operation.md must hold exactly one block of card rows, and it holds ${starts.length}.`);
  }
  const first = starts[0]! + 1;
  const end = lines.indexOf(ROWS_END, first);
  const found = (end === -1 ? [] : lines.slice(first, end)).map((line) => /^(\S+) {2,}(\S.*)$/.exec(line));
  if (found.length !== OPERATION_ROWS.length || found.some((match, index) => match?.[1] !== OPERATION_ROWS[index])) {
    throw new Error(
      `The block of card rows in api/operation.md must hold the rows ${OPERATION_ROWS.join(', ')}, in this order, each on one line.`,
    );
  }
  const value = (index: number): string => found[index]![2]!;

  const request = `GET ${ENTITY_PATH}{service}`;
  if (value(0) !== request) {
    throw new Error(`The row Request of api/operation.md is not the request of the server: ${request}`);
  }
  const limits = `${RATE_LIMIT_CALLS} calls in ${RATE_WINDOW_MS / 1000} s per process · ${TIMEOUT_MS / 1000} s · ${MAX_RESPONSE_BYTES / 1024} KiB · no redirects`;
  if (value(1) !== limits) {
    throw new Error(`The row Limits of api/operation.md does not give the limits of the server: ${limits}`);
  }
  return OPERATION_ROWS.map((label, index) => row(label, value(index)));
}

/**
 * The complete text of `ACCESS.md` for a contract and the text of
 * `api/operation.md`. The values of both are written as they are, the services
 * in the order of the contract. The same input gives the same bytes.
 */
export function accessCard(contract: Contract, operationDescription: string): string {
  const tool = contract.tools.get_service_owner;
  const services =
    tool.allow.length === 0
      ? row('Services', 'None')
      : tool.allow.flatMap((entry, index) => row(index === 0 ? 'Services' : '', `${entry.service} — ${entry.reason}`));
  const card = [
    ...row('Server', contract.server),
    ...row('Access', 'Everyone who starts this configuration'),
    ...row('Source', contract.upstream.baseUrl),
    ...row('Credential', contract.upstream.tokenEnv),
    '',
    ...row('Tool', TOOL_NAME),
    ...row('Description', tool.description),
    ...row('Purpose', tool.purpose),
    ...services,
    ...operationRows(operationDescription).flat(),
    ...row('No request', `Invalid input · ${tool.refusals.outsideAllowList} · RATE_LIMITED`),
    ...row('After GET', `${tool.refusals.noMatchingEntityOrTeam} · ${tool.refusals.upstreamFailure}`),
    ...row(
      'Size limits',
      `Tool definition ${number(SIZE_LIMITS.toolDefinitionBytes)} bytes · result ${number(SIZE_LIMITS.toolResultBytes)} bytes`,
    ),
  ];
  return [
    '# Access card',
    '',
    'This card is built by `npm run card` from the contract [`access.json`](access.json) and the description of the supported operation, [`api/operation.md`](api/operation.md). Do not edit it by hand: the check compares it with a fresh build.',
    '',
    '```text',
    ...card,
    '```',
    '',
  ].join('\n');
}
