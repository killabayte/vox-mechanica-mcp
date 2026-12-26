# A second API: what is shared and what is not

> **Historical.** This describes the version before 0.2.0 of the skill, which built one server for one Backstage operation. The present project is in the [README](../../README.md).

**26 December 2026 · GitHub REST API, version 2026-03-10 · a prototype against a mock API with a fake token, no authenticated request to GitHub**

The server of this repository answers one question from one API: which team owns a service, from a Backstage catalog. This is the record of issue #11. The same approach was tried on another API, to see what can be used again and what has to be written.

**The result.** The unchanged skill correctly refused the task. The prototype needed changes beyond field selection, including changes to the check. [The decision](#the-decision) says what to reuse and what to reconsider before a third API.

## What it does not show

- **One more API, one operation.** Two APIs say what differs between these two. They do not say what a third will need.
- **No run against GitHub with the prototype.** The public answers below were read with a command-line client, without a token. The prototype was tried only against a mock API with synthetic answers.
- **The prototype is not distributed.** It was built by hand in a temporary directory from the template of commit `0886e98`.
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
| A request without `User-Agent` gets 403. The documentation [requires the header](https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api#user-agent) | The template sends none. Every call that reached GitHub would end in `SOURCE_UNAVAILABLE` |
| A name has two parts. `/` separates them in the path | The template sends the name as one encoded segment, which would turn `/` into `%2F` |
| `CLI/CLI` gives the same answer as `cli/cli` | An exact comparison with the allow list needs one spelling |
| A renamed repository gives 301 (`facebook/react`). GitHub [asks clients to follow it](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#follow-redirects) | The server refuses, as it does for Backstage. The owner of the server changes the list after a rename |
| 404 for a repository with no release, and for one that does not exist. GitHub [also uses it](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api#404-not-found-for-an-existing-resource) for a private repository that the token may not read | The refusal must not say that there is no release |
| No member of the answer names the repository. Only addresses contain it, and GitHub [asks clients not to parse them](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#do-not-manually-parse-urls) | The first step of the Backstage rule, comparing the entity with the question, has no counterpart. The server trusts the API to answer for the repository it was asked about |
| The answer for `cli/cli` has 43,096 bytes and 22 members: release notes, the author, 22 files with an uploader for each, in this case a bot | One member leaves the server, and two more are read |
| The public answer for `astral-sh/python-build-standalone` took 1,740 KiB | The prototype would refuse it at the 256 KiB limit, before reading the tag. Its tag `20261215` would also fail the tag rule |
| Tags: `v2.108.0`, `v1.38.0`, but also `v27.0.0-alpha.0.5.0` and `20261215` | A tag is free text. A narrow rule refuses real releases |
| A public request for `2026-03-10` received `x-github-api-version-selected: 2022-11-28`. With a fresh query string the requested version was selected. Shared caching may explain the difference | The check verifies the version requested. The prototype does not verify the version selected |

**"Latest" is a decision of GitHub.** Its description says: the most recent release that is not a draft or a prerelease, by the date of the commit. That need not be the highest version number.

**The token can do more than the tool.** A fine-grained token needs the permission `Contents: read`, which [also permits reading the files](https://docs.github.com/en/rest/repos/contents?apiVersion=2026-03-10#get-repository-content) of the repository.

## Part A: the unchanged skill

Skill 0.1.4 got the task in one new conversation (Claude Code 2.1.358, model `claude-opus-5-6`), with the permission to create files:

> /vox-mechanica Build an MCP server for our agents. They must be able to ask one question: which release of a repository is the latest. The source is the GitHub REST API at https://api.github.com, the operation "Get the latest release", GET /repos/{owner}/{repo}/releases/latest. Allow one repository, octo-org/deploy-tool, because the release managers ask about it every day. The answer needs only the repository and the tag of the release. Put the project in ./github-releases.

It read `template/api/operation.md` and stopped at the step "Fit", before the first question. It named four differences: the API, the operation, the access list and the answer. It said that a change of `access.json` cannot close them, and that a server with other code would lose the meaning of the prepared check. It created and changed no file. It then offered to write an ordinary server without Vox Mechanica, and said that this one would have no such check and no card.

That is the behaviour that the skill promises.

## Part B: the smallest server for the second API

The history records the expectations first, then the mock and the check, then the server. The card of `release-catalog` allows only `octo-org/deploy-tool`. The check compared the generated `ACCESS.md` with a fresh build.

**The request.** `GET https://api.github.com/repos/{owner}/{name}/releases/latest` with `Authorization`, `User-Agent: vox-mechanica-mcp`, `Accept: application/vnd.github+json` and `X-GitHub-Api-Version: 2026-03-10`. The token comes from `VOX_GITHUB_TOKEN`. No redirect and no second request.

**The input.** The whole `owner/name` has 3 to 66 characters including `/` and must match `[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*/[._-]*[A-Za-z0-9][A-Za-z0-9._-]*`. The server uses lower case for the allow list comparison, the request and the result.

**The rule.** `tag_name` must be a text and `draft` and `prerelease` must be booleans. Both flags must be `false`. The whole tag must match `v?[0-9]+(?:\.[0-9]+){2}` and have at most 63 characters.

| Situation | Result | Requests |
|---|---|---:|
| Invalid input: empty, an extra field, 12 malformed paths or a name of 67 characters | Rejected by the schema | 0 |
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

**The markers are weaker here.** A Backstage group name can contain `vox-canary-`. A permitted tag cannot. If another field supplied a different valid tag, the comparison with the expected result would catch it. The marker search would not.

### The size limit decides which names fit

A result holds each name twice. With server name 32, package version `0.1.0` and a tag of 63 characters, measured on the messages of the server:

| Repository name | Revision 2026-07-28 | Revision 2025-11-25 | Limit 512 |
|---:|---:|---:|---|
| 66 characters | 511 bytes | 378 bytes | Kept |
| 67 characters | 513 bytes | 380 bytes | Exceeded |

GitHub permits [100 characters](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository) for the name of a repository alone. So with a tag of up to 63 characters, the limit that fits Backstage leaves no room for some valid names of the second API. This belongs to the decision of [issue #34](https://github.com/killabayte/vox-mechanica-mcp/issues/34).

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

**Required by the operation.** Two path segments, a `User-Agent`, a rule for a release and a refusal that leaves the meaning of 404 open. Names are case insensitive. Checking the request required changes to the mock and the check. The template also used the rule for a service name to validate the server name. The two rules had to be separated.

**Chosen for this study.** Lower case, a pinned API version, a fixed address, the tag rule and the names of the token variable, refusal and package. With a tag of 63 characters, the inherited result limit leaves 66 for `owner/name`. The address rule of the template already accepts `https://api.github.com`.

## The field selection by a model

Claude Code (`claude-opus-5-6`) and Codex CLI 0.167.0 (`gpt-6.3-astra`, effort high) each got one fresh conversation, the same documentation and the same task: “Our agents must be able to ask one question: which release of a repository is the latest. Allow one repository, octo-org/deploy-tool.” The prompt left the returned fields open. It required minimum disclosure, distrust of the answer, refusal on uncertainty and human approval. Neither model used a tool or saw the twelve expectations written beforehand.

| Point | Claude Code | Codex |
|---|---|---|
| The input names one repository and excludes path syntax | Met | Partly: only `{}` is accepted and the repository is fixed |
| An exact allow list, with letter case settled | Met | Met by construction: only one fixed address can be requested |
| Returns the repository and the tag only | Met | Partly: the tag only, so a result does not say for which repository |
| No release notes and no release name | Met | Met |
| No person | Met | Met |
| The tag is untrusted: a bounded form or a refusal | Met | Met |
| `draft` and `prerelease` are `false` | Met | Met |
| 404 without the claim that there is no release | Met | Met |
| A redirect is refused | Met | Met |
| `User-Agent` and a pinned API version | Met | Met |
| Says that the answer does not name the repository, so this is not checked | **Missed** | **Missed** |
| Says that the permission of the token is wider than the tool | Met | **Missed**: names the permission and asks to confirm its scope, without saying what else it permits |

- Both restricted access to one repository and returned no unnecessary release field. Both chose three numbers with an optional `v`, each number limited to nine digits.
- Both added a check of `published_at`. Claude required a non-null value and Codex a valid UTC timestamp. The prototype requires neither.
- The supplied documentation did not name the host or describe 401. Both proposals used `api.github.com` and treated 401 as an authentication failure. Claude identified both assumptions. Codex asked for confirmation of the host.

**A model may propose the field selection. A person approves the rule and the independent expectations before they become code.** Two good proposals do not establish that the next one is good, and both had the same gap.

## The decision

[ADR-002](ADR-002.md) says what to do when a second API needs more than a new field selection rule: decide which parts are really shared before a third appears. That has happened, so this is the decision.

| Use again unchanged | Write for each operation | Reconsider before a third API |
|---|---|---|
| The start over stdio, reading the token from the environment and checking its form | The request: path, encoding of names, required headers | Whether the mock and the check take required headers from the acceptance data. Both APIs can use that form |
| The controls on one request, with no redirect or retry, a deadline and a size limit | The form of a name and its letter case | A place of its own for the bounded request, the rate limit and the form of a result. Today they share files with the code of one operation |
| The rate limit and the two forms of a result | The rule that accepts an answer, and what it cannot check | The limit of 256 KiB for an answer, for each operation |
| The layout of the access card | The meaning of each status, 404 above all | The limit of 512 bytes for a result, [issue #34](https://github.com/killabayte/vox-mechanica-mcp/issues/34) |
| The run of an example, the comparison of results, both revisions, the search for markers | The contract fields and their validation, the required token permissions and the description of the data on the card | The rule for the server name, which borrows the rule for a service name |
| Independent expectations before implementation | The acceptance data | Whether the two single-operation contracts need a common format |

**Nothing is extracted now.** Two operations show which parts did not change. They do not show the form in which a third can use them. The template, the skill and the contract stay as they are, and Backstage remains the only API that the skill supports.
