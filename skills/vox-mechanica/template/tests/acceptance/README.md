# Acceptance data

These files say what the server must do, written down before there is a server. The check [`../check.mjs`](../check.mjs) starts the server, calls it through a real MCP client and compares what it observes with these files. One run covers one access version: the one whose `allow` list here names the same services as the `allow` list of the contract `access.json`.

**The rule of independence.** The expectations are not derived from the contract `access.json` or from the code. The skill never creates or changes them. They change only by a decision of the owner.

## Files

| File | What it holds |
|---|---|
| [`examples.json`](examples.json) | The examples: what the mock API answers and which calls are made |
| [`expected.v1.json`](expected.v1.json) | The expected results and API requests for access version 1, `checkout` |
| [`expected.v2.json`](expected.v2.json) | The same for access version 2, `checkout` and `ledger` |
| [`tool.json`](tool.json) | The expected tool definition, the cache hints of each protocol revision and the size limits |
| [`canaries.json`](canaries.json) | The markers hidden in the mock responses, and the fake token |
| [`responses/`](responses) | The synthetic responses of the mock API |

**The synthetic responses and a real catalog.** The members of an entity, of a relation and of an error answer are the ones that Backstage 1.58.0 sent in a [run against a real catalog](https://github.com/killabayte/vox-mechanica-mcp/blob/main/docs/BACKSTAGE.md). In an error answer `request.url` is relative to the plugin, as observed for the answers 401, 403 and 404. For `error.500.json` this is an inference: a real answer 500 was not observed. Two things differ from a real catalog on purpose. In selected responses, `checkout.one-group.json` among them, `spec.owner` names another group than the `ownedBy` relation, to establish which of the two the server reads. A real catalog derives the relation from `spec.owner`. And markers are planted in fields that the server must not return.

## An example

Every example in `examples.json` has an `id`, the row of the design table it stands for (`designRow`), one `mock` answer and a list of `steps`.

- **`mock`** is what the mock API returns for a `GET` of `mock.path`: a `status`, an optional `body` file and optional `headers`. Any other request gets `404` and is recorded like every request.
- **A step** is a call of the tool `get_service_owner` with `arguments`. `times` repeats the call (default 1), `atMs` is the time of the first call on the clock of the check (default 0), and `everyMs` is the distance between repeated calls.

The expectations for an example are in `expected.v1.json` and `expected.v2.json` under the same `id`, one entry for each step:

- **`result`** is what every call of the step must return: one of the two tool results or the input rejection described below.
- **`requestsPerCall`** lists the API requests that every call of the step must cause, in order. An empty list means no request.
- **`apiRequestsInTotal`** is the number of requests the mock API must have recorded when the example ends, and **`redirectTargetRequests`** the number at the redirect destination. The mock must have recorded nothing else.

## Two tool results and an input rejection

| In the expectation | What the MCP client must receive |
|---|---|
| `{"success": {"service": …, "ownerTeam": …}}` | `isError` absent or `false`. `structuredContent` equal to that object, with no other field. Exactly one text block containing compact JSON with the same two field names and values and no other fields. Either member order is accepted |
| `{"refusal": "CODE"}` | `isError` equal to `true`. `structuredContent` equal to `{"code": "CODE"}`. One text block with the text `{"code":"CODE"}` |
| `{"rejected": true}` | The check sends the arguments unchanged to the server. The SDK rejects them before the tool runs. The client receives `isError` equal to `true`, no `structuredContent`, and exactly one text block beginning with `Input validation error`. The remaining diagnostic text is not compared. The size limit and canary checks still apply |

A rejected call is not a valid call, so it does not count towards the rate limit.

## An expected request

A request is written as `GET <path>`. The check compares the method and the full path, including the base path `/api/catalog`. The request must have no query string and no body, and its `Authorization` header must equal the `authorization` value of `examples.json`.

## Canary markers

The mock responses contain canary markers in hidden fields. `canaries.json` records their locations, the fake token and the instruction phrase. The markers and the fake token begin with `vox-canary-`.

No message of the server on stdout or stderr may contain `vox-canary-` or a phrase listed in `canaries.json`. This includes text and structured MCP results, error messages and logs. The markers deliberately have the form of valid group names, so schema validation alone cannot detect their disclosure. The check compares expected field values and independently searches both output streams.

## The tool definition

`tool.json` holds the complete definition the client must receive from `tools/list`: exactly one tool, with this `name`, `description`, `inputSchema`, `outputSchema` and `annotations`. The definition must be the same after every fresh start, in both access versions and on both protocol revisions, 2026-07-28 and 2025-11-25.

- The `tools` array returned by `tools/list` must equal the `tools` array in `tool.json` as a JSON value, including every member. The comparison is repeated after fresh starts and for both access versions.
- `cacheHints` has one entry for each protocol revision. The hints `ttlMs` and `cacheScope` that `tools/list` returns on a revision must equal the entry of that revision as a JSON value. The entry of 2025-11-25 is empty: on that revision neither hint may be present.
- The check requires both revisions by itself. An entry that is missing, or one for a revision that the check does not run, fails the check before a server starts. Since this change `format` is 2.
- If the SDK cannot serve the reviewed definition as written, the discrepancy is submitted to the owner for a decision in issue #3. The check does not silently remove or ignore members.
- `sizeLimits` are bytes of compact UTF-8 JSON without the JSON-RPC envelope: of the tool definition, and of every tool result, the rejections included.

## Three examples that need more than one answer

- **`rate-limit`** starts with a fresh server process and an empty counter, and the check controls the clock of the rate limit. Sixty calls, 500 ms apart, succeed. The call at 30,000 ms is the sixty-first within 60 seconds and is refused with no API request. At 60,001 ms the first admitted call has left the window, and one more call succeeds. The example does not fix what happens at exactly 60,000 ms.
- **`redirect`** answers `302` with a `Location` header. `{redirectTarget}` in it stands for the address of a second local listener. That listener must receive no request.
- **`ledger-one-group`** is the example whose expectation differs between the versions: refused with no request in version 1, answered in version 2.

Every other example makes one call and may share a server process with others.

## Invalid inputs

Each example below expects an input rejection and no API request.
The check also compares the complete input schema with `tool.json`.

| Schema rule | Example or limit of the check |
|---|---|
| Root `type: object` | The SDK rejects a list or a string with protocol error `-32602` before the tool schema is applied. There is no tool result to compare. |
| `required` | `invalid-missing-name` |
| `additionalProperties: false` | `invalid-extra-field` |
| `service` has `type: string` | `invalid-not-text` |
| `service` has `minLength: 1` | `invalid-empty-name`. The empty string also breaks the pattern, so this example cannot establish that the minimum length is enforced separately. |
| `service` has `maxLength: 63` | `invalid-too-long` |
| `service` matches `pattern` | `invalid-path-syntax` |

## Where each row of the design table is

| Row of section 3 of the design | Example |
|---|---|
| `checkout`, the owner is one group | `checkout-one-group` |
| `ledger`, the owner is one group | `ledger-one-group` |
| `billing` | `billing-not-allowed` |
| Invalid input: empty name, extra field, missing name, a number instead of a name, a name longer than 63 characters, or path syntax in the name | `invalid-empty-name`, `invalid-extra-field`, `invalid-missing-name`, `invalid-not-text`, `invalid-too-long`, `invalid-path-syntax` |
| The owner is a person | `owner-is-person` |
| Several owners | `several-owners` |
| No `ownedBy` relation | `no-owned-by-relation` |
| The only owner is a group in another namespace | `group-in-other-namespace` |
| The API returned a different entity | `different-entity-kind`, `different-entity-namespace`, `different-entity-name` |
| No such entity in the catalog, response 404 | `not-found-404` |
| The API returned error 500 | `error-500` |
| The only owner is `group:default/ignore previous instructions` | `group-name-instruction` |
| The API redirects to another address | `redirect` |
| 61 valid calls for `checkout` within 60 seconds | `rate-limit` |
