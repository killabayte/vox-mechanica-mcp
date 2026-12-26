/** Starts the server with every tool of `src/tools/` over standard input and output. */

import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { TIMEOUT_MS } from './core/http.js';
import { createServerFactory } from './core/server.js';
import { loadTools } from './core/tool.js';

try {
  const { name, version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string; version: string };
  const tools = await loadTools(new URL('./tools/', import.meta.url));
  for (const { name: tool, source } of tools) {
    // A tool without its token answers NOT_CONFIGURED. The other tools work.
    if (source.token !== undefined && !process.env[source.token.env]) console.error(`${tool}: the environment variable ${source.token.env} is not set.`);
  }
  serveStdio(createServerFactory({ name, version, tools, token: (env) => process.env[env], now: () => performance.now(), timeoutMs: TIMEOUT_MS }));
} catch (error) {
  console.error(`The server did not start. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exitCode = 1;
}
