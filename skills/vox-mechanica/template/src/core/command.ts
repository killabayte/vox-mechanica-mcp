/**
 * The one local program that a tool starts. It gets exactly the arguments of
 * the tool file, no shell, no input, and only the environment variables listed
 * here and in the tool file. Nothing here can be changed from `src/tools/`.
 */

import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { TooLarge } from './http.js';
import type { Answer } from './http.js';
import { fieldOf, variablesOf } from './tool.js';
import type { Command, Limits } from './tool.js';

/** What a program needs to be found and to find its settings. Besides, `LC_ALL` is always `C`, so that its words do not depend on the person. */
export const PASSED_ON = ['PATH', 'HOME', 'USER', 'TMPDIR'];

export interface Launch {
  program: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

/** Starts the program and reads its standard output. It never throws, and `detail` never quotes the program. */
export async function runProgram(
  source: Command,
  input: Record<string, unknown>,
  variable: (name: string) => string | undefined,
  limits: Limits,
  launch: (reviewed: Launch) => Launch,
): Promise<Answer> {
  const args = argumentsFor(source, input);
  if (args === undefined) return { failure: 'INVALID_INPUT', detail: 'a value cannot be an argument' };
  // Windows has no group of processes that could be stopped at the deadline.
  if (process.platform === 'win32') return { failure: 'NOT_CONFIGURED', detail: 'local programs need macOS or Linux' };
  const env: Record<string, string> = { LC_ALL: 'C' };
  for (const name of [...PASSED_ON, ...variablesOf(source)]) {
    const value = variable(name);
    if (value !== undefined) env[name] = value;
  }

  try {
    const { code, text } = await outputOf(launch({ program: source.program, args, cwd: source.cwd ?? '/', env }), limits);
    if (code !== null && source.noAnswerCodes?.includes(code)) return { failure: 'UNAVAILABLE', detail: `the program ended with code ${code}: no answer` };
    if (code !== 0) return { failure: 'SOURCE_ERROR', detail: `the program ended with ${code === null ? 'a signal' : `code ${code}`}. Run it yourself to see why` };
    if (source.format === 'text') return { body: text };
    try {
      return { body: JSON.parse(text) as unknown };
    } catch {
      return { failure: 'SOURCE_ERROR', detail: 'the output is not JSON' };
    }
  } catch (error) {
    if (error instanceof TooLarge) return { failure: 'LIMIT_EXCEEDED', detail: `the output is over ${limits.responseBytes} bytes` };
    if ((error as NodeJS.ErrnoException).syscall?.startsWith('spawn')) return { failure: 'NOT_CONFIGURED', detail: 'the program or its folder is not there, or it cannot be started' };
    return { failure: 'SOURCE_ERROR', detail: 'the program gave no complete text in time' };
  }
}

/**
 * The arguments for one input, or `undefined` when a value cannot be an
 * argument. A value never begins with `-`, as most options do. What a value
 * means in its place is for the review of the tool file: some programs read a
 * plain word as an operation or as options.
 */
function argumentsFor(source: Command, input: Record<string, unknown>): string[] | undefined {
  const args: string[] = [];
  for (const argument of source.args) {
    const field = fieldOf(argument);
    const value = field === undefined ? argument : String(input[field]);
    if (field !== undefined && (value === '' || value.startsWith('-') || /[\0\p{Surrogate}]/u.test(value))) return undefined;
    args.push(value);
  }
  return args;
}

/** Runs the program to its end. At the deadline, or when it writes too much, it is stopped with its process group. */
async function outputOf({ program, args, cwd, env }: Launch, limits: Limits): Promise<{ code: number | null; text: string }> {
  // Its messages on standard error are dropped: they can hold anything. A group of its own can be stopped as a whole.
  const child = spawn(program, args, { cwd, env, shell: false, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let ended = false;
  let timer: NodeJS.Timeout | undefined;
  try {
    return await new Promise((resolve, reject) => {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let text = '';
      let size = 0;
      timer = setTimeout(() => reject(new Error('The deadline has passed.')), limits.timeoutMs);
      child.once('error', reject);
      child.stdout.on('error', reject);
      child.stdout.on('data', (chunk: Buffer) => {
        size += chunk.byteLength;
        if (size > limits.responseBytes) return reject(new TooLarge());
        try {
          text += decoder.decode(chunk, { stream: true });
        } catch (error) {
          reject(error);
        }
      });
      child.once('close', (code) => {
        ended = true;
        try {
          resolve({ code, text: text + decoder.decode() });
        } catch (error) {
          reject(error);
        }
      });
    });
  } finally {
    clearTimeout(timer);
    if (!ended) stop(child);
  }
}

function stop(child: ChildProcess): void {
  child.stdout?.destroy();
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}
