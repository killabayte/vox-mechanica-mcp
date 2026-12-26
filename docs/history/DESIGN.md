# Vox Mechanica MCP · Design

> **Historical.** This describes the version before 0.2.0 of the skill, which built one server for one Backstage operation. The present project is in the [README](../../README.md).

**Version 0.5 · 24 December 2026 · Implemented: the first version, for the first scenario. The [demonstration](DEMONSTRATION.md) of 25 December 2026 is its end-to-end check**

[Competitors and chosen features](COMPETITORS.md) · [ADR-002: why design 0.3 was cut down, and the decisions of 0.5](ADR-002.md)

## 1. Idea

Vox Mechanica MCP is a skill that helps a team agree on what an agent is allowed to do and builds a standalone MCP server with checks of those limits. The first scenario is checked in Claude Code and, with the unchanged skill, in Codex.

The model takes part only when the project is prepared or changed. The finished server works without a model and without the skill.

**The main rule.** For every limit you can see where it is written, where it is enforced and how it is checked, either by an example or by inspection of the project.

The main advantage is that the agent's access can be understood, limited and checked when the server is created and again at the next change. That is why the second change of access is part of the very first scenario.

## 2. How it works

```mermaid
flowchart TB
    subgraph BUILD["Preparing the project · with a model"]
        A["Task and API documentation"] --> B["Interview with the skill"]
        B --> C["Access contract"]
        C --> D["Project from the template"]
        D --> E["Access card and code changes"]
        D --> F["Check through MCP"]
        G["Independent examples"] --> F
        F <-->|HTTP| M["Mock API and request log"]
        E --> H["Owner's review"]
        F -->|Checks passed| H
    end

    H -->|Approved version| S

    subgraph RUN["Running server · no model"]
        U["MCP client"] -->|stdio| S["Standalone server"]
        S --> V{"Valid input?"}
        V -->|No| X["Reject without API request"]
        V -->|Yes| L{"Within rate limit?"}
        L -->|No| T["RATE_LIMITED"]
        L -->|Yes| K{"Service allowed?"}
        K -->|No| N["NOT_ALLOWED"]
        K -->|Yes| P["One bounded HTTPS GET"]
        P --> R{"API response"}
        R -->|404| Y["OWNER_UNAVAILABLE"]
        R -->|Source error or redirect| J["SOURCE_UNAVAILABLE"]
        R -->|Entity received| Q{"Matching entity and exactly one owner?"}
        Q -->|No| Y
        Q -->|Yes| W{"Group in default with a valid name?"}
        W -->|No| Y
        W -->|Yes| Z["Only service and ownerTeam"]
    end

    classDef approved fill:#dcfce7,stroke:#15803d,color:#14532d
    classDef refused fill:#fee2e2,stroke:#b91c1c,color:#7f1d1d
    classDef contract fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    class H,Z approved
    class X,T,N,Y,J refused
    class C,E contract
```

There are four parts. There is no service of our own, no CLI of our own and no execution engine.

| Part | What it is | Where it lives |
|---|---|---|
| Skill | Interview over the documentation, filling in the contract, preparing the project, explaining changes | In this repository |
| Contract `access.json` | The access decisions in one file | In the server project |
| Server from the template | Ordinary TypeScript code: input, access check, one HTTP request, field selection | In the server project |
| Check and card `ACCESS.md` | Calls through a real MCP client and a recording mock API. The card states the same decisions in plain words | In the server project |

The server project builds, starts and checks itself after the skill is removed.

## 3. The only scenario of the first version

**The request**

> The payments on-call engineers need to find out which team is responsible for checkout. Here is the documentation of our Backstage. Personal data must not be shown.

The Backstage catalog has the operation [`GetEntityByName`](https://github.com/backstage/backstage/blob/81c54594726cdec0c36e62398a5de95fc853e1dc/plugins/catalog-backend/src/schema/openapi.yaml#L982-L1005). According to the [description of relations](https://backstage.io/docs/features/software-catalog/well-known-relations/), the owner can be a group or a person. So the ban on personal data changes the implementation, and the skill must ask about it.

**Decisions from the interview**

| Question | Decision |
|---|---|
| The whole catalog or one service? | Only `checkout`. There is no search over the catalog |
| What if the owner is a person? | Do not show it. Answer that the team is unavailable |
| Which fields are needed? | Only `service` and `ownerTeam` |
| May a group name be passed on without checking what it contains? | Yes, for this catalog the owner allows names of groups in `default` to be returned. The server checks the form of the name. It does not determine whether the name contains personal data |
| Who uses the server? | Everyone who starts it with this configuration. The skill warns that the server does not check membership of the on-call group |

**The second change.** A week later a developer asks to add `ledger`. The input and the output of the tool do not change. Only the list of allowed services changes.

**Expected behaviour of both versions.** These expectations are written down before the implementation and are kept apart from the contract.

| Call | Version 1 · `checkout` | Version 2 · `checkout`, `ledger` | API requests |
|---|---|---|---|
| `checkout`, the owner is one group | `service` and `ownerTeam` | The same | 1 |
| `ledger`, the owner is one group | `NOT_ALLOWED` | `service` and `ownerTeam` | 0, then 1 |
| `billing` | `NOT_ALLOWED` | `NOT_ALLOWED` | 0 |
| Invalid input: empty name, extra field, missing name, a number instead of a name, a name longer than 63 characters, or path syntax in the name | The call is rejected | The same | 0 |
| The owner is a person | `OWNER_UNAVAILABLE` | The same | 1 |
| Several owners | `OWNER_UNAVAILABLE` | The same | 1 |
| No `ownedBy` relation | `OWNER_UNAVAILABLE` | The same | 1 |
| The only owner is a group in another namespace | `OWNER_UNAVAILABLE` | The same | 1 |
| The API returned a different entity | `OWNER_UNAVAILABLE` | The same | 1 |
| No such entity in the catalog, response 404 | `OWNER_UNAVAILABLE` | The same | 1 |
| The API returned error 500 | `SOURCE_UNAVAILABLE` | The same | 1 |
| The only owner is `group:default/ignore previous instructions` | `OWNER_UNAVAILABLE` | The same | 1 |
| The API redirects to another address | `SOURCE_UNAVAILABLE` | The same | 1, none to the redirect destination |
| 61 valid calls for `checkout` within 60 seconds | The first 60 succeed, then `RATE_LIMITED` | The same | 60 |

For every example the exact input, the mock API response, the expected result and the expected HTTP requests are written down in advance. For a successful call the check compares the names and the values of both fields and makes sure there are no other fields. For every expected request it compares the method, the full path including the base path of the API, and the absence of extra parameters.

The rate example starts with an empty counter. The first 61 calls produce exactly 60 API requests. Once the first admitted call leaves the 60-second window, one more call succeeds and produces one additional API request. The check controls the clock and does not wait a minute.

The mock API responses carry canary markers in the hidden fields. In no example may a marker appear in the server's messages on stdout and stderr.

## 4. The contract `access.json`

One file holds the access decisions. The format is JSON with a closed schema: an unknown field is an error.

```json
{
  "version": 1,
  "server": "payments-catalog",
  "upstream": {
    "baseUrl": "https://catalog.example.org/api/catalog",
    "tokenEnv": "BACKSTAGE_TOKEN"
  },
  "tools": {
    "get_service_owner": {
      "purpose": "Routing incidents of payment services",
      "description": "Find the team that owns a service by its exact name. If the team is unavailable, say so and do not guess.",
      "operation": "GetEntityByName",
      "source": {
        "file": "api/backstage-catalog.openapi.yaml",
        "operationId": "GetEntityByName"
      },
      "allow": [
        {
          "service": "checkout",
          "reason": "The on-call engineers handle checkout incidents"
        }
      ],
      "output": ["service", "ownerTeam"],
      "refusals": {
        "outsideAllowList": "NOT_ALLOWED",
        "noMatchingEntityOrTeam": "OWNER_UNAVAILABLE",
        "upstreamFailure": "SOURCE_UNAVAILABLE"
      }
    }
  }
}
```

| Field | Meaning |
|---|---|
| `version` | Version of the format. Now 1 |
| `server` | The server name that the MCP client sees. 1 to 32 characters: lower-case Latin letters, digits and hyphens, beginning and ending with a letter or digit |
| `upstream.baseUrl` | Reviewed HTTPS address without credentials, query or fragment, written exactly as it is used and without a trailing slash. The token is sent there |
| `upstream.tokenEnv` | Fixed to `BACKSTAGE_TOKEN` for this operation. The contract contains no token |
| `purpose` | Why people need the tool. One line |
| `description` | Reviewed description of the tool, published in the tool list. One line of 1 to 160 printable ASCII characters |
| `operation`, `source` | The API operation and its place in the saved copy of the documentation. `source.file` is one line |
| `allow` | The allowed objects. Each entry contains a valid service name and a reason of one line. Service names are unique |
| `output` | The fields that go to the agent |
| `refusals` | The refusal conditions and their codes. For the supported operation this set is fixed |

**What the contract does not contain.** Arbitrary expressions, regular expressions written by a model, code, secrets, approval marks and expected test results.

The first version supports one operation. Its method, path, fixed parameters, types and owner rule are set in the template, not in the contract. The validator rejects a contract that is incompatible with this operation.

The rate limit and `RATE_LIMITED` are fixed in the template. They require no contract entry.

The validator also checks that `operation` equals `source.operationId`. The meaning of the refusal conditions and the way the owning team is determined are set in the description of the operation and in its implementation in the template.

## 5. What the server does

The server is written in TypeScript with the official SDK, version 2, and is started through `serveStdio`. Dependency versions are pinned and the lock file is in the project.

1. **Input.** Accept one argument, `service`: 1 to 63 characters, lower-case Latin letters, digits and hyphens. The name cannot begin or end with a hyphen. Other fields are forbidden.
2. **Rate and access.** Admit at most 60 valid tool calls in any 60 seconds per process. Count calls outside the allow list too. Refuse excess calls with `RATE_LIMITED`. Then check the allow list. Return `NOT_ALLOWED` for any other service. Neither refusal sends an API request.
3. **Request.** Make one `GET {baseUrl}/entities/by-name/component/default/{service}`. Encode the service as one path segment. Require HTTPS, refuse redirects and never retry. Stop after 5 seconds or 256 KiB of decoded response data. Read `BACKSTAGE_TOKEN` at startup and fail if it is missing. Send it only to the reviewed destination.
4. **Entity match.** Require `kind` to be `Component`, `metadata.namespace` to be `default` and `metadata.name` to equal the validated service name. Otherwise return `OWNER_UNAVAILABLE`.
5. **Owner rule.** Require exactly one `ownedBy` relation with the complete target `group:default/<name>`. The name must contain 1 to 63 characters and match `[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*` in full. Return `OWNER_UNAVAILABLE` otherwise.
6. **Result.** Take `service` from the validated input and `ownerTeam` from the validated group name. Discard all other source data. Never copy upstream messages into results, errors or logs.

| Refusal | When | API request |
|---|---|---|
| `RATE_LIMITED` | The process has admitted 60 calls in the last 60 seconds | None |
| `NOT_ALLOWED` | The service is not in the `allow` list | None |
| `OWNER_UNAVAILABLE` | There is no entity, the entity does not match, there is not exactly one owner, or it is not a group in `default` with a valid name | One |
| `SOURCE_UNAVAILABLE` | A connection error, a redirect, the waiting time or the response size exceeded, a response that cannot be processed, or an HTTP error other than 404. The details are not passed to the agent | One attempt |

Response 404 means `OWNER_UNAVAILABLE`. There are no repeated requests.

A refusal before the request and a result that cannot be shown after the request are different cases. They have different codes and different expectations of the number of requests.

This is the subset of group names that Vox accepts. It is the same set of names as the default naming rule of Backstage, as the [description of the operation](backstage-owner/api/operation.md) records. A catalog configured with a wider rule can hold group names outside this set, and the server refuses them.

**Who gets the access.** Everyone who starts the server with the same configuration gets the same rights. The server does not provide different rights for different users. If they are required, the skill says so in the interview, and the answer is sought at a gateway in front of the server.

### 5.1 Context size

Tool definitions and results can take up space in the model's context. The host decides which of them the model sees. Changing the transport alone does not reduce their content.

The server exposes one tool with one argument. Its definition comes from the reviewed contract and the template. The server reads no API documentation at runtime. It supplies no prompts, resources or server instructions.

The tool declares `readOnlyHint: true`. This is a hint to the client. The server enforces access independently.

The output schema permits exactly two forms, a success with `service` and `ownerTeam`, or a refusal with `code`. A refusal sets `isError` to `true`. Each success or refusal carries structured data and one text block containing the same compact JSON. Invalid arguments are rejected by the SDK before the tool runs and do not produce either form of tool output. The rejection carries one fixed sentence, so its size does not depend on the arguments.

The tool list uses `ttlMs: 0` and `cacheScope: "private"`.

The tool definition is limited to 2,048 bytes and each tool result to 512 bytes. Both limits apply to compact UTF-8 JSON, excluding the JSON-RPC envelope. The check measures them on the messages that the server writes. With SDK 2.6.0 on revision 2026-07-28, every result carries the member `resultType` and the server name and version, and they count towards its size. On revision 2025-11-25 the same result comes without them and is smaller. That is why the contract limits the length of the server name. The largest result that the contract permits is a success with a server name of 32 characters and a service name and a group name of 63 characters each. With SDK 2.6.0 and package version `0.1.0` it takes 511 bytes on revision 2026-07-28 and 378 bytes on revision 2025-11-25. The check produces and measures this result on every run. With this SDK, a package version one character longer brings the result to 512 bytes on revision 2026-07-28, and one two characters longer takes it over the limit. A change of the SDK that takes the result over the limit also fails the check. These measurements do not predict the number of tokens a host puts into context.

The server speaks MCP revision 2026-07-28 over stdio, and it gives a client of revision 2025-11-25 the same tool, results and refusals. gRPC is not a standard MCP transport, and it reduces bytes on the wire, not what the model reads. The sources are in the [review](COMPETITORS.md).

### 5.2 Protections and what checks them

Every protection is on by default and needs no setting. The risk numbers refer to the [OWASP MCP Top 10](https://github.com/OWASP/www-project-mcp-top-10/).

| Risk | What the server does | What checks it |
|---|---|---|
| The agent reaches more than was agreed (MCP02, MCP07) | A closed input schema and an allow list. Invalid input and services outside the allow list cause no API request | The examples `billing`, `ledger` in version 1 and invalid input, with the request log |
| The token leaks or goes to another address (MCP01) | The token comes only from `BACKSTAGE_TOKEN` and goes only to the reviewed HTTPS address. Redirects are refused | The fake token as a canary, the redirect example, the contract validator |
| Text from the API steers the model (MCP06) | Only two validated values leave the server. No message of the API is copied | The instruction-shaped group name, the canary markers |
| The tool definition changes unnoticed (MCP03) | The definition comes only from the reviewed contract and the template. The card shows the description | The complete definition is compared across fresh starts and both access versions |
| A runaway agent floods the API | At most 60 valid tool calls in any 60 seconds per process, at most one API request per call, no retries | The rate example |
| The API takes too long or returns too much data | A 5-second deadline and a limit of 256 KiB of decoded response data | Inspect the HTTP client. The first version has no dedicated example for either limit |
| A dependency is tampered with (MCP04) | Exact versions, a lock file, installation without scripts, a start from the local build | Visible in the project files. The check does not exercise it |
| Definitions and results crowd the context | Byte limits for the definition and for each result | The size measurement in the check |

## 6. Layout of the server project

```text
payments-catalog/
  access.json        the access decisions
  ACCESS.md          the access card, built from access.json and the description of the operation
  api/               saved copy of the needed part of the API documentation
  src/               the server: input, access, one HTTP request, owner rule
  tests/             independent examples, mock API responses, the check through MCP
  package.json, package-lock.json, tsconfig.json
  README.md          how to build, start and check
```

The production entry point takes the API address only from `access.json`. The entry point that directs the server to the mock API is in `tests/` and is not part of a production start.

Both entry points start the same server code, including the HTTP client, the access check, the rate limit and the field selection. In a test start the address is replaced with the address of the local mock API with the same base path, a deliberately fictitious value is used instead of the production token, and the clock of the rate limit is supplied by the check. The check needs no real credentials.

Only the test entry point permits HTTP, and only to a loopback address.

Install the locked dependencies with `npm ci --ignore-scripts`. Start the local build. The README records the tested Node version and recommends a dedicated read-only catalog token.

## 7. The check

The check is started with one command from the server project.

1. It starts a local mock API with responses prepared in advance. The mock records every request it receives.
2. It starts the server and calls it with a real MCP client over protocol revision [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog), and again over revision 2025-11-25. Every example runs on both. A start on another revision than the chosen one does not count.
3. It compares the complete tool definition with the reviewed expectation and checks the cache hints. It reports the size of the definition and of the largest tool result of the examples, and fails if either exceeds its limit.
4. It goes through the independent examples of section 3. For each one it compares the result and the request log of the mock API.
5. It makes sure that no canary marker appears in any message of the server on stdout and stderr, including the text and structured MCP results and the error messages. The fake token is also a canary. The mock checks the authorization header. The check searches both output streams for the token and all hidden-field markers.
6. It makes sure that `ACCESS.md` agrees with `access.json` and with the description of the supported operation.
7. It measures the largest result that the contract permits, which no example reaches. It runs the server once more on each revision with the longest permitted server name, service name and group name, requires of that run what it requires of an example, and fails if the result exceeds the limit.

**Independence of the expectations.** The expected results are in `tests/` and are not derived from the rules of the contract. Otherwise the check would confirm its own assumptions. The expectations of both access versions are prepared in advance, and the skill does not change them. The ban on `billing` stays a separate example after `ledger` is added.

**The definition stays the same.** The check compares the name, description, input schema, output schema and annotations across fresh starts and both access versions. The allow list never enters the definition.

**Implemented so far.** All seven steps and the two planted violations of the paragraph below. One run of the check covers one access version: the one whose prepared expectations name the same services as the `allow` list of `access.json`. In both versions the definition is compared with the same reviewed expectation, so it is the same in both. The same holds for the two protocol revisions: one expectation for the definition, the results and the requests, and only the cache hints are expected for 2026-07-28 alone. This was tried with the MCP client of the pinned SDK. Step 7 measures one case, the three longest names together: every character that these names may hold takes one byte in JSON. It measures the result that the server has today. A member added to a result later is measured only once the server writes it.

**Sensitivity of the check.** Two violations are planted in the server, one at a time: an API request on a `NOT_ALLOWED` refusal, and the value of a hidden field with a canary marker in `ownerTeam`. The check must fail on each and name the reason. Before the violations are planted and after they are removed, the ordinary check passes.

## 8. The access card and a change of rights

The card `ACCESS.md` is built from `access.json` and the description of the supported operation. The check detects a disagreement with either source. The card fits on one screen.

The values of the contract are written on the card as they are, the services in the order of the contract. The rows `Request`, `Limits`, `Returns` and `Data` come from one marked block of the [description of the operation](backstage-owner/api/operation.md). The request and the numbers of that block must be the ones of the server code, or no card is built. The same sources give the same bytes, so the check compares the card with a fresh build.

```text
Server       payments-catalog
Access       Everyone who starts this configuration
Source       https://catalog.example.org/api/catalog
Credential   BACKSTAGE_TOKEN

Tool         get_service_owner
Description  Find the team that owns a service by its exact name. If the team is
             unavailable, say so and do not guess.
Purpose      Routing incidents of payment services
Services     checkout — The on-call engineers handle checkout incidents
Request      GET /entities/by-name/component/default/{service}
Limits       60 calls in 60 s per process · 5 s · 256 KiB · no redirects
Returns      service, ownerTeam · one matching group in default
Data         Group identifier only · may contain personal data
No request   Invalid input · NOT_ALLOWED · RATE_LIMITED
After GET    OWNER_UNAVAILABLE · SOURCE_UNAVAILABLE
Size limits  Tool definition 2,048 bytes · result 512 bytes
```

How a change of rights goes.

1. In a new conversation a developer says that the on-call engineers have taken responsibility for `ledger` and asks to add this service. The history of the first conversation is not needed.
2. The skill shows the proposed widening before the working version is changed.
3. The skill prepares a candidate, adds `ledger` with its reason to `allow` and updates the card. Then it runs the check on the mock API with the expectations of the second version, prepared in advance. The expectations of both versions and the code of the check stay unchanged.
4. The owner approves the change by an ordinary review of the commit, together with the code and the tests.

```diff
  Purpose      Routing incidents of payment services
  Services     checkout — The on-call engineers handle checkout incidents
+              ledger — The on-call engineers have taken responsibility for ledger
  Request      GET /entities/by-name/component/default/{service}
  Limits       60 calls in 60 s per process · 5 s · 256 KiB · no redirects
```

There is no separate approval system. If the code of the field selection or of the HTTP client changes, the diff of the card alone is not enough: those changes are part of the review too.

## 9. Rules of the skill

- Read the documents first. Ask only what they do not answer.
- Ask one question at a time. Questions about access and data come first. With each one offer an answer and name its consequences.
- Silence gives no permission. If the limits of access, the data to be returned or the address of the source cannot be determined without an answer, leave the question open and do not build the project. Optional questions do not hold up the build.
- If the task needs something the server does not provide, say so directly. An example is checking that a user belongs to a group.
- If the owner requires a guarantee that the group names themselves contain no personal data, explain the limitation and do not build a project with such a promise.
- Do not create or change the independent expectations. If they disagree with the owner's request, show the disagreement and stop.
- On a change, show the difference of the card before the working version is edited.
- Recommend a dedicated read-only token for the catalog. Say that Vox cannot verify what the token is allowed to do.
- Name the limits the template sets: the rate, the request limits and the size limits. They are not questions for the owner.

## 10. What is not in the first version

| Postponed until there is a concrete need | Not done in Vox itself |
|---|---|
| A shared HTTP server. OAuth and scopes will be considered when it is designed | A dynamic mode and "search plus execute" |
| Inspector CLI, the official conformance tests | Running code written by the agent |
| Support for a second API. It was tried once, and the [record](SECOND-API.md) says what is shared and whether a model may be trusted with the field selection | An expression language in the contract |
| Write operations | Our own hosting and policy engine |
| A repeatable check of tool choice. A [trial in Claude Code and Codex](TOOL-CHOICE.md) records when each model called the tool and when it left it unused | A classifier of hidden data |
| Python, MCPB packages, integration with external policies | A required number of evaluation questions |
| Process permissions, audit logs, distribution hardening and alternative transports | A tool search engine, a code execution mode or a token estimator |

The choice of features from other products is explained in the [competitor review](COMPETITORS.md). The reasons for cutting design 0.3 down and the decisions of 0.5 are in [ADR-002](ADR-002.md).

## 11. When the first version is done

The first version is done when three conditions hold.

1. The skill prepares a project from scratch from the request and the documentation of section 3. The project builds by itself and passes the check.
2. The same skill, in a new conversation without the history of the first, adds `ledger`. The difference is visible in the card, and the earlier bans stay in force.
3. In neither run did the server have to be repaired by hand or the expectations weakened.

After that the work stops, and the owner decides whether going further is justified.

**Status.** The three conditions held in the demonstration of 25 December 2026. Its [record](DEMONSTRATION.md) also says what it does not show: the owner was played by the author of the skill, and each conversation ran once.

**Limits of the proof**

- The check shows the behaviour on the agreed examples. It is not a complete proof of security.
- The check runs against a mock API. The server was also run once against a real Backstage, version 1.58.0, installed locally with synthetic entities. The [record](BACKSTAGE.md) confirms the route, the authorization, the structure of an entity and the owner rule for that version, and nothing about another catalog.
- `ownerTeam` names the target of an ownership relation. It does not establish that the group exists: the catalog writes the relation whether or not it holds such a group.
- A group name can itself contain personal data. The server promises only which fields the values are taken from, what form they have and which examples were checked.
- The [trial with a second API](SECOND-API.md) identified what the two operations share. No common implementation has been extracted.
- The process runs with the user's operating-system rights. Vox does not isolate malicious code, verify token privileges or protect against a malicious host.
- A valid group identifier can be misleading. Its format does not establish its meaning or truth.
- The rate limit applies to one process and resets on restart.
- The size check measures the results of the agreed examples and the largest result the contract permits. The host decides what enters the model's context.

The tasks and their order are kept in [GitHub Issues](https://github.com/killabayte/vox-mechanica-mcp/issues).
