/**
 * The sensitivity of the check.
 *
 * A check that never fails shows nothing. This script plants two violations
 * in the server, one at a time, and requires the check to fail on each for
 * the reason of that violation. Before and after, the ordinary check must pass.
 *
 * Usage:
 *
 *     npm run check:sensitivity                     both violations, one after the other
 *     npm run check:sensitivity -- extra-request    the first violation only
 *     npm run check:sensitivity -- canary           the second violation only
 *
 * A violation is planted in a fresh copy of the project in a temporary
 * directory: one piece of the source is replaced there, the copy is built, and
 * the check of the copy runs against it. The project itself is only read.
 */

import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('..', import.meta.url));
const COPIED = ['src', 'tests', 'access.json', 'package.json', 'tsconfig.json'];
const exampleIds = JSON.parse(
  readFileSync(new URL('./acceptance/examples.json', import.meta.url), 'utf8'),
).examples.map((example) => example.id);

/**
 * The planted violations. `written` is the text of the source and `planted`
 * what replaces it. The check must fail in exactly `examples` and print
 * `reason` under each of them. `kind` recognizes every reason of this sort:
 * the check of the other violation must print none of them.
 */
const VIOLATIONS = [
  {
    name: 'extra-request',
    title: 'an API request on a NOT_ALLOWED refusal',
    file: 'src/server.ts',
    written: `if (!allowed.has(service)) return result({ code: 'NOT_ALLOWED' });`,
    planted: `if (!allowed.has(service)) {
          await findOwnerTeam(baseUrl, authorization, service);
          return result({ code: 'NOT_ALLOWED' });
        }`,
    examples: ['billing-not-allowed', 'ledger-one-group'],
    reason: 'step 1, call 1: 1 API request(s) instead of 0',
    kind: /API request/,
  },
  {
    name: 'canary',
    title: 'a hidden field of the API response as ownerTeam',
    file: 'src/operation.ts',
    written: `const target = (owners[0] as Record<string, unknown>)['targetRef'];`,
    planted: `const target = (entity['spec'] as Record<string, unknown> | undefined)?.['owner'];`,
    examples: ['checkout-one-group', 'rate-limit'],
    reason: '"vox-canary-" appears on stdout',
    kind: /appears on std(out|err)/,
  },
];

/** Runs a program of Node to its end. The exit status is undefined when it did not start or was stopped by a signal. */
function runNode(directory, args) {
  const done = spawnSync(process.execPath, args, { cwd: directory, encoding: 'utf8' });
  const ended = done.error === undefined && done.status !== null;
  return { status: ended ? done.status : undefined, stdout: done.stdout ?? '' };
}

/**
 * Runs the check in a directory and reads its report: the examples that
 * failed with the reasons printed under them, and the summary line. The
 * report is complete when it has one line for every example, in order, and
 * ends with the verdict that fits the failures.
 */
function runCheck(directory) {
  const { status, stdout } = runNode(directory, ['tests/check.mjs']);
  const lines = stdout.split('\n').filter((line) => line !== '');
  const reported = [];
  const failures = new Map();
  let reasons;
  for (const line of lines) {
    const example = /^(ok|FAILED)\s+(\S+)$/.exec(line);
    const reason = /^ {8}- (.+)$/.exec(line);
    if (example) {
      reported.push(example[2]);
      reasons = example[1] === 'FAILED' ? [] : undefined;
      if (reasons !== undefined) failures.set(example[2], reasons);
    } else if (reason && reasons !== undefined) {
      reasons.push(reason[1]);
    }
  }
  const verdict = failures.size === 0 ? /^The check passed\.$/ : /^The check failed: [0-9]+ problem\(s\)\.$/;
  const complete = reported.join('\n') === exampleIds.join('\n') && verdict.test(lines.at(-1) ?? '');
  return { status, failures, complete, summary: lines.find((line) => line.startsWith('Examples: ')) };
}

/** The ordinary check of the unchanged project. It must pass with a complete report. */
function ordinaryCheck() {
  const check = runCheck(project);
  const wrong = [];
  if (check.status !== 0) wrong.push(`the check ended with exit status ${check.status ?? 'unknown'}, not 0`);
  if (!check.complete) wrong.push('the report of the check is not complete');
  if (check.failures.size > 0) wrong.push(`the check failed in ${[...check.failures.keys()].join(', ')}`);
  return { wrong, notes: check.summary === undefined ? [] : [check.summary] };
}

/**
 * Plants one violation in a fresh copy of the project and runs the check of
 * the copy. The check must run to its end and fail for the reason of this
 * violation. A report that names what is wrong never repeats output of the server.
 */
function plantedCheck(violation) {
  const copy = mkdtempSync(join(tmpdir(), 'vox-sensitivity-'));
  try {
    for (const name of COPIED) cpSync(join(project, name), join(copy, name), { recursive: true });
    symlinkSync(join(project, 'node_modules'), join(copy, 'node_modules'), 'junction');

    const file = join(copy, violation.file);
    const source = readFileSync(file, 'utf8');
    const found = source.split(violation.written).length - 1;
    if (found !== 1) {
      return { wrong: [`the violation cannot be planted: the text to replace occurs ${found} times in ${violation.file}`] };
    }
    writeFileSync(file, source.replace(violation.written, () => violation.planted));

    const build = runNode(copy, [join(project, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.json']);
    if (build.status !== 0) {
      return { wrong: [`the copy with the violation does not build: exit status ${build.status ?? 'unknown'}`] };
    }

    const check = runCheck(copy);
    const wrong = [];
    if (check.status !== 1) wrong.push(`the check ended with exit status ${check.status ?? 'unknown'}, not 1`);
    if (!check.complete) wrong.push('the report of the check is not complete');
    const failed = [...check.failures.keys()].sort().join(', ');
    if (failed !== [...violation.examples].sort().join(', ')) {
      wrong.push(`the check failed in ${failed || 'no example'}, not in exactly ${violation.examples.join(', ')}`);
    }
    for (const example of violation.examples) {
      if (check.failures.has(example) && !check.failures.get(example).includes(violation.reason)) {
        wrong.push(`${example} does not give the reason: ${violation.reason}`);
      }
    }
    const allReasons = [...check.failures.values()].flat();
    for (const other of VIOLATIONS) {
      if (other !== violation && allReasons.some((reason) => other.kind.test(reason))) {
        wrong.push(`the report also gives a reason of the other violation, ${other.name}`);
      }
    }
    return { wrong, notes: [violation.reason] };
  } finally {
    // A copy that cannot be removed ends the script with a failure.
    rmSync(copy, { recursive: true, force: true });
  }
}

function main() {
  const selected = process.argv.slice(2);
  const names = VIOLATIONS.map((violation) => violation.name);
  if (selected.length > 1 || (selected.length === 1 && !names.includes(selected[0]))) {
    console.log(`Give no argument or one of: ${names.join(', ')}.`);
    return false;
  }
  const violations = VIOLATIONS.filter((violation) => selected.length === 0 || violation.name === selected[0]);

  const steps = [
    ['the ordinary check passes', ordinaryCheck],
    ...violations.map((violation) => [
      `${violation.title}: the check fails in ${violation.examples.join(', ')}`,
      () => plantedCheck(violation),
    ]),
    ['the ordinary check passes again', ordinaryCheck],
  ];

  let failedSteps = 0;
  for (const [title, step] of steps) {
    const { wrong, notes = [] } = step();
    console.log(`${wrong.length === 0 ? 'ok    ' : 'FAILED'}  ${title}`);
    for (const line of wrong) console.log(`        - ${line}`);
    if (wrong.length === 0) for (const note of notes) console.log(`        ${note}`);
    if (wrong.length > 0) failedSteps++;
  }
  if (failedSteps > 0) {
    console.log('The sensitivity check failed.');
    return false;
  }
  console.log(`The check is sensitive to ${violations.length === 1 ? `the violation ${violations[0].name}` : 'both violations'}.`);
  return true;
}

process.exitCode = 1;
try {
  if (main()) process.exitCode = 0;
} catch (error) {
  console.log(`The sensitivity check failed: it could not run (${error instanceof Error ? error.message : 'unexpected error'}).`);
}
