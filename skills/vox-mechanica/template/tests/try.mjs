/**
 * One real call, without an agent: npm run try -- <tool> '<input as JSON>'
 * It starts the server as an agent does, with the variables that the tool names.
 */

import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { loadTools, variablesOf } from '../dist/core/tool.js';

const [name, input = '{}'] = process.argv.slice(2);
const tools = await loadTools(new URL('../dist/tools/', import.meta.url));
const tool = tools.find((entry) => entry.name === name);
if (tool === undefined) {
  console.error(`Name one of the tools: ${tools.map((entry) => entry.name).join(', ')}.`);
  process.exit(1);
}
if (tool.source.kind === 'http-write') {
  console.error(`${name} changes something, so only an agent that can ask you runs it. Register the server and try it there.`);
  process.exit(1);
}
const names = variablesOf(tool.source).filter((variable) => process.env[variable] !== undefined);
const client = new Client({ name: 'vox-try', version: '1.0.0' });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/main.js', import.meta.url))],
    env: Object.fromEntries(names.map((variable) => [variable, process.env[variable]])),
  }),
);
const result = await client.callTool({ name, arguments: JSON.parse(input) });
console.log(result.content[0].text);
await client.close();
process.exitCode = result.isError ? 1 : 0;
