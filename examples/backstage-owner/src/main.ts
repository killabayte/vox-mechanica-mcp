/**
 * The production entry point. The address of the API comes only from
 * `access.json`, and the token only from the environment.
 */

import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { readContract } from './contract.js';
import { createServerFactory } from './server.js';

try {
  const contract = readContract(new URL('../access.json', import.meta.url));
  const token = process.env[contract.upstream.tokenEnv];
  if (token === undefined || token.trim() === '') {
    throw new Error(`The environment variable ${contract.upstream.tokenEnv} is not set or is empty.`);
  }
  const factory = createServerFactory({
    contract,
    baseUrl: contract.upstream.baseUrl,
    token,
    now: () => performance.now(),
  });
  serveStdio(factory);
} catch (error) {
  console.error(`The server did not start. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exitCode = 1;
}
