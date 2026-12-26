/**
 * The protections of the core, tried with tools that are wrong on purpose.
 * Part of `npm run check`. A new tool needs no change here.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { z } from 'zod';
import { accessCard } from '../dist/core/card.js';
import { createServerFactory } from '../dist/core/server.js';
import { defineTool } from '../dist/core/tool.js';
import { mockAddress, mockLaunch, startMockApi } from './mock-api.mjs';

const text = z.string().max(20);
const good = {
  name: 'fixture',
  description: 'A tool of the test.',
  input: z.strictObject({ id: text, page: z.int().optional() }),
  allow: 'any',
  source: { kind: 'http-get', baseUrl: 'https://api.example.org/v1', path: '/items/{id}', query: { page: '{page}', kind: 'a b' } },
  output: z.strictObject({ id: text }),
  run: (input, body) => ({ id: body.id }),
};
const source = (changes) => ({ source: { ...good.source, ...changes } });

let mock;
before(async () => (mock = await startMockApi()));
after(() => mock.close());

/** Calls one tool through a client in this process. */
async function call(definition, input, response, token, launch = (reviewed) => mockLaunch(mock.port, reviewed)) {
  mock.prepare(response);
  const server = createServerFactory({ name: 'test', version: '0', tools: [defineTool({ ...good, ...definition })], variable: (name) => (name === 'A_TOKEN' ? token : name === 'MISSING' ? undefined : `value of ${name}`), now: () => 0, baseUrl: (reviewed) => mockAddress(mock.port, reviewed), launch })();
  const client = new Client({ name: 'test', version: '0' });
  const [here, there] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(there), client.connect(here)]);
  try {
    const result = await client.callTool({ name: 'fixture', arguments: input });
    return result.isError ? /[A-Z]+_[A-Z]+|UNAVAILABLE/.exec(result.content[0].text)[0] : result.structuredContent;
  } finally {
    await client.close();
  }
}

test('a value takes one encoded place of the address', async () => {
  assert.deepEqual(await call({}, { id: 'a/b?c#d%2e', page: 2 }, { body: { id: 'x' } }), { id: 'x' });
  assert.equal(mock.requests[0].line, 'GET https://api.example.org/v1/items/a%2Fb%3Fc%23d%252e?page=2&kind=a+b');
});

test('an optional field that is left out is not sent', async () => {
  await call({}, { id: 'a' }, { body: { id: 'x' } });
  assert.equal(mock.requests[0].line, 'GET https://api.example.org/v1/items/a?kind=a+b');
});

test('a value that would change the path causes no request', async () => {
  for (const id of ['.', '..', '', '\ud800']) {
    assert.equal(await call({}, { id }, { body: { id: 'x' } }), 'INVALID_INPUT');
    assert.equal(mock.requests.length, 0);
  }
  // An empty list is an empty text too. It must not turn one item into the whole collection.
  assert.equal(await call({ input: z.strictObject({ id: z.array(text).max(3), page: z.int().optional() }) }, { id: [] }, { body: { id: 'x' } }), 'INVALID_INPUT');
  assert.equal(mock.requests.length, 0);
  assert.equal(await call(source({ path: '/items', query: { q: '{id}' } }), { id: '\ud800' }, { body: { id: 'x' } }), 'INVALID_INPUT');
  assert.equal(mock.requests.length, 0);
});

test('an address may end with a slash', async () => {
  await call(source({ path: '/items/{id}/', query: {} }), { id: 'a' }, { body: { id: 'x' } });
  assert.equal(mock.requests[0].line, 'GET https://api.example.org/v1/items/a/');
  await call(source({ path: '/', query: { format: 'json' } }), { id: 'a' }, { body: { id: 'x' } });
  assert.equal(mock.requests[0].line, 'GET https://api.example.org/v1/?format=json');
});

test('a rule permits its combination and nothing else', async () => {
  const allow = [{ id: 'a', page: 1 }, { id: 'b' }];
  assert.deepEqual(await call({ allow }, { id: 'a', page: 1 }, { body: { id: 'x' } }), { id: 'x' });
  assert.deepEqual(await call({ allow }, { id: 'b', page: 7 }, { body: { id: 'x' } }), { id: 'x' });
  for (const input of [{ id: 'a', page: 2 }, { id: 'a' }, { id: 'c', page: 1 }]) {
    assert.equal(await call({ allow }, input, { body: { id: 'x' } }), 'NOT_ALLOWED');
    assert.equal(mock.requests.length, 0);
  }
});

test('the token goes into the named header, and a token that is not usable stops the call', async () => {
  const token = { env: 'A_TOKEN', header: 'PRIVATE-TOKEN' };
  assert.deepEqual(await call(source({ token }), { id: 'a' }, { body: { id: 'x' } }, 'secret'), { id: 'x' });
  assert.equal(mock.requests[0].headers['private-token'], 'secret');
  assert.equal(mock.requests[0].headers.authorization, undefined);
  for (const value of [undefined, '', ' secret', 'sec\nret', '${A_TOKEN}']) {
    assert.equal(await call(source({ token }), { id: 'a' }, { body: { id: 'x' } }, value), 'NOT_CONFIGURED');
    assert.equal(mock.requests.length, 0);
  }
});

test('a result that repeats the token is refused', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  for (const secret of ['vox-secret', 'vox"sec\\ret']) {
    assert.equal(await call(source({ token: { env: 'A_TOKEN' } }), { id: 'a' }, { body: { id: `x-${secret}` } }, secret), 'SOURCE_ERROR');
  }
  assert.ok(!JSON.stringify(log.mock.calls.map((entry) => entry.arguments)).includes('vox'));
});

test('every change of access changes the card', () => {
  const card = (change) => accessCard('test', [defineTool({ ...good, ...change })]);
  const input = (id, page = z.int().optional()) => ({ input: z.strictObject({ id, page }) });
  const cards = [
    {},
    input(text.regex(/^team-.+$/)),
    input(text.regex(/^.+$/)),
    input(text.regex(/^a/).regex(/b$/)),
    input(text.min(2)),
    input(z.enum(['a', 'b'])),
    input(text, z.int().max(5).optional()),
    input(text, z.int().max(50).optional()),
    { allow: [{ id: 'a' }] },
    { output: z.strictObject({ id: text.regex(/^a+$/) }) },
    source({ headers: { 'X-Org-ID': '1' } }),
    source({ headers: { 'X-Org-ID': '2' } }),
    source({ query: { page: '{page}', kind: 'c' } }),
    source({ token: { env: 'A_TOKEN' } }),
    source({ token: { env: 'A_TOKEN', header: 'X-Key' } }),
    { limits: { resultBytes: 10 } },
    { limits: { timeoutMs: 10 } },
    program(),
    program({ program: '/usr/bin/fixture' }),
    program({ args: ['show', '{id}'] }),
    program({ args: ['show', '--of', '{id}', 'a b'] }),
    program({ args: ['show', '--of', '{id}', 'a', 'b'] }),
    program({ cwd: '/usr' }),
    program({ env: ['A_SETTING'] }),
    program({ token: { env: 'A_TOKEN' } }),
  ].map(card);
  assert.equal(new Set(cards).size, cards.length);
});

test('nothing that the output does not declare leaves the server', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const body = { id: 'x', secret: 'vox-secret' };
  assert.equal(await call({ run: (input, answer) => answer }, { id: 'a' }, { body }), 'TOOL_ERROR');
  assert.equal(await call({ run: () => ({ id: 'x'.repeat(21) }) }, { id: 'a' }, { body }), 'TOOL_ERROR');
  assert.equal(await call({ run: () => undefined }, { id: 'a' }, { body }), 'TOOL_ERROR');
  assert.equal(await call({ run: (input, answer) => { throw new Error(answer.secret); } }, { id: 'a' }, { body }), 'TOOL_ERROR');
  assert.equal(await call({ run: () => null }, { id: 'a' }, { body }), 'UNAVAILABLE');
  assert.equal(log.mock.callCount(), 4);
  assert.ok(!JSON.stringify(log.mock.calls.map((entry) => entry.arguments)).includes('vox-secret'));
});

const onlyUnix = { skip: process.platform === 'win32' && 'local programs need macOS or Linux' };
const program = (changes) => ({ source: { kind: 'command', program: 'fixture', args: ['show', '--of', '{id}'], format: 'json', ...changes } });

test('a program gets exactly the reviewed arguments, folder and variables', onlyUnix, async () => {
  process.env.VOX_STRAY = 'x';
  assert.deepEqual(await call(program({ cwd: '/usr', env: ['A_SETTING'], token: { env: 'A_TOKEN' } }), { id: 'a b;$(id) "c' }, { body: { id: 'x' } }, 'secret'), { id: 'x' });
  const [{ command, cwd, env }] = mock.requests;
  assert.deepEqual(command, ['fixture', 'show', '--of', 'a b;$(id) "c']);
  assert.equal(cwd, '/usr');
  const { __CF_USER_TEXT_ENCODING: _mac, ...given } = env;
  assert.deepEqual(given, { LC_ALL: 'C', PATH: 'value of PATH', HOME: 'value of HOME', USER: 'value of USER', TMPDIR: 'value of TMPDIR', A_SETTING: 'value of A_SETTING', A_TOKEN: 'secret' });
});

test('a value that cannot be an argument starts nothing', onlyUnix, async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const id of ['--upload', '-x', '-', '', 'a\0b', '\ud800']) {
    assert.equal(await call(program(), { id }, { body: { id: 'x' } }), 'INVALID_INPUT');
    assert.equal(mock.requests.length, 0);
  }
});

test('a program that fails, or needs what is missing, gives a fixed error', onlyUnix, async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  assert.equal(await call(program(), { id: 'a' }, { text: 'vox-secret', exit: 1 }), 'SOURCE_ERROR');
  assert.equal(await call(program(), { id: 'a' }, { text: 'vox-secret' }), 'SOURCE_ERROR');
  assert.equal(await call(program({ noAnswerCodes: [1] }), { id: 'a' }, { body: { id: 'x' }, exit: 1 }), 'UNAVAILABLE');
  assert.equal(await call(program({ noAnswerCodes: [1] }), { id: 'a' }, { body: { id: 'x' }, exit: 2 }), 'SOURCE_ERROR');
  assert.deepEqual(await call({ ...program({ format: 'text' }), run: (input, output) => ({ id: output.trim() }) }, { id: 'a' }, { text: ' x\n' }), { id: 'x' });
  assert.equal(await call({ ...program(), limits: { responseBytes: 10 } }, { id: 'a' }, { body: { id: 'long enough' } }), 'LIMIT_EXCEEDED');
  assert.equal(await call(program({ token: { env: 'A_TOKEN' } }), { id: 'a' }, { body: { id: 'x' } }), 'NOT_CONFIGURED');
  for (const [env, value] of [['MISSING', 'x'], ['A_TOKEN', undefined], ['A_TOKEN', ''], ['A_TOKEN', '${A_TOKEN}']]) {
    assert.equal(await call(program({ env: [env] }), { id: 'a' }, { body: { id: 'x' } }, value), 'NOT_CONFIGURED');
    assert.equal(mock.requests.length, 0);
  }
  assert.equal(await call(program({ token: { env: 'A_TOKEN' } }), { id: 'a' }, { body: { id: 'vox-secret' } }, 'vox-secret'), 'SOURCE_ERROR');
  const real = (reviewed) => reviewed;
  assert.equal(await call(program({ program: '/vox/missing' }), { id: 'a' }, {}, undefined, real), 'NOT_CONFIGURED');
  assert.equal(await call(program({ cwd: '/vox/missing' }), { id: 'a' }, {}, undefined, real), 'NOT_CONFIGURED');
  assert.ok(!JSON.stringify(log.mock.calls.map((entry) => entry.arguments)).includes('vox-secret'));
});

test('at the deadline the program ends with its process group', onlyUnix, async (t) => {
  t.mock.method(console, 'error', () => {});
  // The first program starts a second one, which would go on by itself.
  const inner = `fetch('http://127.0.0.1:${mock.port}/',{method:'POST',body:JSON.stringify({pid:process.pid})})`;
  const outer = `require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(inner)}],{stdio:'inherit'})`;
  const launch = (reviewed) => ({ ...reviewed, program: process.execPath, args: ['-e', outer] });
  assert.equal(await call({ ...program(), limits: { timeoutMs: 1_000 } }, { id: 'a' }, { hang: true }, undefined, launch), 'SOURCE_ERROR');
  const { pid } = mock.requests[0];
  for (let tries = 0; tries < 50 && isRunning(pid); tries++) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(!isRunning(pid));
});

function isRunning(pid) {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

test('both sizes are limited', async () => {
  assert.equal(await call({ limits: { resultBytes: 10 } }, { id: 'a' }, { body: { id: 'long enough' } }), 'LIMIT_EXCEEDED');
  assert.equal(await call({ limits: { responseBytes: 10 } }, { id: 'a' }, { body: { id: 'long enough' } }), 'LIMIT_EXCEEDED');
});

test('a definition that is not safe is refused', () => {
  const refused = {
    'an address without encryption': source({ baseUrl: 'http://api.example.org' }),
    'an address with a password': source({ baseUrl: 'https://a:b@api.example.org' }),
    'an address with a trailing slash': source({ baseUrl: 'https://api.example.org/' }),
    'a part of a segment from the input': source({ path: '/items/x-{id}' }),
    'a path with ..': source({ path: '/items/../{id}' }),
    'an empty segment inside a path': source({ path: '/items//{id}' }),
    'an optional field in the path': source({ path: '/items/{page}' }),
    'an unknown field in the query': source({ query: { q: '{other}' } }),
    'a header of the core': source({ headers: { Authorization: 'x' } }),
    'the header of the token': source({ token: { env: 'A', header: 'X-Key' }, headers: { 'x-key': 'x' } }),
    'an input that is not strict': { input: z.object({ id: text }) },
    'an output that is not strict': { output: z.object({ id: text }) },
    'an inner object that is not strict': { output: z.strictObject({ id: text, inner: z.object({ a: text }) }) },
    'a text of any length': { output: z.strictObject({ id: z.string() }) },
    'a list of any length': { output: z.strictObject({ id: text, list: z.array(text) }) },
    'an output of any type': { output: z.strictObject({ id: text, rest: z.unknown() }) },
    'an empty allow list': { allow: [] },
    'an empty rule': { allow: [{}] },
    'a rule for an unknown field': { allow: [{ other: 'a' }] },
    'a rule with a value that never fits': { allow: [{ id: 'x'.repeat(21) }] },
    'a limit without an end': { limits: { responseBytes: Infinity } },
    'a name that is not a tool name': { name: 'Fixture One' },
    'a deadline without an end': { limits: { timeoutMs: 60_000 } },
    'a shell': program({ program: 'bash' }),
    'a shell by its path': program({ program: '/bin/sh' }),
    'a shell of Windows': program({ program: 'powershell.exe' }),
    'a program that changes the rights': program({ program: 'sudo' }),
    'a command line as a program': program({ program: 'git log' }),
    'a program by a relative path': program({ program: './fixture' }),
    'a path with .. to a program': program({ program: '/usr/../bin/fixture' }),
    'a part of an argument from the input': program({ args: ['--of={id}'] }),
    'an optional field as an argument': program({ args: ['{page}'] }),
    'an unknown field as an argument': program({ args: ['{other}'] }),
    'a list as an argument': { ...program(), input: z.strictObject({ id: z.array(text).max(2) }) },
    'a relative folder': program({ cwd: 'repo' }),
    'success as no answer': program({ noAnswerCodes: [0] }),
    'another language for the program': program({ env: ['LC_ALL'] }),
    'an output of another format': program({ format: 'yaml' }),
  };
  assert.ok(defineTool(good));
  for (const [what, change] of Object.entries(refused)) assert.throws(() => defineTool({ ...good, ...change }), /is not defined correctly/, what);
});
