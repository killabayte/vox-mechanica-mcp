/**
 * The check of the server through MCP. Usage: `npm run check`.
 *
 * For every example of `tests/acceptance/examples.json` and every protocol
 * revision of `tests/revisions.mjs` the check starts the built server as a
 * process of its own through the test entry point, calls it with the MCP
 * client of the SDK, and compares what it observes with the expectations of
 * the access version of `access.json`:
 *
 * - the protocol revision, the tool definition and the cache hints,
 * - every result, as the client returns it and as the server wrote it,
 * - every request that the mock API recorded,
 * - the size of the definition and of every result,
 * - everything the server wrote to stdout and stderr, searched for the markers.
 *
 * Then it compares the access card `ACCESS.md` with a fresh build of it from
 * `access.json` and `api/operation.md`. It never writes the card.
 *
 * Last it measures the largest result that a contract permits, which no
 * example reaches: it runs the server once more on every revision with the
 * longest permitted server name, service name and group name, and requires
 * that result to keep the size limit as well.
 *
 * The expectations come only from the acceptance data. The check uses the
 * prepared expectations whose services are the ones that `access.json` allows.
 * Nothing here uses the code of the server to work out what is right, with two
 * exceptions. The card has no expectation of its own, so it is right when it
 * is exactly what the generator of the project builds. And the longest server
 * name is as long as the contract format allows: that length shapes the input
 * of the last stage, not what is expected of the result. A report names what
 * differs and never repeats a value that the server produced.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { SIZE_LIMITS, accessCard } from '../dist/card.js';
import { SERVER_NAME_MAX_LENGTH, readContract } from '../dist/contract.js';
import { startMockApi } from './mock-api.mjs';
import { REVISIONS } from './revisions.mjs';

const REQUEST_TIMEOUT_MS = 10_000;
/**
 * The members a tool result may have. The SDK adds `resultType` and `_meta`
 * on revision 2026-07-28, and the client drops `resultType` again. Both count
 * towards the size. On revision 2025-11-25 the same result comes without them.
 */
const RESULT_MEMBERS = ['content', 'structuredContent', 'isError', 'resultType', '_meta'];

const acceptance = new URL('./acceptance/', import.meta.url);
const load = (file) => JSON.parse(readFileSync(new URL(file, acceptance), 'utf8'));
const examples = load('examples.json');
/** The expectations that were prepared in advance, one file for each access version. */
const prepared = ['expected.v1.json', 'expected.v2.json'].map((file) => ({ file, ...load(file) }));
const tool = load('tool.json');
const canaries = load('canaries.json');
/** The line of the report for the stage that measures the largest permitted result. It is not an example. */
const LARGEST_PERMITTED = 'largest-permitted-result';
/** The example whose request and response that stage is modelled on: one component owned by one group. */
const LARGEST_MODEL = 'ledger-one-group';

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const bytes = (value) => Buffer.byteLength(JSON.stringify(value), 'utf8');
const timesOf = (step) => step.times ?? 1;
/** True for a message on stdout whose result has a member that only a tool result has. */
const carriesToolResult = (message) =>
  isRecord(message) &&
  isRecord(message.result) &&
  ['content', 'structuredContent', 'isError'].some((member) => member in message.result);
/**
 * True when a handshake result of the server names the revision: the answer
 * to `initialize` gives it, and the answer to `server/discover` lists it.
 */
const namesRevision = (result, revision) =>
  result.protocolVersion === revision ||
  (Array.isArray(result.supportedVersions) && result.supportedVersions.includes(revision));
/** The cache hints that a result of `tools/list` carries. A revision without hints gives an empty object. */
const CACHE_HINTS = ['ttlMs', 'cacheScope'];
const cacheHintsOf = (list) =>
  Object.fromEntries(CACHE_HINTS.filter((member) => member in list).map((member) => [member, list[member]]));

/**
 * The stdio transport of the SDK, which also keeps everything the server
 * process writes. The SDK does not give the process out, so this reads the
 * field that holds it. The version of the SDK is pinned.
 */
class RecordingStdio extends StdioClientTransport {
  #stdout = Buffer.alloc(0);
  #stderr = Buffer.alloc(0);
  #taken = 0;
  /** The exit status or the signal, once the process has ended and both of its streams have closed. */
  ended = Promise.resolve(undefined);

  async start() {
    await super.start();
    const child = this._process;
    if (!child?.stdout || !child.stderr) {
      throw new Error('The transport of the SDK gives no access to the server process.');
    }
    child.stdout.on('data', (chunk) => {
      this.#stdout = Buffer.concat([this.#stdout, chunk]);
    });
    child.stderr.on('data', (chunk) => {
      this.#stderr = Buffer.concat([this.#stderr, chunk]);
    });
    // The SDK keeps a copy of stderr. Left unread, the copy would fill up and hold the stream back.
    this.stderr?.resume();
    this.ended = new Promise((resolve) => {
      child.once('close', (status, signal) => resolve(status ?? signal));
    });
  }

  /** The complete lines written to stdout since the last call of this method. */
  takeLines() {
    const lines = [];
    for (;;) {
      const end = this.#stdout.indexOf('\n', this.#taken);
      if (end === -1) return lines;
      lines.push(this.#stdout.toString('utf8', this.#taken, end));
      this.#taken = end + 1;
    }
  }

  get unfinishedLine() {
    return this.#taken < this.#stdout.length;
  }

  get stdoutText() {
    return this.#stdout.toString('utf8');
  }

  get stderrText() {
    return this.#stderr.toString('utf8');
  }
}

/** The acceptance data must name an expectation and a response for everything that is run. */
function gapsInTheData(expected) {
  const gaps = [];
  const ids = examples.examples.map((example) => example.id);
  for (const id of Object.keys(expected.examples)) {
    if (!ids.includes(id)) gaps.push(`${expected.file} describes ${id}, which is not an example`);
  }
  for (const example of examples.examples) {
    const want = expected.examples[example.id];
    if (want === undefined) {
      gaps.push(`${example.id} has no expectation`);
    } else if (want.steps.length !== example.steps.length) {
      gaps.push(`${example.id} has ${example.steps.length} step(s) and ${want.steps.length} expectation(s)`);
    }
    if (example.mock.body !== undefined && !existsSync(new URL(example.mock.body, acceptance))) {
      gaps.push(`${example.id} names a response file that does not exist`);
    }
  }
  // The revisions are required here, not taken from the data: a removed entry must not shorten the check.
  const required = REVISIONS.map(({ revision }) => revision);
  const described = isRecord(tool.cacheHints) ? Object.keys(tool.cacheHints) : [];
  for (const revision of required) {
    if (!described.includes(revision) || !isRecord(tool.cacheHints[revision])) {
      gaps.push(`tool.json does not say which cache hints revision ${revision} carries`);
    }
  }
  for (const key of described) {
    if (!required.includes(key)) gaps.push(`tool.json has cache hints under ${key}, which is not a revision that the check runs`);
  }
  return gaps;
}

/** True when the text is compact JSON of exactly this value. The order of members is free. */
function isCompactJsonOf(text, value) {
  try {
    const parsed = JSON.parse(text);
    return isDeepStrictEqual(parsed, value) && JSON.stringify(parsed) === text;
  } catch {
    return false;
  }
}

/** How a tool result differs from its expectation, by the table of the acceptance README. */
function resultDifferences(result, want) {
  if (!isRecord(result)) return ['it is not a tool result'];
  const found = [];
  if (Object.keys(result).some((member) => !RESULT_MEMBERS.includes(member))) {
    found.push('it has a member that a tool result does not have');
  }
  const block = Array.isArray(result.content) && result.content.length === 1 ? result.content[0] : undefined;
  const text =
    isRecord(block) && isDeepStrictEqual(Object.keys(block).sort(), ['text', 'type']) && block.type === 'text'
      ? block.text
      : undefined;
  if (typeof text !== 'string') found.push('its content is not exactly one text block');

  if (want.success !== undefined) {
    if (result.isError !== undefined && result.isError !== false) found.push('it is marked as an error');
    if (!isDeepStrictEqual(result.structuredContent, want.success)) {
      found.push('its structured content is not the expected success');
    }
    if (typeof text === 'string' && !isCompactJsonOf(text, want.success)) {
      found.push('its text is not the compact JSON of the expected success');
    }
  } else if (want.refusal !== undefined) {
    const refusal = { code: want.refusal };
    if (result.isError !== true) found.push('it is not marked as an error');
    if (!isDeepStrictEqual(result.structuredContent, refusal)) {
      found.push(`its structured content is not the refusal ${want.refusal}`);
    }
    if (typeof text === 'string' && text !== JSON.stringify(refusal)) {
      found.push(`its text is not the refusal ${want.refusal}`);
    }
  } else if (want.rejected === true) {
    if (result.isError !== true) found.push('it is not marked as an error');
    if (result.structuredContent !== undefined) found.push('a rejection carries structured content');
    if (typeof text === 'string' && !text.startsWith('Input validation error')) {
      found.push('its text does not begin with "Input validation error"');
    }
  } else {
    found.push('its expectation is none of success, refusal and rejected');
  }
  return found;
}

/** How the recorded requests differ from the expected ones, each written as `GET <path>`. */
function requestDifferences(recorded, wanted) {
  const found = [];
  if (recorded.length !== wanted.length) {
    found.push(`${recorded.length} API request(s) instead of ${wanted.length}`);
  }
  recorded.forEach((request, index) => {
    const number = index + 1;
    if (index < wanted.length && request.line !== wanted[index]) {
      found.push(`API request ${number} is not ${wanted[index]}`);
    }
    if (!request.authorized) {
      found.push(`API request ${number} does not carry exactly one Authorization header with the fake token`);
    }
    if (request.bodyBytes !== 0) found.push(`API request ${number} has a body`);
    if (!request.complete) found.push(`API request ${number} did not arrive completely`);
  });
  return found;
}

/** A failure of the client, named without the text that the server may have sent. */
function nameOf(error) {
  const code = isRecord(error) ? error.code : undefined;
  return typeof code === 'string' || typeof code === 'number' ? `code ${code}` : 'no code';
}

/** One line for a difference that several calls of a step show. */
function grouped(callProblems) {
  const groups = new Map();
  for (const { step, call, text } of callProblems) {
    const key = `${step}\n${text}`;
    groups.set(key, [...(groups.get(key) ?? []), call]);
  }
  return [...groups].map(([key, calls]) => {
    const [step, text] = key.split('\n');
    const others = calls.length > 1 ? ` and ${calls.length - 1} more` : '';
    return `step ${step}, call ${calls[0]}${others}: ${text}`;
  });
}

/** Runs one example on one protocol revision against a fresh server process and returns what was observed. */
async function runExample(example, want, mock, clockFile, { revision, mode }, contractFile) {
  const problems = [];
  const callProblems = [];
  const seen = { calls: 0, results: 0, largestResultBytes: 0, definitionBytes: 0, revision: false, definition: false };
  const messages = [];
  const takeMessages = () => {
    const taken = [];
    for (const line of transport.takeLines()) {
      try {
        taken.push(JSON.parse(line));
      } catch {
        problems.push('a line on stdout is not JSON');
      }
    }
    messages.push(...taken);
    return taken;
  };

  mock.prepare(example.mock);
  writeFileSync(clockFile, '0');
  const transport = new RecordingStdio({
    command: process.execPath,
    args: [fileURLToPath(new URL('./entry.mjs', import.meta.url))],
    env: {
      VOX_TEST_API_PORT: String(mock.port),
      VOX_TEST_CLOCK_FILE: clockFile,
      // Only the stage of the largest permitted result names another contract.
      ...(contractFile === undefined ? {} : { VOX_TEST_CONTRACT_FILE: contractFile }),
    },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'vox-check', version: '1.0.0' }, { versionNegotiation: { mode } });
  let requestsCompared = 0;

  try {
    await client.connect(transport, { timeout: REQUEST_TIMEOUT_MS });
    // The messages of the negotiation are expected here. A tool result is not: no call was made yet.
    const handshake = takeMessages();
    if (handshake.some(carriesToolResult)) problems.push('the server wrote a tool result before the first call');
    // Both are required, so that a fallback of either side to another revision does not count.
    const negotiated = client.getNegotiatedProtocolVersion() === revision;
    const named = handshake.some((message) => isRecord(message.result) && namesRevision(message.result, revision));
    if (!negotiated) problems.push('the client did not negotiate this revision');
    if (!named) problems.push('the handshake of the server does not name this revision');
    seen.revision = negotiated && named;

    await client.listTools(undefined, { timeout: REQUEST_TIMEOUT_MS });
    const listed = takeMessages();
    const list = listed.length === 1 && isRecord(listed[0].result) ? listed[0].result : undefined;
    if (list === undefined) {
      problems.push(`the server wrote ${listed.length} message(s) for tools/list, not one result`);
    } else {
      const sameTools = isDeepStrictEqual(list.tools, tool.tools);
      const sameHints = isDeepStrictEqual(cacheHintsOf(list), tool.cacheHints[revision]);
      if (!sameTools) problems.push('the tools of tools/list differ from tool.json');
      if (!sameHints) problems.push('the cache hints of tools/list differ from tool.json');
      seen.definition = sameTools && sameHints;
      seen.definitionBytes = bytes(Array.isArray(list.tools) ? list.tools[0] ?? null : null);
      if (seen.definitionBytes > tool.sizeLimits.toolDefinitionBytes) {
        problems.push(
          `the tool definition takes ${seen.definitionBytes} bytes, over the limit of ${tool.sizeLimits.toolDefinitionBytes}`,
        );
      }
    }

    calls: for (const [stepIndex, step] of example.steps.entries()) {
      const wantStep = want.steps[stepIndex];
      for (let repeat = 0; repeat < timesOf(step); repeat++) {
        const differs = (text) => callProblems.push({ step: stepIndex + 1, call: repeat + 1, text });
        writeFileSync(clockFile, String((step.atMs ?? 0) + repeat * (step.everyMs ?? 0)));
        seen.calls++;

        let returned;
        let failure;
        try {
          returned = await client.callTool(
            { name: tool.tools[0].name, arguments: step.arguments },
            { timeout: REQUEST_TIMEOUT_MS },
          );
        } catch (error) {
          failure = error;
        }

        // The result as the server wrote it decides. The client may drop members that it does not know.
        const written = takeMessages();
        const onStdout = [];
        if (written.length !== 1 || !isRecord(written[0].result)) {
          differs(`the server wrote ${written.length} message(s), not one result`);
        } else {
          seen.results++;
          onStdout.push(...resultDifferences(written[0].result, wantStep.result));
          for (const difference of onStdout) differs(`the result: ${difference}`);
          const size = bytes(written[0].result);
          seen.largestResultBytes = Math.max(seen.largestResultBytes, size);
          if (size > tool.sizeLimits.toolResultBytes) {
            differs(`the result takes ${size} bytes, over the limit of ${tool.sizeLimits.toolResultBytes}`);
          }
        }
        // The result as the client returns it. A difference that the line above already names is not repeated.
        if (returned !== undefined) {
          for (const difference of resultDifferences(returned, wantStep.result)) {
            if (!onStdout.includes(difference)) differs(`the result as the client returns it: ${difference}`);
          }
        }

        for (const difference of requestDifferences(mock.requests.slice(requestsCompared), wantStep.requestsPerCall)) {
          differs(difference);
        }
        requestsCompared = mock.requests.length;

        if (failure !== undefined) {
          differs(`the client returned no result (${nameOf(failure)}), and the example stopped here`);
          break calls;
        }
      }
    }
  } catch (error) {
    problems.push(`the run stopped early (${nameOf(error)})`);
  } finally {
    await client.close().catch(() => {});
    await transport.close().catch(() => {});
  }

  // The process has ended and both of its streams have closed: nothing more can arrive.
  const status = await transport.ended;
  if (status === undefined) problems.push('the server process did not start');
  else if (status !== 0) problems.push(`the server process ended with status ${status}`);
  if (takeMessages().length > 0 || transport.unfinishedLine) {
    problems.push('the server wrote to stdout outside its answers');
  }

  // Every request up to the last call was compared with that call. The rest of the log must be empty.
  if (mock.requests.length > requestsCompared) {
    problems.push(`${mock.requests.length - requestsCompared} API request(s) arrived after the last call returned`);
  }
  if (mock.requests.length !== want.apiRequestsInTotal) {
    problems.push(`${mock.requests.length} API request(s) in total instead of ${want.apiRequestsInTotal}`);
  }
  if (mock.redirectRequests.length !== want.redirectTargetRequests) {
    problems.push(
      `${mock.redirectRequests.length} request(s) at the redirect destination instead of ${want.redirectTargetRequests}`,
    );
  }

  // The decoded messages are searched too, so that an escaped spelling cannot hide a marker.
  const decoded = JSON.stringify(messages);
  for (const needle of [canaries.prefix, ...canaries.phrases]) {
    if (transport.stdoutText.includes(needle)) problems.push(`"${needle}" appears on stdout`);
    else if (decoded.includes(needle)) problems.push(`"${needle}" appears on stdout in an escaped spelling`);
    if (transport.stderrText.includes(needle)) problems.push(`"${needle}" appears on stderr`);
  }

  return { problems: [...grouped(callProblems), ...new Set(problems)], ...seen };
}

/**
 * The largest result that a contract permits: a success with the longest
 * server name, service name and group name. No example reaches it, because
 * the examples use the names of the project.
 *
 * The stage runs the same server through the same test entry, once on every
 * revision, with a temporary contract that differs from `access.json` in the
 * server name and in the list of services. Everything an example requires is
 * required here too. The names are one repeated character: every character
 * that these names may hold takes one byte in JSON, so any name of the longest
 * length gives the largest size. The lengths of the service and of the group
 * come from `tool.json`, the length of the server name from the contract
 * format. The limit of the size is the one of `tool.json`.
 */
async function runLargestPermitted(mock, directory) {
  const definition = tool.tools[0];
  const shapes = Array.isArray(definition.outputSchema?.anyOf) ? definition.outputSchema.anyOf : [];
  const success = shapes.find((shape) => isRecord(shape?.properties?.ownerTeam));
  const model = examples.examples.find((example) => example.id === LARGEST_MODEL);
  const serviceLength = definition.inputSchema?.properties?.service?.maxLength;
  const groupLength = success?.properties.ownerTeam.maxLength;
  if (model === undefined || !Number.isInteger(serviceLength) || !Number.isInteger(groupLength)) {
    return { problems: ['the acceptance data do not give the example or the lengths that this stage needs'], sizes: new Map() };
  }
  const service = 's'.repeat(serviceLength);
  const group = 'g'.repeat(groupLength);

  const contract = JSON.parse(readFileSync(new URL('../access.json', import.meta.url), 'utf8'));
  contract.server = 'n'.repeat(SERVER_NAME_MAX_LENGTH);
  contract.tools.get_service_owner.allow = [{ service, reason: 'The longest permitted service name' }];
  const contractFile = join(directory, 'largest-access.json');
  writeFileSync(contractFile, JSON.stringify(contract));

  // The hidden owner names the same group as the relation, as in the model.
  const response = load(model.mock.body);
  response.metadata.name = service;
  response.spec.owner = `group:default/${group}`;
  response.relations = response.relations.map((relation) =>
    relation.type === 'ownedBy' ? { ...relation, targetRef: `group:default/${group}` } : relation,
  );
  const responseFile = join(directory, 'largest-response.json');
  writeFileSync(responseFile, JSON.stringify(response));

  const path = `${model.mock.path.slice(0, model.mock.path.lastIndexOf('/') + 1)}${service}`;
  // The mock resolves a body against the acceptance data. A complete file address stays as it is.
  const example = {
    id: LARGEST_PERMITTED,
    mock: { path, status: 200, body: pathToFileURL(responseFile).href },
    steps: [{ arguments: { service } }],
  };
  const want = {
    steps: [{ result: { success: { service, ownerTeam: group } }, requestsPerCall: [`GET ${path}`] }],
    apiRequestsInTotal: 1,
    redirectTargetRequests: 0,
  };

  const problems = [];
  const sizes = new Map();
  for (const chosen of REVISIONS) {
    const run = await runExample(example, want, mock, join(directory, 'clock'), chosen, contractFile);
    problems.push(...run.problems.map((problem) => `revision ${chosen.revision}: ${problem}`));
    // Without a result on stdout there is nothing to measure, and the stage fails.
    if (run.results === 1) sizes.set(chosen.revision, run.largestResultBytes);
    else if (run.problems.length === 0) problems.push(`revision ${chosen.revision}: no result was measured`);
  }
  return { problems, sizes };
}

/**
 * How the card on disk differs from the one that the project builds now from
 * `access.json` and the description of the operation.
 */
function cardDifferences(contract) {
  const found = [];
  const file = new URL('../ACCESS.md', import.meta.url);
  let card;
  try {
    card = accessCard(contract, readFileSync(new URL('../api/operation.md', import.meta.url), 'utf8'));
  } catch (error) {
    // The generator names what is wrong in a sentence of its own.
    found.push(`it cannot be built: ${error instanceof Error ? error.message : 'unexpected error'}`);
  }
  if (card !== undefined && (!existsSync(file) || readFileSync(file, 'utf8') !== card)) {
    found.push('it is not the card of access.json and api/operation.md: run "npm run card" and review the difference');
  }
  if (!isDeepStrictEqual(SIZE_LIMITS, tool.sizeLimits)) found.push('its size limits are not the ones of tool.json');
  return found;
}

async function main() {
  const contract = readContract(new URL('../access.json', import.meta.url));
  const services = contract.tools.get_service_owner.allow.map((entry) => entry.service);
  // The order of the services does not matter here. Exactly one file must be for this set.
  const matching = prepared.filter(
    (version) => version.allow.length === services.length && version.allow.every((service) => services.includes(service)),
  );
  if (matching.length !== 1) {
    console.log(
      matching.length === 0
        ? 'The check failed: access.json allows a set of services for which no expectations are prepared.'
        : 'The check failed: more than one file of prepared expectations is for the services that access.json allows.',
    );
    return false;
  }
  const expected = matching[0];

  const gaps = gapsInTheData(expected);
  if (gaps.length > 0) {
    for (const gap of gaps) console.log(`- ${gap}`);
    console.log('The check failed: the acceptance data are incomplete.');
    return false;
  }

  const total = { failed: 0, problems: 0, calls: 0, results: 0 };
  const perRevision = new Map(REVISIONS.map(({ revision }) => [revision, { starts: 0, revision: 0, definition: 0 }]));
  let definitionBytes = 0;
  let largest = { bytes: 0, id: '', revision: '' };
  let permitted = { problems: ['the stage did not run'], sizes: new Map() };
  const directory = mkdtempSync(join(tmpdir(), 'vox-check-'));
  let mock;
  try {
    mock = await startMockApi({ authorization: examples.authorization, acceptance });
    for (const example of examples.examples) {
      // An example agrees only when it agrees on every revision. Each problem names its revision.
      const problems = [];
      for (const chosen of REVISIONS) {
        const run = await runExample(example, expected.examples[example.id], mock, join(directory, 'clock'), chosen);
        problems.push(...run.problems.map((problem) => `revision ${chosen.revision}: ${problem}`));
        const counted = perRevision.get(chosen.revision);
        counted.starts++;
        counted.revision += run.revision ? 1 : 0;
        counted.definition += run.definition ? 1 : 0;
        total.calls += run.calls;
        total.results += run.results;
        definitionBytes = Math.max(definitionBytes, run.definitionBytes);
        if (run.largestResultBytes > largest.bytes) {
          largest = { bytes: run.largestResultBytes, id: example.id, revision: chosen.revision };
        }
      }
      console.log(`${problems.length === 0 ? 'ok    ' : 'FAILED'}  ${example.id}`);
      for (const problem of problems) console.log(`        - ${problem}`);
      if (problems.length > 0) total.failed++;
      total.problems += problems.length;
    }
    const card = cardDifferences(contract);
    console.log(`${card.length === 0 ? 'ok    ' : 'FAILED'}  ACCESS.md`);
    for (const problem of card) console.log(`        - ${problem}`);
    total.problems += card.length;

    permitted = await runLargestPermitted(mock, directory);
  } finally {
    mock?.close();
    rmSync(directory, { recursive: true, force: true });
  }

  console.log(`${permitted.problems.length === 0 ? 'ok    ' : 'FAILED'}  ${LARGEST_PERMITTED}`);
  for (const problem of permitted.problems) console.log(`        - ${problem}`);
  total.problems += permitted.problems.length;

  const count = examples.examples.length;
  const inOneRevision = examples.examples.flatMap((example) => example.steps).reduce((sum, step) => sum + timesOf(step), 0);
  const scheduled = inOneRevision * REVISIONS.length;
  const where = largest.id === '' ? 'no example' : `${largest.id} on ${largest.revision}`;
  console.log('');
  console.log(`Access version ${expected.accessVersion}: ${expected.allow.join(', ')}.`);
  console.log(`Examples: ${count - total.failed} of ${count} agree on both revisions. Tool calls: ${total.calls} of ${scheduled}. Results on stdout: ${total.results}.`);
  for (const [revision, counted] of perRevision) {
    console.log(`Revision ${revision}: ${counted.starts} fresh starts, the revision on ${counted.revision}, the expected tool definition and cache hints on ${counted.definition}.`);
  }
  console.log(`Tool definition: ${definitionBytes} bytes, limit ${tool.sizeLimits.toolDefinitionBytes}.`);
  console.log(`Largest tool result in the examples: ${largest.bytes} bytes, limit ${tool.sizeLimits.toolResultBytes}, in ${where}.`);
  const measured = REVISIONS.map(({ revision }) =>
    permitted.sizes.has(revision) ? `${permitted.sizes.get(revision)} bytes on ${revision}` : `no result on ${revision}`,
  );
  console.log(`Largest permitted tool result: ${measured.join(', ')}, limit ${tool.sizeLimits.toolResultBytes}.`);
  console.log(total.problems === 0 ? 'The check passed.' : `The check failed: ${total.problems} problem(s).`);
  return total.problems === 0;
}

process.exitCode = 1;
try {
  if (await main()) process.exitCode = 0;
} catch (error) {
  console.log(`The check failed: it could not run (${error instanceof Error ? error.message : 'unexpected error'}).`);
}
