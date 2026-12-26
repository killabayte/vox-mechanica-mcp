/** Writes the access card `ACCESS.md`. Usage: `npm run card`. */

import { readFileSync, writeFileSync } from 'node:fs';
import { accessCard } from './core/card.js';
import { loadTools } from './core/tool.js';

try {
  const { name } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string };
  writeFileSync(new URL('../ACCESS.md', import.meta.url), accessCard(name, await loadTools(new URL('./tools/', import.meta.url))));
  console.log('ACCESS.md is written.');
} catch (error) {
  console.error(`The card was not written. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exitCode = 1;
}
