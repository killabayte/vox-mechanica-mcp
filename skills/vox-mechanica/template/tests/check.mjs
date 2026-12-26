/**
 * The check of the tools. Usage: `npm run check`.
 *
 * It starts the built server through the test entry point and calls every tool
 * with the MCP client of the SDK, against a mock API on the loopback address and
 * a stand-in for local programs. It needs no token and no network, and it starts
 * no program that a tool names.
 *
 * - The examples of a tool, `tests/tools/<name>.json`, say what must come back
 *   and which requests must be made. They are written from the agreed
 *   behaviour and not from the code. Nothing here works them out.
 * - What every tool must do is tried without examples: invalid inputs, a
 *   redirect, a failing, slow, oversized or unreadable answer, a missing variable,
 *   and the rate limit.
 * - `ACCESS.md` must be the card of the present definitions.
 *
 * Nothing in this file names a tool. A report says what differs and never
 * repeats what the server or the API sent.
 */

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { accessCard } from '../dist/core/card.js';
import { ERRORS, RATE_LIMIT_CALLS, RATE_WINDOW_MS } from '../dist/core/server.js';
import { loadTools } from '../dist/core/tool.js';
import { FAKE_TOKEN, startMockApi } from './mock-api.mjs';
import { REVISIONS } from './revisions.mjs';

const EXAMPLES = new URL('./tools/', import.meta.url);
const PLANTED = 'vox-canary-text';
const STRAY = 'vox-canary-stray';
const NO_PROGRAMS = process.platform === 'win32';
/** Headers that the core or the connection adds to every request. The examples do not repeat them. */
const EVERY_REQUEST = { 'user-agent': 'vox-mechanica-mcp', 'accept-encoding': 'gzip', connection: 'close' };

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads the examples of one tool and names what is missing in them. */
function readExamples(tool, problem) {
  const file = `tests/tools/${tool.name}.json`;
  let data;
  try {
    data = JSON.parse(readFileSync(new URL(`${tool.name}.json`, EXAMPLES), 'utf8'));
  } catch {
    problem(`${file} is missing or is not JSON`);
    return undefined;
  }
  const examples = Array.isArray(data.examples) ? data.examples : [];
  for (const [index, example] of examples.entries()) {
    const name = example.name ?? `example ${index + 1}`;
    if (typeof example.name !== 'string') problem(`${file}: ${name} has no name`);
    if (!isRecord(example.input)) problem(`${file}: "${name}" has no input`);
    if ((example.result === undefined) === (example.error === undefined)) problem(`${file}: "${name}" must have either a result or an error`);
    if (example.error !== undefined && !(example.error in ERRORS)) problem(`${file}: "${name}" expects an error that does not exist`);
    if (!Array.isArray(example.requests)) problem(`${file}: "${name}" does not list its requests`);
    else if (example.requests.length > 0 && example.response === undefined) problem(`${file}: "${name}" expects a request and has no response`);
  }
  if (!examples.some((example) => example.result !== undefined)) problem(`${file} has no example with a result`);
  if (!examples.some((example) => example.error === 'UNAVAILABLE')) problem(`${file} has no example of an answer that does not establish the result: UNAVAILABLE`);
  if (tool.allow !== 'any' && !examples.some((example) => example.error === 'NOT_ALLOWED')) problem(`${file} has no example of an input that is not allowed: NOT_ALLOWED`);
  return { headers: data.headers ?? {}, examples };
}

/** One input for each simple violation of the schema that the agent sees. */
function invalidInputs(schema, valid) {
  const found = [['a field that does not exist', { ...valid, vox_unknown: 'x' }]];
  for (const [field, node] of Object.entries(schema.properties ?? {})) {
    const without = { ...valid };
    delete without[field];
    if ((schema.required ?? []).includes(field)) found.push([`no ${field}`, without]);
    found.push([`${field} of another type`, { ...valid, [field]: { vox: 1 } }]);
    if (node.maxLength !== undefined) found.push([`${field} that is too long`, { ...valid, [field]: 'x'.repeat(node.maxLength + 1) }]);
    if (node.enum !== undefined) found.push([`${field} outside its list`, { ...valid, [field]: 'vox-unknown' }]);
  }
  return found;
}

/** How a tool result differs from the expected one. */
function resultDifferences(result, want) {
  if (!isRecord(result)) return ['the call gave no tool result'];
  const block = Array.isArray(result.content) && result.content.length === 1 ? result.content[0] : undefined;
  if (block?.type !== 'text') return ['the result is not exactly one text block'];
  if (want.error !== undefined) {
    if (result.isError !== true) return [`the result is not the error ${want.error}`];
    // The SDK words the refusal of an input that does not fit the schema. The core words all others.
    const refused = want.error === 'INVALID_INPUT' && block.text.startsWith('Input validation error') && block.text.includes(`INVALID_INPUT. ${ERRORS.INVALID_INPUT}`);
    const expected = refused || block.text === JSON.stringify({ error: want.error, next: ERRORS[want.error] });
    return [...(expected ? [] : [`the error is not ${want.error}`]), ...(result.structuredContent === undefined ? [] : ['the error carries data'])];
  }
  if (result.isError) return ['the result is an error'];
  const found = [];
  if (!isDeepStrictEqual(result.structuredContent, want.result)) found.push('the data is not the expected result');
  let parsed;
  try {
    parsed = JSON.parse(block.text);
  } catch {}
  if (!isDeepStrictEqual(parsed, want.result)) found.push('the text is not the JSON of the expected result');
  return found;
}

/** How a start of a program differs: the program with every argument, and the variables that it got. */
function startDifferences({ command, env }, wanted, index, token) {
  const held = Object.entries(env).filter(([, value]) => value.includes('vox-canary')).map(([name]) => name);
  return [
    ...(isDeepStrictEqual(command, wanted) ? [] : [`start ${index + 1} is not ${JSON.stringify(wanted)}`]),
    ...(isDeepStrictEqual(held, token === undefined ? [] : [token.env]) ? [] : [`start ${index + 1} got a variable that the tool does not name, or not its token`]),
  ];
}

/** How the recorded requests differ from the expected ones: number, method, complete address and every header. */
function requestDifferences(requests, wanted, headers, token) {
  if (requests.length !== wanted.length) return [`${requests.length} request(s) or start(s) instead of ${wanted.length}`];
  return requests.flatMap((request, index) => {
    if (request.command !== undefined) return startDifferences(request, wanted[index], index, token);
    const { host: _host, ...sent } = request.headers;
    const expected = Object.fromEntries(Object.entries({ accept: 'application/json', ...headers }).map(([name, value]) => [name.toLowerCase(), value.replace('<token>', FAKE_TOKEN)]));
    return [
      ...(request.line === wanted[index] ? [] : [`request ${index + 1} is not ${wanted[index]}`]),
      ...(isDeepStrictEqual(sent, { ...EVERY_REQUEST, ...expected }) ? [] : [`request ${index + 1} does not carry exactly the expected headers`]),
    ];
  });
}

/** Runs everything on one protocol revision and returns the problems of each tool. */
async function runRevision(tools, examplesOf, { revision, mode }, directory, seen) {
  const problems = new Map(tools.map((tool) => [tool.name, []]));
  const mock = await startMockApi();
  const clockFile = join(directory, `clock-${revision}`);
  let time = 0;

  async function withServer(setUp, use) {
    writeFileSync(clockFile, String(time));
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('./entry.mjs', import.meta.url))],
      env: { VOX_TEST_PORT: String(mock.port), VOX_TEST_CLOCK: clockFile, VOX_TEST_SETUP: setUp ? 'yes' : 'no', VOX_TEST_STRAY: STRAY },
      stderr: 'pipe',
    });
    let output = '';
    transport.stderr?.on('data', (chunk) => (output += chunk));
    const client = new Client({ name: 'vox-check', version: '1.0.0' }, { versionNegotiation: { mode } });
    try {
      await client.connect(transport, { timeout: 10_000 });
      if (client.getNegotiatedProtocolVersion() !== revision) throw new Error(`the server did not accept protocol revision ${revision}`);
      await use(client, () => output);
    } finally {
      await client.close().catch(() => {});
    }
  }

  /** One call: the response of the mock, the input, and what must come of it. */
  async function call(client, tool, label, { response, input, requests, headers, ...want }) {
    // On Windows no program starts, so what would start one has only this answer.
    if (NO_PROGRAMS && tool.source.kind === 'command' && requests.length > 0) [requests, want] = [[], { sameMinute: want.sameMinute, error: 'NOT_CONFIGURED' }];
    // Every call has a minute of its own, so the rate limit does not take part here.
    if (want.sameMinute !== true) writeFileSync(clockFile, String((time += RATE_WINDOW_MS + 1)));
    mock.prepare(response ?? { status: 500 });
    let result;
    try {
      result = await client.callTool({ name: tool.name, arguments: input }, { timeout: 10_000 });
    } catch {}
    const found = [...resultDifferences(result, want), ...requestDifferences(mock.requests, requests, headers, tool.source.token)];
    if (JSON.stringify(result ?? '').includes('vox-canary')) found.push('the token or the text of a failed answer reached the agent');
    seen.calls++;
    seen.largest = Math.max(seen.largest, Buffer.byteLength(JSON.stringify(result ?? ''), 'utf8'));
    for (const text of found) problems.get(tool.name).push(`${label}: ${text}`);
  }

  try {
    await withServer(true, async (client, errorOutput) => {
      const listed = (await client.listTools()).tools;
      for (const tool of tools) {
        const definition = listed.find((entry) => entry.name === tool.name);
        const { headers, examples } = examplesOf.get(tool.name);
        if (definition === undefined || definition.annotations?.readOnlyHint !== true) problems.get(tool.name).push('the server does not list it as a reading tool');
        for (const example of examples) await call(client, tool, `"${example.name}"`, { ...example, headers });

        const model = examples.find((example) => example.result !== undefined);
        const { input, requests } = model;
        const like = (response, want) => ({ input, requests, headers, response, ...want });
        for (const [label, invalid] of invalidInputs(definition?.inputSchema ?? {}, input)) {
          await call(client, tool, `an input with ${label}`, { input: invalid, requests: [], headers, error: 'INVALID_INPUT' });
        }
        const cases = [
          ...(tool.source.kind === 'command'
            ? [['a program that fails', like({ text: PLANTED, exit: [3, 4, 5, 6].find((code) => !tool.source.noAnswerCodes?.includes(code)) }, { error: 'SOURCE_ERROR' })]]
            : [
                ['a redirect', like({ status: 302, headers: { location: '/https/elsewhere.example/' } }, { error: 'SOURCE_ERROR' })],
                ['the answer 404', like({ status: 404, body: {} }, { error: 'UNAVAILABLE' })],
                ['the answer 500', like({ status: 500, body: { message: PLANTED } }, { error: 'SOURCE_ERROR' })],
              ]),
          ...(tool.source.format === 'text' ? [] : [['an answer that is not JSON', like({ text: PLANTED }, { error: 'SOURCE_ERROR' })]]),
          ['an answer that is too large', like({ text: ' '.repeat(tool.limits.responseBytes + 1) }, { error: 'LIMIT_EXCEEDED' })],
          ['no answer in time', like({ hang: true }, { error: 'SOURCE_ERROR' })],
        ];
        for (const [label, wanted] of cases) await call(client, tool, label, wanted);
      }

      // A request is quicker than a start of a program, and the limit is the same for both.
      const first = tools.find((tool) => tool.source.kind === 'http-get') ?? tools[0];
      const { headers, examples } = examplesOf.get(first.name);
      const model = { ...examples.find((example) => example.result !== undefined), headers, sameMinute: true };
      time += RATE_WINDOW_MS + 1;
      writeFileSync(clockFile, String(time));
      for (let index = 0; index < RATE_LIMIT_CALLS; index++) await call(client, first, `call ${index + 1} of a minute`, model);
      await call(client, first, 'a call over the rate limit', { input: model.input, requests: [], headers, sameMinute: true, error: 'RATE_LIMITED' });
      if (errorOutput().includes('vox-canary')) throw new Error('the token or the text of a failed answer appears on standard error');
    });

    await withServer(false, async (client) => {
      for (const tool of tools) {
        const { headers, examples } = examplesOf.get(tool.name);
        const model = examples.find((example) => example.result !== undefined);
        const missing = tool.source.token !== undefined || (tool.source.env ?? []).length > 0;
        await call(client, tool, 'a start without any variable', { ...model, headers, ...(missing ? { result: undefined, error: 'NOT_CONFIGURED', requests: [] } : {}) });
      }
    });
  } finally {
    mock.close();
  }
  return problems;
}

async function main() {
  const tools = await loadTools(new URL('../dist/tools/', import.meta.url));
  const problems = new Map(tools.map((tool) => [tool.name, []]));
  const general = [];

  const examplesOf = new Map(tools.map((tool) => [tool.name, readExamples(tool, (text) => problems.get(tool.name).push(text))]));
  for (const file of readdirSync(EXAMPLES)) {
    if (!tools.some((tool) => `${tool.name}.json` === file)) general.push(`tests/tools/${file} belongs to no tool`);
  }
  const { name } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  let card = '';
  try {
    card = readFileSync(new URL('../ACCESS.md', import.meta.url), 'utf8');
  } catch {}
  if (card !== accessCard(name, tools)) general.push('ACCESS.md is not the card of these tools: run "npm run card" and read the difference');

  const seen = { calls: 0, largest: 0 };
  // Incomplete examples cannot be run. Then only their gaps are reported.
  if ([...problems.values()].every((list) => list.length === 0)) {
    const directory = mkdtempSync(join(tmpdir(), 'vox-check-'));
    try {
      const runs = await Promise.all(REVISIONS.map(async (chosen) => [chosen.revision, await runRevision(tools, examplesOf, chosen, directory, seen)]));
      for (const [revision, found] of runs) for (const [tool, list] of found) problems.get(tool).push(...list.map((text) => `${text} (${revision})`));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }

  for (const [tool, list] of problems) {
    const count = examplesOf.get(tool)?.examples.length ?? 0;
    console.log(`${list.length === 0 ? 'ok    ' : 'FAILED'}  ${tool} · ${count} examples`);
    for (const text of list) console.log(`        - ${text}`);
  }
  console.log(`${general.length === 0 ? 'ok    ' : 'FAILED'}  the project`);
  for (const text of general) console.log(`        - ${text}`);
  const total = general.length + [...problems.values()].flat().length;
  console.log(`\n${seen.calls} calls on protocol revisions ${REVISIONS.map(({ revision }) => revision).join(' and ')}. Largest complete result: ${seen.largest} bytes.`);
  if (NO_PROGRAMS && tools.some((tool) => tool.source.kind === 'command')) console.log('Local programs need macOS or Linux: here the check only shows that such a tool starts nothing.');
  console.log(total === 0 ? 'The check passed.' : `The check failed: ${total} problem(s).`);
  return total === 0;
}

process.exitCode = 1;
try {
  if (await main()) process.exitCode = 0;
} catch (error) {
  console.log(`The check failed: ${error instanceof Error ? error.message : 'unexpected error'}`);
}
