/** Starts the server with every tool of `src/tools/` over standard input and output. */

import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServerFactory } from './core/server.js';
import { isUsable, loadTools, variablesOf } from './core/tool.js';

try {
  const { name, version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string; version: string };
  const tools = await loadTools(new URL('./tools/', import.meta.url));
  for (const { name: tool, source } of tools) {
    // A tool without its variables answers NOT_CONFIGURED. The other tools work.
    for (const variable of variablesOf(source)) if (!isUsable(process.env[variable])) console.error(`${tool}: the environment variable ${variable} is not set, or its value cannot be used.`);
  }
  serveStdio(createServerFactory({ name, version, tools, variable: (name) => process.env[name], now: () => performance.now() }));
} catch (error) {
  console.error(`The server did not start. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exitCode = 1;
}
