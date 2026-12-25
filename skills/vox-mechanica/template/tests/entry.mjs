/**
 * The test entry point. It is not part of a production start.
 *
 * It starts the same server code as `src/main.ts`, with three differences:
 *
 * - The address is the local mock API: the loopback address, a port named by
 *   the check, and the base path of `access.json`. Nothing else can be set.
 * - The token is the fake one of the acceptance data. No variable of the
 *   environment supplies a credential.
 * - The clock of the rate limit is a file that the check writes: the time in
 *   milliseconds. A test start never uses the real clock.
 */

import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { readContract } from '../dist/contract.js';
import { createServerFactory } from '../dist/server.js';

/** Reads the time that the check has set. Anything but a whole number of milliseconds is an error. */
function readClock(file) {
  const text = readFileSync(file, 'utf8');
  if (!/^[0-9]{1,15}$/.test(text)) {
    throw new Error('The clock file of the check does not hold a time in milliseconds.');
  }
  return Number(text);
}

try {
  const port = process.env.VOX_TEST_API_PORT ?? '';
  if (!/^[1-9][0-9]{0,4}$/.test(port) || Number(port) > 65535) {
    throw new Error('VOX_TEST_API_PORT must be the port of the local mock API.');
  }
  const clockFile = process.env.VOX_TEST_CLOCK_FILE ?? '';
  if (clockFile === '') {
    throw new Error('VOX_TEST_CLOCK_FILE must name the clock file of the check.');
  }
  readClock(clockFile);

  const contract = readContract(new URL('../access.json', import.meta.url));
  const canaries = JSON.parse(readFileSync(new URL('./acceptance/canaries.json', import.meta.url), 'utf8'));
  const basePath = new URL(contract.upstream.baseUrl).pathname;

  const factory = createServerFactory({
    contract,
    // Only this entry point permits HTTP, and only to the loopback address.
    baseUrl: `http://127.0.0.1:${port}${basePath === '/' ? '' : basePath}`,
    token: canaries.fakeToken,
    now: () => readClock(clockFile),
  });
  serveStdio(factory);
} catch (error) {
  console.error(`The test server did not start. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exitCode = 1;
}
