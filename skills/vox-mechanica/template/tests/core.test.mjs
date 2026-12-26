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
import { mockAddress, startMockApi } from './mock-api.mjs';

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
async function call(definition, input, response, token) {
  mock.prepare(response);
  const server = createServerFactory({ name: 'test', version: '0', tools: [defineTool({ ...good, ...definition })], token: () => token, now: () => 0, timeoutMs: 1_000, baseUrl: (reviewed) => mockAddress(mock.port, reviewed) })();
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
  };
  assert.ok(defineTool(good));
  for (const [what, change] of Object.entries(refused)) assert.throws(() => defineTool({ ...good, ...change }), /is not defined correctly/, what);
});
