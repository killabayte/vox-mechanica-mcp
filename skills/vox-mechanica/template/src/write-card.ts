/**
 * Writes the access card `ACCESS.md` next to `access.json`. Usage: `npm run card`.
 *
 * It only reads `access.json` and `api/operation.md`, and it writes no card
 * when one of them is not valid.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { accessCard } from './card.js';
import { readContract } from './contract.js';

try {
  const contract = readContract(new URL('../access.json', import.meta.url));
  const operationDescription = readFileSync(new URL('../api/operation.md', import.meta.url), 'utf8');
  writeFileSync(new URL('../ACCESS.md', import.meta.url), accessCard(contract, operationDescription));
  console.log('ACCESS.md is written. Review its difference together with access.json.');
} catch (error) {
  console.error(`The card was not written. ${error instanceof Error ? error.message : 'Unexpected error.'}`);
  process.exitCode = 1;
}
