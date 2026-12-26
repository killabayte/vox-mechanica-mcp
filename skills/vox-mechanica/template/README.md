# Service owner from a Backstage catalog: an MCP server

This project is a small MCP server with one read-only tool, `get_service_owner`. An agent asks it which team owns a service in a Backstage catalog. It answers only for the services that the contract [`access.json`](access.json) allows, and it returns the name of the service and the name of the owning group, nothing else.

The project comes from the template of [Vox Mechanica MCP](https://github.com/killabayte/vox-mechanica-mcp). It builds, starts and checks itself without a model and without that skill.

**Two files hold the decisions of the owner:** `access.json`, and the access card `ACCESS.md` that is built from it. Everything else is the same in every project of this template. A copy of the template whose `access.json` is not filled in yet has no card, and it can neither start nor pass its check.

## What is here

| Path | What it is |
|---|---|
| [`access.json`](access.json) | The contract: the access decisions |
| [`ACCESS.md`](ACCESS.md) | The access card: the same decisions and the limits of the operation in plain words, on one screen. Built by `npm run card` |
| [`src/`](src) | The server: the contract validator, the tool with the rate limit and the allow list, the one request and the owner rule. Also the builder of the access card, `card.ts` and `write-card.ts` |
| `package.json`, `package-lock.json`, `tsconfig.json` | The exact dependency versions and the build settings |
| [`api/backstage-catalog.openapi.yaml`](api/backstage-catalog.openapi.yaml) | The saved part of the Backstage catalog API: the operation `GetEntityByName` and what it refers to |
| [`api/operation.md`](api/operation.md) | The description of the supported operation: the request, the owner rule, the accepted group names, the refusals, the sources, and the four rows that the access card takes from it |
| [`api/NOTICE`](api/NOTICE) | The attribution for the saved part of the Backstage API |
| [`tests/acceptance/`](tests/acceptance/README.md) | The independent examples: inputs, mock API responses, expected results and expected requests for both access versions |
| [`tests/check.mjs`](tests/check.mjs) | The check: runs the examples against the built server through an MCP client, and compares the access card with a fresh build |
| [`tests/revisions.mjs`](tests/revisions.mjs) | The two protocol revisions that the check requires, and how the MCP client is told to use each |
| [`tests/mock-api.mjs`](tests/mock-api.mjs) | The mock API of the check, which records every request |
| [`tests/sensitivity.mjs`](tests/sensitivity.mjs) | The sensitivity of the check: plants two violations in a copy of the server and requires the check to fail on each |
| [`tests/entry.mjs`](tests/entry.mjs) | The test entry point: starts the server against the mock API. Not part of a production start |

## The access versions that the check knows

| Access version | Allowed services |
|---|---|
| 1 | `checkout` |
| 2 | `checkout`, `ledger` |

The check brings independent examples that were prepared in advance for these two lists of services, and for a catalog API with the base path `/api/catalog`. A project with another list or another base path fails its check until examples for it are prepared and reviewed.

The tool, its input and its output are the same in both access versions. Only the list of allowed services differs. The `allow` list of `access.json` decides which access version the project has, and the card [`ACCESS.md`](ACCESS.md) shows the services. The contract format version, the field `version` of `access.json`, is 1 in both.

## The access card and a change of access

[`ACCESS.md`](ACCESS.md) says in plain words who gets which access: the server, the address, the credential, the tool, the allowed services with their reasons, the request, the limits and the refusals. It is built, not written by hand:

```sh
npm run card
```

The command builds the project and writes `ACCESS.md` from two sources. It changes no other file.

- **The contract [`access.json`](access.json)** gives the server, the address, the credential, the tool with its description and purpose, the allowed services in their order, and the refusal codes. Its values are written as they are.
- **The description of the supported operation, [`api/operation.md`](api/operation.md),** gives the rows `Request`, `Limits`, `Returns` and `Data` from its one block of card rows. The request and the numbers of the row `Limits` must be the ones of the server code, or no card is built.

The same sources give the same bytes. The size limits on the card are the ones that the check measures.

**A change of access** is a change of `access.json`, followed by `npm run card` and `npm run check`. A reviewer reads the difference of the card. Adding `ledger` shows as one line, for example:

```diff
 Services     checkout — The on-call engineers handle checkout incidents
+             ledger — The on-call engineers have taken responsibility for ledger
```

The check then takes the expectations that were prepared for the new list of services. It fails when none were prepared for that list. The code of the check and the expectations do not change.

## Build and start

The server was built and run with Node.js 22.6.0 and npm 10.8.2 on macOS. No other version was tried.

1. **Review the address.** The token is sent to `upstream.baseUrl` of `access.json` and nowhere else. Make sure it is the address of your catalog.
2. **Build.**

   ```sh
   npm ci --ignore-scripts
   npm run build
   ```

3. **Start.** Supply the token in the environment variable `BACKSTAGE_TOKEN` of the process and run:

   ```sh
   node dist/main.js
   ```

- **The server speaks MCP over stdio.** An MCP host starts it as a child process with the command `node dist/main.js` and the variable `BACKSTAGE_TOKEN`: see [Register the server in an agent](#register-the-server-in-an-agent). Start `node` directly: standard output carries only the protocol, and a wrapper such as an npm script writes its own lines there.
- **Use a dedicated read-only token** of the catalog. The server cannot verify what a token is allowed to do.
- **Everyone who starts the server with this configuration gets the same access.** The server does not check who is asking.

## Register the server in an agent

An MCP host starts the server as a child process. You register the command once. You do not need to keep the server running in a terminal.

The steps were tried with Claude Code 2.1.358 and Codex CLI 0.167.0, with Node.js 22.6.0 on macOS. No other host or version was tried.

- **Give the variable name, never the token value.** Both entries hold only the name of the variable. The host reads the value from the environment in which you start it. Do not pass the value with `-e BACKSTAGE_TOKEN=...` or `--env BACKSTAGE_TOKEN=...`. The host saves it in its configuration file. A token typed into the command line can also remain in your shell history.
- **Register first, supply the token afterwards.** Then start the host from an environment that holds `BACKSTAGE_TOKEN`.
- **The registration is for your user.** The tool becomes available in every project that you open with the host, and the host starts the server with your token. Register the server only in a host that you trust with this token.
- **Give the absolute path.** In both entries replace `/absolute/path/to/project` with the folder of this project. `payments-catalog` is the name under which the host lists the server. Start `node` directly, as the entries do.

**Claude Code.** The single quotes keep `${BACKSTAGE_TOKEN}` as text, so that the entry stores the name and not the value:

```sh
claude mcp add-json --scope user payments-catalog '{"command":"node","args":["/absolute/path/to/project/dist/main.js"],"env":{"BACKSTAGE_TOKEN":"${BACKSTAGE_TOKEN}"}}'
```

To remove the registration:

```sh
claude mcp remove payments-catalog -s user
```

**Codex.** `codex mcp add` of this version cannot write `env_vars`, the list of variables that Codex passes to the server from its own environment. Add the entry to `~/.codex/config.toml` by hand:

```toml
[mcp_servers.payments-catalog]
command = "node"
args = ["/absolute/path/to/project/dist/main.js"]
env_vars = ["BACKSTAGE_TOKEN"]
```

To remove the registration:

```sh
codex mcp remove payments-catalog
```

**What was tried, and what was not.** For each host, registration and removal were tried in an isolated configuration directory. Claude Code stored `${BACKSTAGE_TOKEN}` as text, and Codex read `env_vars` from the block. In one headless conversation with each host, `get_service_owner` returned the owning team of a permitted service after exactly one request to a local test catalog with the correct token. For a service outside the list it returned `NOT_ALLOWED` without a request. The token value appeared in no configuration file or recorded output. For these conversations the server settings were supplied on the command line, with one additional variable, `NODE_EXTRA_CA_CERTS`, for the test certificate authority. Loading the stored registration in a conversation was not tried.

## Check

```sh
npm ci --ignore-scripts
npm run check
```

The command builds the server and runs [`tests/check.mjs`](tests/check.mjs). The check needs no credentials and no network beyond the loopback address. It was run with Node.js 22.6.0 on macOS.

1. It starts a mock API on the loopback address. The mock returns the prepared responses of the acceptance data and records every request.
2. For each of the 17 examples it starts the built server as a new process twice, once for each protocol revision of `tests/revisions.mjs`, and calls it with the MCP client of the SDK: on 2026-07-28 and on 2025-11-25. On every start it requires that the client negotiated the chosen revision and that the handshake of the server names it. A start on another revision does not count.
3. It compares the tool definition and the cache hints of the revision with `tool.json`, and every result and every recorded request with the prepared expectations of the access version: `expected.v1.json` or `expected.v2.json`, the one that names the same services as the `allow` list of `access.json`. A result is compared twice: as the client returns it and as the server wrote it.
4. It measures the tool definition and every result and compares the sizes with the limits of `tool.json`.
5. It searches everything the server wrote to stdout and stderr for the markers of `canaries.json`. The fake token is one of them.
6. It builds the access card from `access.json` and `api/operation.md` and compares it with the file `ACCESS.md` byte for byte. A missing or outdated card fails the check. The check never writes the card.
7. It measures the largest result that a contract permits. No example reaches it, because the examples use the names of the project. The check starts the server once more on each revision with a temporary contract: `access.json` with the longest permitted server name, 32 characters, and with one allowed service of the longest permitted name, 63 characters. The mock returns a component of that name whose owner is one group of the longest permitted name, 63 characters. Everything that an example requires is required here too, and the result must keep the limit of `tool.json`. The temporary contract is written to a temporary directory. `access.json` and `ACCESS.md` are only read.

The check prints one line for each example, one for the card and one for the largest permitted result, then the access version, one line of counts for each revision, the measured sizes and `The check passed.`, and ends with exit status 0. The counts of examples and of tool calls are those of the examples: the two calls of step 7 are not among them. An example is `ok` only when it agrees on both revisions. After any difference the exit status is 1, and the report names the example, the revision, the call and what differs. The report does not repeat values that the server produced.

**The test entry point** [`tests/entry.mjs`](tests/entry.mjs) starts the same server code as `dist/main.js`, with three differences:

- The address is `http://127.0.0.1` with the port of the mock API and the base path of `access.json`. Only this entry point permits HTTP.
- The token is the fake one of the acceptance data. The entry point takes no address and no token from the environment.
- The clock of the rate limit is set by the check, so the rate example does not wait a minute.

For step 7 the check names its temporary contract in the variable `VOX_TEST_CONTRACT_FILE`. The entry point reads and validates it in place of `access.json`. The address, the token and the clock stay as above.

**The two sizes of results.** `Largest tool result in the examples` is the largest result that an example produced. `Largest permitted tool result` is the result of step 7 on each revision. With SDK 2.6.0 and package version `0.1.0` it takes 511 bytes on revision 2026-07-28, one byte below the limit, and 378 bytes on revision 2025-11-25. On revision 2026-07-28 the version of `package.json` travels with every result, so a version that is two characters longer fails the check. When the line `largest-permitted-result` fails, review what changed in the package version, in the SDK or in the shape of a result. A shorter server name in `access.json` does not help, because step 7 always uses the longest permitted name. The limit stays as agreed.

**One run covers one access version.** If `access.json` allows a set of services for which no expectations were prepared, the check fails before it starts a server. In both access versions the tool definition is compared with the same `tool.json`, so it is the same in both.

**The same answers on both revisions.** The tool definition, the results, the refusals and the requests to the API are expected to be the same on both, and they are compared with the same expectations. What differs is the envelope of the protocol:

| | Revision 2026-07-28 | Revision 2025-11-25 |
|---|---|---|
| Handshake | `server/discover`, whose answer lists the revision | `initialize`, whose answer gives the revision |
| Cache hints of `tools/list` | `ttlMs` 0 and `cacheScope` `private` | None |
| Added to a tool result | `resultType` and `_meta` with the server name and version | Nothing |
| Size of the same result | Larger. Both largest results of the report are on this revision | Smaller |

Only the MCP client of the pinned SDK was tried, over stdio. The official conformance tests of MCP were not run.

**What the check does not cover:** the limits of 5 seconds and 256 KiB, which have no example in the acceptance data, the text of `api/operation.md` outside its block of card rows, and a real catalog. The server of the template was run once against a real Backstage, version 1.58.0, with synthetic entities. The [record](https://github.com/killabayte/vox-mechanica-mcp/blob/main/docs/BACKSTAGE.md) says what that showed, and [`api/operation.md`](api/operation.md) names what a result does not say.

### Sensitivity of the check

```sh
npm run check:sensitivity
```

A check that never fails shows nothing. This command plants two violations in the server, one after the other, and requires the check to fail on each for the reason of that violation. Before the first and after the last, the ordinary check must pass.

| Name | Planted violation | What the check must report |
|---|---|---|
| `extra-request` | An API request on a `NOT_ALLOWED` refusal. The refusal itself stays correct | `1 API request(s) instead of 0` on each revision, in the examples that expect `NOT_ALLOWED`, and in no other: `billing-not-allowed` and `ledger-one-group` in access version 1, `billing-not-allowed` alone in access version 2 |
| `canary` | The owner is taken from `spec.owner`, a field of the API response that the server must not read. Its value is a valid group name, so the result still fits the output schema | `"vox-canary-" appears on stdout` on each revision, in `checkout-one-group` and `rate-limit`, and in no other example, in both access versions. The mock response of `ledger` has no marker in that field |

`npm run check:sensitivity -- extra-request` and `npm run check:sensitivity -- canary` plant one violation alone, between the two ordinary checks.

Each violation is planted in a fresh copy of the project in a temporary directory. One piece of the source is replaced there, the copy is built and checked, and the copy is removed. The source in this directory is only read.

A run that ends with `The check is sensitive to both violations.` and exit status 0 means that the check passed on the unchanged server, ran to its end and failed on each planted violation in exactly the expected examples with the expected reason on each of the two revisions while the lines of the access card and of the largest permitted result stayed `ok`, and passed again in the same access version. A check that misses a violation, fails for the reason of the other one, or does not finish its report makes the command fail.

## When the server does not start

The server writes the reason to standard error and exits with code 1 before it serves a call:

- `BACKSTAGE_TOKEN` is not set, is empty, begins or ends with white space, or cannot be sent in a header.
- `access.json` is not valid JSON, has an unknown field or lacks a field.
- `upstream.baseUrl` is not an HTTPS address written exactly as it is used: no credentials, no query, no fragment, no trailing slash.
- `upstream.tokenEnv` is not `BACKSTAGE_TOKEN`.
- `server` is not 1 to 32 characters of lower-case Latin letters, digits and hyphens, or it begins or ends with a hyphen.
- `description` is not one line of 1 to 160 printable ASCII characters.
- The tool, the operation, the output fields or the refusal codes differ from the supported operation.
- A service in `allow` is not a name that the tool accepts, is listed twice or has no reason.
- `purpose`, a `reason` or `source.file` is empty or is not one line of text.

## Limits that need no setting

| Limit | Value |
|---|---|
| Valid calls admitted | 60 in any 60 seconds for each process |
| API requests for one call | At most one, on a connection of its own. Nothing is repeated, and no redirect is followed |
| Time for the request and its response | 5 seconds |
| Decoded response data | 256 KiB |
| Encoding of the response | None or gzip. A response in another encoding is refused |
| Structured content of a valid tool call | `service` and `ownerTeam`, or one of four refusal codes |

Invalid arguments receive a fixed validation error of the SDK without structured content.

## What the acceptance data needs

Nothing: no network, no secrets, no installed program. Every address in it is fictitious, and the token is a marker, not a credential.
