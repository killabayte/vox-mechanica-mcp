/**
 * The mock API of the check. It listens on the loopback address, answers every
 * request with the one prepared response, and records what it received. The
 * stand-in for local programs, `mock-program.mjs`, reports here too.
 *
 * The test entry point sends a request for `https://host/path` to
 * `http://127.0.0.1:PORT/https/host/path`, so the record holds the address
 * that the request was meant for.
 */

import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export const FAKE_TOKEN = 'vox-canary-token';

const PROGRAM = fileURLToPath(new URL('./mock-program.mjs', import.meta.url));

/** What is started instead of a program: the stand-in, with the program and its arguments as they are. */
export const mockLaunch = (port, { program, args, cwd, env }) => ({ program: process.execPath, args: [PROGRAM, String(port), program, ...args], cwd, env });

/** The address on the mock that stands for a reviewed address. */
export const mockAddress = (port, reviewed) => `http://127.0.0.1:${port}/${reviewed.replace('://', '/')}`;

export async function startMockApi() {
  const requests = [];
  let prepared = { status: 500 };
  const server = createServer(async (request, response) => {
    let sent = '';
    for await (const chunk of request) sent += chunk;
    if (request.url === '/') {
      requests.push(JSON.parse(sent));
      const { body, text = body === undefined ? '' : JSON.stringify(body), exit = 0 } = prepared;
      if (!prepared.hang) response.end(JSON.stringify({ text, exit }));
      return;
    }
    requests.push({ line: `${request.method} ${request.url.slice(1).replace('/', '://')}`, headers: request.headers, ...(request.method === 'GET' ? {} : { sent }) });
    if (prepared.hang) return;
    if (prepared.cut) return request.socket.destroy();
    const text = prepared.text ?? (prepared.body === undefined ? '' : JSON.stringify(prepared.body));
    response.writeHead(prepared.status ?? 200, { 'content-type': 'application/json', ...prepared.headers });
    response.end(text);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    requests,
    /** Sets the response for the next requests and empties the record. */
    prepare(response) {
      prepared = response;
      requests.length = 0;
    },
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
