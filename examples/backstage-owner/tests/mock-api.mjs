/**
 * The recording mock API of the check, and the redirect destination.
 *
 * Both listen on the loopback address at a port chosen by the system and keep
 * a log of every request they receive, the refused ones included. A request is
 * logged when its headers arrive, so one that never ends stays in the log.
 *
 * The mock API answers `401` unless the request carries exactly one
 * `Authorization` header with the expected value, the prepared answer for a
 * `GET` of the prepared path, and `404` for anything else.
 */

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const JSON_TYPE = { 'content-type': 'application/json' };

/** Starts a listener on the loopback address and returns its port. */
function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

/**
 * @param {object} options
 * @param {string} options.authorization The only `Authorization` header the mock accepts.
 * @param {URL} options.acceptance The directory of the acceptance data, which holds the response files.
 */
export async function startMockApi({ authorization, acceptance }) {
  const requests = [];
  const redirectRequests = [];
  const notFound = readFileSync(new URL('responses/error.404.json', acceptance));
  let prepared = null;

  // The redirect destination answers nothing useful. A request here is a failure of the check.
  const redirectTarget = createServer((request, response) => {
    redirectRequests.push(`${request.method} ${request.url}`);
    request.resume();
    response.writeHead(404).end();
  });
  const redirectAddress = `http://127.0.0.1:${await listen(redirectTarget)}`;

  const api = createServer((request, response) => {
    // Node keeps only the first of repeated Authorization headers, so the raw list is counted.
    const sent = request.rawHeaders.filter((_, index) => index % 2 === 0 && /^authorization$/i.test(request.rawHeaders[index]));
    const authorized = sent.length === 1 && request.headers.authorization === authorization;
    const record = { line: `${request.method} ${request.url}`, authorized, bodyBytes: 0, complete: false };
    requests.push(record);
    request.on('data', (chunk) => {
      record.bodyBytes += chunk.length;
    });
    request.on('end', () => {
      record.complete = true;
      if (!authorized) {
        response.writeHead(401).end();
      } else if (prepared !== null && request.method === 'GET' && request.url === prepared.path) {
        const headers = Object.fromEntries(
          Object.entries(prepared.headers ?? {}).map(([name, value]) => [
            name,
            value.replace('{redirectTarget}', redirectAddress),
          ]),
        );
        response.writeHead(prepared.status, { ...JSON_TYPE, ...headers });
        response.end(prepared.body === undefined ? '' : readFileSync(new URL(prepared.body, acceptance)));
      } else {
        response.writeHead(404, JSON_TYPE).end(notFound);
      }
    });
  });
  const port = await listen(api).catch((error) => {
    redirectTarget.close();
    throw error;
  });

  return {
    port,
    /**
     * Every request the mock API has received since the last `prepare`, in the
     * order of arrival: the request line, whether it was authorized, the size
     * of its body so far, and whether it has arrived completely.
     */
    requests,
    /** Every request the redirect destination has received since the last `prepare`. */
    redirectRequests,
    /** Sets the one answer of an example and empties both logs. */
    prepare(mock) {
      prepared = mock;
      requests.length = 0;
      redirectRequests.length = 0;
    },
    close() {
      for (const server of [api, redirectTarget]) {
        server.closeAllConnections();
        server.close();
      }
    },
  };
}
