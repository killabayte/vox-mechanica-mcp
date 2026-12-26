/**
 * The mock API of the check. It listens on the loopback address, answers every
 * request with the one prepared response, and records what it received.
 *
 * The test entry point sends a request for `https://host/path` to
 * `http://127.0.0.1:PORT/https/host/path`, so the record holds the address
 * that the request was meant for.
 */

import { createServer } from 'node:http';

export const FAKE_TOKEN = 'vox-canary-token';

/** The address on the mock that stands for a reviewed address. */
export const mockAddress = (port, reviewed) => `http://127.0.0.1:${port}/${reviewed.replace('://', '/')}`;

export async function startMockApi() {
  const requests = [];
  let prepared = { status: 500 };
  const server = createServer((request, response) => {
    requests.push({ line: `${request.method} ${request.url.slice(1).replace('/', '://')}`, headers: request.headers });
    request.resume();
    if (prepared.hang) return;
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
