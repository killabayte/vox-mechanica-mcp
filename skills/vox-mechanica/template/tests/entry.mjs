/**
 * The test entry point: the same server as `dist/main.js`, except that its
 * requests go to the mock API, its tokens are fake, its clock is a file that
 * the check writes, and its deadline is short. No real token is ever read.
 */

import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServerFactory } from '../dist/core/server.js';
import { loadTools } from '../dist/core/tool.js';
import { FAKE_TOKEN, mockAddress } from './mock-api.mjs';

const { VOX_TEST_PORT, VOX_TEST_CLOCK, VOX_TEST_TOKENS } = process.env;
serveStdio(
  createServerFactory({
    name: 'check',
    version: '0.0.0',
    tools: await loadTools(new URL('../dist/tools/', import.meta.url)),
    token: () => (VOX_TEST_TOKENS === 'yes' ? FAKE_TOKEN : undefined),
    now: () => Number(readFileSync(VOX_TEST_CLOCK, 'utf8')),
    timeoutMs: 1_000,
    baseUrl: (reviewed) => mockAddress(VOX_TEST_PORT, reviewed),
  }),
);
