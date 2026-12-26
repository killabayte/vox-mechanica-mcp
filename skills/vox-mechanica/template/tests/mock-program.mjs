/**
 * Stands in for every local program in the check. It reports how it was
 * started to the mock API and writes what the mock API prepared.
 * Usage: node tests/mock-program.mjs PORT PROGRAM [ARGUMENT...]
 */

const [port, ...command] = process.argv.slice(2);
const response = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: JSON.stringify({ command, cwd: process.cwd(), env: process.env }) });
const { text, exit } = await response.json();
process.exitCode = exit;
// Messages of a program must not come out anywhere.
process.stderr.write('vox-canary-stderr');
process.stdout.write(text);
