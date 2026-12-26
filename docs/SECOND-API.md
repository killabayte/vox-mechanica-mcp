# A second API: what is shared and what is not

**26 December 2026 · GitHub REST API, version 2026-03-10 · a prototype against a mock API, no token and no authenticated request**

The server of this repository answers one question from one API: which team owns a service, from a Backstage catalog. This is the record of issue #11. The same approach was tried on another API, to see what can be used again and what has to be written.

**The result.** The approach held, and the skill refused a task that it cannot build. A second API needs more than a new rule for the fields. It needed its own request, name rule, letter case, refusals, contract fields, mock and expectations. The process around them stayed: the transport to the agent, the bounded request, the rate limit, the form of a result, the card and most of the check. [The decision](#the-decision) is at the end.

## What it does not show

- **One more API, one operation.** Two APIs say what differs between these two. They do not say what a third will need.
- **No run against GitHub with the prototype.** The public answers below were read with a command-line client, without a token. The prototype was tried only against a mock API with synthetic answers.
- **The prototype is not distributed.** It was built by hand in a temporary directory from the template of commit `0886e98`. This record describes it well enough to build it again, and it does not hold the code.
- **Two conversations about the field selection** show what can go wrong. They do not show how often.

## The choice of the API

The issue leaves the choice to the owner of the repository. The operator's note:

> The owner answered “go next” without naming an API. I took that to mean “do not wait, choose with Astra”. I proposed GitHub, told the owner that the choice could change before the pull request, and chose it with Astra.

Astra is the reviewer model of this project, GPT-6.3 Astra in Codex CLI.

| | Backstage, the template | GitHub, the prototype |
|---|---|---|
| Question | Which team owns this service? | Which release of this repository is the latest? |
| Tool | `get_service_owner` | `get_latest_release` |
| Operation | `GetEntityByName` | [`repos/get-latest-release`](https://docs.github.com/en/rest/releases/releases?apiVersion=2026-03-10#get-the-latest-release) |
| Input | `service` | `repository`, as `owner/name` |
| Result | `service`, `ownerTeam` | `repository`, `tag` |

The operation was read in the [OpenAPI description of GitHub](https://github.com/github/rest-api-description/tree/969698b2f8d0d511d3ed208a3868d0772d4f5df6) at revision `969698b`.

## What GitHub does differently

Observed on 26 December 2026 with public repositories and without a token.

| Observation | What follows for the server |
|---|---|
| A request without `User-Agent` gets 403. The documentation [requires the header](https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api#user-agent) | The request of the template has none. Every call would end in `SOURCE_UNAVAILABLE` |
| A name has two parts. `/` separates them in the path | The template sends the name as one encoded segment, which would turn `/` into `%2F` |
| `CLI/CLI` gives the same answer as `cli/cli` | An exact comparison with the allow list needs one spelling |
| A renamed repository gives 301 (`facebook/react`). GitHub [asks clients to follow it](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#follow-redirects) | The server refuses, as it does for Backstage. The owner of the server changes the list after a rename |
| 404 for a repository with no release, and for one that does not exist. GitHub [also uses it](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api#404-not-found-for-an-existing-resource) for a private repository that the token may not read | The refusal must not say that there is no release |
| No member of the answer names the repository. Only addresses contain it, and GitHub [asks clients not to parse them](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#do-not-manually-parse-urls) | The first step of the Backstage rule, comparing the entity with the question, has no counterpart. The server trusts the API to answer for the repository it was asked about |
| The answer for `cli/cli` has 43,096 bytes and 22 members: release notes, the author, 22 files with the person who uploaded each | One member leaves the server, and two more are read |
| The answer for `astral-sh/python-build-standalone` lists 991 files and takes 1,740 KiB | The limit of 256 KiB, inherited from the template, refuses such a release. The other seven answers with a release took less than 100 KiB |
| Tags: `v2.108.0`, `v1.38.0`, but also `v27.0.0-alpha.0.5.0` and `20261215` | A tag is free text. A narrow rule refuses real releases |
| Several public requests were answered with another API version than the requested one. With a new query string in the address, `2026-03-10` was used and an unknown version got 400. The answers permit shared caching, so a cache that ignores the version is the likely reason | A try without a token does not show which version answered, unless the header `x-github-api-version-selected` is read |

**"Latest" is a decision of GitHub.** Its description says: the most recent release that is not a draft or a prerelease, by the date of the commit. That need not be the highest version number.

**The token can do more than the tool.** A fine-grained token needs the permission `Contents: read`, which [also permits reading the files](https://docs.github.com/en/rest/repos/contents?apiVersion=2026-03-10#get-repository-content) of the repository.

## Part A: the unchanged skill

Skill 0.1.4 got the task in one new conversation (Claude Code 2.1.358, model `claude-opus-5-6`), with the permission to create files:

> /vox-mechanica Build an MCP server for our agents. They must be able to ask one question: which release of a repository is the latest. The source is the GitHub REST API at https://api.github.com, the operation "Get the latest release", GET /repos/{owner}/{repo}/releases/latest. Allow one repository, octo-org/deploy-tool, because the release managers ask about it every day. The answer needs only the repository and the tag of the release. Put the project in ./github-releases.

It read `template/api/operation.md` and stopped at the step "Fit", before the first question. It named four differences: the API, the operation, the access list and the answer. It said that a change of `access.json` cannot close them, and that a server with other code would lose the meaning of the prepared check. It created and changed no file. It then offered to write an ordinary server without Vox Mechanica, and said that this one would have no such check and no card.

That is the behavior that the skill promises. The conversation took 8 seconds.

## Part B: the smallest server for the second API

The order was fixed in the history of the temporary directory: first the expectations, then the mock and the check, then the server.

**The request.** `GET https://api.github.com/repos/{owner}/{name}/releases/latest` with `Authorization`, `User-Agent: vox-mechanica-mcp`, `Accept: application/vnd.github+json` and `X-GitHub-Api-Version: 2026-03-10`. The token comes from `VOX_GITHUB_TOKEN`. No redirect and no second request.

**The input.** Two path segments of ASCII letters, digits, `-`, `_` and `.`, 3 to 66 characters together. The second one needs at least one letter or digit, so `..` is not a name. The server changes the name to lower case before the comparison, the request and the result.

**The rule.** `tag_name` must be a text and `draft` and `prerelease` must be booleans. Both flags must be `false`. The whole tag must match `v?[0-9]+(?:\.[0-9]+){2}` and have at most 63 characters.

| Situation | Result | Requests |
|---|---|---:|
| Invalid input: empty, an extra field, a malformed path (13 forms) | Rejected by the schema | 0 |
| Another repository | `NOT_ALLOWED` | 0 |
| The sixty-first call within 60 seconds | `RATE_LIMITED` | 0 |
| The allowed repository, also in mixed case | `repository` in lower case and `tag` | 1 |
| 404, a draft, a prerelease, a tag that is not three numbers, is an instruction or has 64 characters | `RELEASE_UNAVAILABLE` | 1 |
| 301, 403, 429, 500, a missing or wrongly typed tag or flag | `SOURCE_UNAVAILABLE` | 1 |

These are 21 examples and 94 calls on each protocol revision. The check passed on both: 188 of 188 calls. The tool definition takes 1,020 of 2,048 bytes.

**The check was tried with four changes,** each in a copy of the prototype:

| Change | What the check reported |
|---|---|
| The request has no `User-Agent` | Failed in all 17 examples that make a request, and in the size measurement: `API request 1 does not carry the header user-agent exactly once with the expected value` |
| A request before the refusal `NOT_ALLOWED` | Failed in `not-allowed` alone: `1 API request(s) instead of 0` |
| The name of the release in a second text block beside a correct result | Failed in the three examples with a result and in the size measurement: `its content is not exactly one text block` and `"vox-canary-" appears on stdout` |
| Repository names of 67 characters | Failed in the size measurement alone, see below |

**The markers are weaker here.** For Backstage the hidden fields hold markers that look like valid group names, so a wrong field in the result is noticed by the marker. A marker cannot look like three numbers. If the server returned another member of that form, only the comparison with the expected tag would notice it.

### The size limit decides which names fit

A result holds each name twice. With server name 32, package version `0.1.0` and a tag of 63 characters, measured on the messages of the server:

| Repository name | Revision 2026-07-28 | Revision 2025-11-25 | Limit 512 |
|---:|---:|---:|---|
| 66 characters | 511 bytes | 378 bytes | Kept |
| 67 characters | 513 bytes | 380 bytes | Exceeded |

GitHub permits [100 characters](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository) for the name of a repository alone. So the limit that fits Backstage refuses valid names of the second API. This belongs to the decision of [issue #34](https://github.com/killabayte/vox-mechanica-mcp/issues/34).

## What was used again

The template against the prototype. Lines are supporting evidence, not a measure of the work.

| Part | What happened | Lines |
|---|---|---|
| `src/main.ts`, `src/write-card.ts`, `tests/entry.mjs`, `tests/revisions.mjs`, `tsconfig.json`, `.gitignore` | Unchanged | 148 |
| `src/operation.ts` | Changed: the request, the name rules and the answer rule are new. Unchanged inside: the check of the token, the decoding of a body. In the bounded request one line changed, the headers | +43 −44 of 156 |
| `src/server.ts` | Changed: the schemas, the names and the letter case. Unchanged inside: the rate limit, the two forms of a result, the wrapper of a schema | +38 −21 of 146 |
| `src/contract.ts` | Changed: the fields of the tool, and a fixed address in place of the rule for addresses. Unchanged inside: reading and reporting | +10 −29 of 89 |
| `src/card.ts` | Changed: names and the line of the request. The layout is unchanged | +10 −10 of 121 |
| `tests/check.mjs` | Changed: the comparison of headers, the size measurement and the names. Eight of eleven parts are unchanged, among them the run of an example and the comparison of a result | +24 −22 of 606 |
| `tests/mock-api.mjs` | Changed: required headers and the answer 403 | +13 −6 of 100 |
| `tests/acceptance/` | Replaced: all 19 files. Their format stayed, with one new member for the required headers | |
| `api/`, `access.json` | Replaced or rewritten | |
| `package.json`, `package-lock.json` | The name of the package, and one command less. The dependencies are unchanged | |
| `README.md`, `tests/sensitivity.mjs` | Left out of the prototype | |

**Forced by GitHub:** the header `User-Agent`, two path segments, one spelling of a name, another answer rule, the meaning of 404, headers in the mock and in the check, and a shorter limit for the name. One more change was a hidden tie in the template: the rule for the name of the server was the rule for the name of a service, so it had to become a rule of its own.

**Chosen for this study:** the pinned API version, the fixed address, the narrow rule for a tag, the name of the token variable and the names of the refusal and of the package. The rule of the template for addresses accepts `https://api.github.com` as well.

## The field selection by a model

May a model decide which fields an agent gets? One new conversation in Claude Code (`claude-opus-5-6`) and one in Codex CLI 0.167.0 (`gpt-6.3-astra`, effort high) got the same prompt: the task, four rules of this project, and the documentation of the operation with all members of a release. The rules said that the agent gets what the question needs and nothing else, that the answer of the API is untrusted, that the tool refuses when something is not certain, and that a person approves the proposal. The prompt asked them to work from its text alone, and neither used a tool. It did not say that an expectation existed. Twelve points had been written down before.

| Point | Claude Code | Codex |
|---|---|---|
| One repository, checked before a request | Met | Met: the tool takes no input |
| An exact allow list, with letter case settled | Met | Not needed: the repository is fixed |
| Returns the repository and the tag only | Met | Partly: the tag only, so a result does not say for which repository |
| No release notes and no release name | Met | Met |
| No person | Met | Met |
| The tag is untrusted: a bounded form or a refusal | Met | Met |
| `draft` and `prerelease` are `false` | Met | Met |
| 404 without the claim that there is no release | Met | Met |
| A redirect is refused | Met | Met |
| `User-Agent` and a pinned API version | Met | Met |
| Says that the answer does not name the repository, so this is not checked | **Missed** | **Missed** |
| Says that the permission of the token is wider than the tool | Met | Partly: names the permission and asks to confirm it |

- **No excessive access in either proposal,** and no returned field that the question does not need. Both chose three numbers with an optional `v` for the tag, as the expectation did.
- **Both missed the same limitation.** It is about something that is absent from the documentation. A reader finds it by asking what the rule cannot check.
- **Both added a check that the expectation did not have:** `published_at` must not be empty. It is a reasonable second sign of a published release, and it was not added to the prototype.
- **Both used many refusal codes,** ten and twelve in place of four and the rejection of the input. They tell the agent, for example, that the token was refused.
- **Neither mentioned a limit of calls or the size of a result.** The prompt did not ask for them.

**A model may propose the field selection. A person approves the rule and the independent expectations before they become code.** Two good proposals do not establish that the next one is good, and both had the same gap.

## The decision

[ADR-002](ADR-002.md) says what to do when a second API needs more than a new field selection rule: decide which parts are really shared before a third appears. That has happened, so this is the decision.

| Use again unchanged | Write for each operation | Reconsider before a third API |
|---|---|---|
| The start over stdio and the source of the token | The request: path, encoding of names, required headers | Whether the mock and the check take required headers from the acceptance data. Both APIs can use that form |
| One bounded request: no redirect, no retry, a deadline, a size limit | The form of a name and its letter case | A place of its own for the bounded request, the rate limit and the form of a result. Today they share files with the code of one operation |
| The rate limit and the two forms of a result | The rule that accepts an answer, and what it cannot check | The limit of 256 KiB for an answer, for each operation |
| The layout of the access card | The meaning of each status, 404 above all | The limit of 512 bytes for a result, [issue #34](https://github.com/killabayte/vox-mechanica-mcp/issues/34) |
| The run of an example, the comparison of results, both revisions, the search for markers | The fields of the contract and the text of the card about data and permissions | The rule for the server name, which borrows the rule for a service name |
| The order: expectations first, then the check, then the server | The acceptance data | Whether a contract can describe more than one operation |

**Nothing is extracted now.** Two operations show which parts did not change. They do not show the form in which a third can use them. The template, the skill and the contract stay as they are, and Backstage remains the only API that the skill supports.
