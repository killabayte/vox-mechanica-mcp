/**
 * The test entry point: the same server as `dist/main.js`, except that its
 * requests go to the mock API, a stand-in runs for every local program, its
 * variables are not the real ones, its clock is a file that the check writes,
 * and its deadline is short. No real token is ever read.
 */

import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServerFactory } from '../dist/core/server.js';
import { loadTools } from '../dist/core/tool.js';
import { FAKE_TOKEN, mockAddress, mockLaunch } from './mock-api.mjs';

const { VOX_TEST_PORT, VOX_TEST_CLOCK, VOX_TEST_SETUP } = process.env;
const tools = (await loadTools(new URL('../dist/tools/', import.meta.url))).map((tool) => ({ ...tool, limits: { ...tool.limits, timeoutMs: 1_500 } }));
const tokens = new Set(tools.map((tool) => tool.source.token?.env));
serveStdio(
  createServerFactory({
    name: 'check',
    version: '0.0.0',
    tools,
    variable: (name) => (VOX_TEST_SETUP !== 'yes' ? undefined : tokens.has(name) ? FAKE_TOKEN : `value of ${name}`),
    now: () => Number(readFileSync(VOX_TEST_CLOCK, 'utf8')),
    baseUrl: (reviewed) => mockAddress(VOX_TEST_PORT, reviewed),
    launch: (reviewed) => mockLaunch(VOX_TEST_PORT, reviewed),
  }),
);
