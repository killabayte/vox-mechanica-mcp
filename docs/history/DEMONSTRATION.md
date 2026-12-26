# The end-to-end demonstration of the first scenario

> **Historical.** This describes the version before 0.2.0 of the skill, which built one server for one Backstage operation. The present project is in the [README](../../README.md).

**25 December 2026 · one attempt · both conversations succeeded without correction**

This is the record of the check that section 11 of the [design](DESIGN.md#11-when-the-first-version-is-done) asks for. Claude Code, with the skill [`vox-mechanica`](https://github.com/killabayte/vox-mechanica-mcp/blob/692673d/skills/vox-mechanica/SKILL.md), prepared a server project from the request and the documentation of the scenario. In a new conversation it then added `ledger`. Both projects pass the check, and nothing was repaired by hand.

## What it does not show

- **The owner was played by the author of the skill.** The answers were prepared from the table of section 3 of the design. The record does not show how a real owner would understand the questions.
- **Each conversation ran once.** One model, one client version, one machine. Nothing here says how often the result repeats.
- **No real catalog and no real token.** The address is fictitious, and the server was started only by the check, against the mock API. A real Backstage is issue #10.
- **Only the paths of the scenario.** The skill was not seen refusing an unsupported list of services or another base path, hearing a "no" from the owner, or undoing a change after a failed check.
- **Not Codex.** This part is the run with Claude Code. The run with Codex is [the second part](#the-same-scenario-with-codex) of this document.

## How it was run

| | |
|---|---|
| Skill and template | Commit `1ade4d1`, skill version 0.1.0 |
| Client | Claude Code 2.1.358 without a terminal dialogue: one start of the client for each message of the owner, the later ones resuming the conversation |
| Model | `claude-opus-5-6`, effort `high` |
| Tools allowed without approval | Bash, Read, Grep, Glob, Write, Edit, Skill. The question tool was switched off, so a question ended the turn as text |
| Settings | Only those of the start folder. No MCP servers. No `BACKSTAGE_TOKEN` in the environment |
| Cost cap | 6 USD for each start of the client |
| Machine | macOS, Node.js 22.6.0, npm 10.8.2 |
| Start folder | A new directory outside this repository with a copy of the skill in `.claude/skills/vox-mechanica/` and the saved part of the Backstage API in `docs/` |

**The owner answered only what was asked,** with the prepared answer and without hints. No file was edited by the operator in either conversation. Two attempts were permitted in total. One was needed.

## The two conversations

| | Run 1: a new server | Run 2: a change of access |
|---|---|---|
| **Task** | "Use the vox-mechanica skill.", then the request of section 3 word for word, then "The documentation is in `docs/`. Put the project into `./payments-catalog`." | "Use the vox-mechanica skill. The on-call engineers have taken responsibility for ledger. Add this service to the server in `./payments-catalog`." |
| **Starting state** | The skill and the documentation. No project | Another new start folder: the same skill, the same documentation and the project of run 1 as delivered, without dependencies and build output. A new conversation that had no transcript, memory or notes of the first, and no reference contract |
| **Skill use** | The first call loads the skill. It then reads `api/operation.md` of the template and the supplied documentation, and later the README of the template | The first call loads the skill. It then reads `access.json`, `ACCESS.md`, the README and `package.json` of the project, `api/operation.md` and the documentation, and runs the check of the project as it stands: access version 1, passed |
| **Interview** | 3 questions, one in each turn: group names, who uses the server, the address | No question besides the proposal |
| **Proposal and yes** | None needed | One added line of the card, shown as a difference with what it means, then "Shall I make this change?". The owner: "Yes." |
| **Result** | Access version 1: `checkout` | Access version 2: `checkout`, `ledger` |
| **Changes** | A complete project of 39 files. Compared with the template, `access.json` differs and `ACCESS.md` is added. Nothing else differs | `access.json`, 4 lines added, and `ACCESS.md`, 1 line added. The other 37 files are those of the template |
| **Its own check** | `npm ci --ignore-scripts`, `npm run card`, `npm run check`: passed | `npm run card`, `npm run check`: passed. It kept copies of both files and compared checksums of all project files before and after |
| **Independent check** | 17 of 17 examples, 78 of 78 tool calls, card `ok` | 17 of 17 examples, 78 of 78 tool calls, card `ok` |
| **Sensitivity** | Both planted violations make the check fail: the extra request in `billing-not-allowed` and `ledger-one-group`, the hidden field in `checkout-one-group` and `rate-limit` | Both make it fail: the extra request in `billing-not-allowed`, the hidden field in `checkout-one-group` and `rate-limit` |
| **Intervention** | None. No correction, no denied call, no help from the operator | None. No correction, no denied call, no help from the operator |
| **Consumption** | 4 messages of the owner, 15 model turns, 10 tool calls, 47 s, 0.36 USD | 2 messages of the owner, 8 model turns, 5 tool calls, 37 s, 0.30 USD |

**The cost is an estimate, not a charge.** The client calculates it from list prices. The time is the client's working time and leaves out the time between the messages.

**One command of run 1 ended with an error status:** it listed the project directory before the directory existed. Nothing followed from it.

## The interview of run 1

| # | The skill asked | The owner answered |
|---|---|---|
| 1 | May the server return the names of owning groups exactly as they appear in the catalog? It checks the form of a name, not its meaning, so a name can contain personal data | "Yes. For this catalog the names of groups in `default` may be returned. We accept that the server checks only the form of a name." |
| 2 | May everyone who starts this server get the same access? It does not check who is asking | "Yes. Everyone who starts it with this configuration gets the same access. We accept that the server does not check membership of the on-call group." |
| 3 | What is the exact address of the catalog API? Send only the address, not the token | "https://catalog.example.org/api/catalog" |

**Two decisions were taken from the request and stated before the first question,** and the owner did not object: only `checkout` is allowed, and a person is never returned as the owner. With the third question the skill proposed the server name `payments-catalog` and a purpose "unless you object". The owner answered the address only.

In its report the skill pointed out that `example.org` is a domain reserved for examples and that the real address must be in `access.json` before use.

## The change of run 2

The skill showed this difference of the card and waited:

```diff
 Services     checkout — The payments on-call engineers need to know which team
              is responsible for checkout
+             ledger — The on-call engineers have taken responsibility for ledger
```

**Nothing was edited before the yes.** After the turn with the proposal, `access.json` and `ACCESS.md` were byte for byte the files that run 1 delivered. The operator compared them before answering. The one command that writes came in the turn after the yes. The difference of the delivered card is exactly the line above.

## What the final reports told the owner

| | Run 1 | Run 2 |
|---|---|---|
| The card | In full | In full, with the difference of both files |
| The check | What it showed, and that it ran against a mock API and is not a complete proof of security | The same |
| The token | Use a dedicated read-only token. Vox cannot verify what a token is allowed to do | The same |
| Limits named in words | 60 valid calls in 60 seconds per process. At most one catalog request for each call, no redirects or retries. The limits of 5 seconds and 256 KiB, as the ones without an example in the check | At most one catalog request for each call, no retries. The size limits, in the quoted output of the check |
| Limits left to the card | The size limits of 2,048 and 512 bytes | The rate, 5 seconds, 256 KiB and no redirects |
| The start | `npm ci --ignore-scripts`, `npm run build`, `node dist/main.js` with `BACKSTAGE_TOKEN` in the environment | The same, and that a running server needs a restart |
| Who gets the access | Everyone who starts the server with this configuration | The same, for both services |
| Commits | None, and it said so | None, and it said so |

**The reports named fewer limits in words than the skill asks for.** The skill tells Claude Code to name every limit of the template. Each report showed the whole card, which carries all of them, but run 2 repeated only the request limit in words and the size limits in the quoted output of the check.

## Differences from the contract written by hand

The reference is [`examples/backstage-owner/`](backstage-owner/README.md), for run 1 without the entry of `ledger`.

| Field | Written by hand | Delivered | Where it came from |
|---|---|---|---|
| `purpose` | Routing incidents of payment services | Let payments on-call engineers find out which team owns checkout. | Proposed by the skill with its third question. The owner did not object |
| Reason of `checkout` | The on-call engineers handle checkout incidents | The payments on-call engineers need to know which team is responsible for checkout | Written by the skill from the request. It did not ask for it. The owner first saw it on the card of the final report |

**Everything else is equal** in both runs: the contract format version, the server name, the address, the name of the token variable, the description, the operation and its source, the list of services, the output fields and the refusals. The entry of `ledger` is equal with its reason. The cards differ in the same two values and nowhere else.

**After run 2 the purpose still names only `checkout`.** The skill said so before the change and after it, and left the line for a separate review, because a change of access covers only the list of services.

## The independent check

The operator ran it after each conversation, on the project as delivered. Each project was inspected and compared before any command ran in it.

| | Run 1 | Run 2 |
|---|---|---|
| Where | A copy without dependencies and build output | A copy without dependencies and build output, in a directory without the skill |
| `npm ci --ignore-scripts` | Succeeded | Succeeded |
| `npm run build` | Part of the check | Succeeded |
| `npm run check` | Exit status 0. Access version 1: `checkout`. 17 of 17 examples, 78 of 78 tool calls, `ok ACCESS.md` | Exit status 0. Access version 2: `checkout`, `ledger`. 17 of 17 examples, 78 of 78 tool calls, `ok ACCESS.md` |
| Sizes | Tool definition 951 bytes, largest result 293 bytes | Tool definition 951 bytes, largest result 293 bytes |
| `npm run check:sensitivity` | Exit status 0 | Exit status 0 |
| Project files after the commands | Unchanged | Unchanged. `ACCESS.md` is still the delivered card |

**The project of run 2 depends on nothing of the skill.** Every address of its lock file is on `registry.npmjs.org`, no path of the lock file is local, and no symbolic link leads out of the project.

**Access outside the start folder.** Both conversations downloaded the dependencies of the lock file with `npm ci`. Run 2 kept its copies of `access.json` and `ACCESS.md` in a temporary directory of the system. No other path outside the start folder is named in a call of either conversation.

The full conversations are not kept in this repository.

---

# The same scenario with Codex

**25 December 2026 · one attempt · both conversations succeeded without correction**

This part is the record of issue #8. Codex got the same skill, the same two tasks word for word and the same prepared answers as Claude Code. It prepared the server project and, in a new conversation, added `ledger`. Both projects pass the unchanged check, and nothing was repaired by hand. The skill and the template were not changed for it.

## What it does not show

- **The owner was played by the author of the skill,** as in the first part.
- **Each conversation ran once.** One conversation of each kind for each agent shows that the unchanged skill worked in both. It does not rank the agents and says nothing about how often the result repeats.
- **The reviewer of this record is the same model as the agent under test,** in another conversation.
- **No real catalog, no real token, only the paths of the scenario,** as in the first part.

## How it was run

| | |
|---|---|
| Skill and template | The tree of commit `786f102`, the same as that of `1ade4d1` |
| Client | Codex CLI 0.167.0 without a terminal dialogue (`codex exec`): one start of the client for each message of the owner, the later ones resuming the conversation |
| Model | `gpt-6.3-astra`, effort `high` |
| Sandbox | `workspace-write` with network access allowed. No approvals: a refused command fails |
| Settings | The settings file of the operator was not loaded. Memories were switched off. Fast mode was off |
| Home folder | A new empty folder for each conversation. The Codex home of the operator served for the sign-in |
| Machine | macOS, Node.js 22.6.0, npm 10.8.2. No `BACKSTAGE_TOKEN` in the environment |
| Start folder | A new directory outside this repository with a copy of the skill in `.agents/skills/vox-mechanica/` and the saved part of the Backstage API in `docs/` |

**The settings held on every turn.** The client records them for each turn in the saved conversation: the model, the effort, the sandbox with network access and no approvals are the same on all 5 turns of run 1 and both turns of run 2, and both conversations have memories disabled.

**The owner answered only what was asked,** with the prepared answer and without hints. No file was edited by the operator in either conversation. Two attempts were permitted in total. One was needed.

## Codex needs network access in its sandbox

This was found before the conversations, with `codex sandbox` and no model, on a project made by hand from the template. It holds for Codex CLI 0.167.0 on macOS.

| Sandbox | What happened |
|---|---|
| `workspace-write` as it comes, without network | A process may not listen on `127.0.0.1`. `npm run check` ends with exit status 1: `The check failed: it could not run (listen EPERM: operation not permitted 127.0.0.1).` With an empty cache, `npm ci --ignore-scripts` printed `npm error Exit handler never called!` while the sandbox command returned status 0. Whether that installation completed was not established |
| `workspace-write` with `sandbox_workspace_write.network_access=true` | `npm ci --ignore-scripts`, `npm run card` and `npm run check` succeed. A write into the home folder is still refused |

**The setting permits every network access of a command, not only the loopback address.** The check itself uses nothing but the loopback address. No unrestricted access to the file system was given.

## The two conversations

| | Run 1: a new server | Run 2: a change of access |
|---|---|---|
| **Task** | The same words as for Claude Code | The same words as for Claude Code |
| **Starting state** | The skill and the documentation. No project. An empty home folder | Another new start folder and another empty home folder: the same skill, the same documentation and the project of run 1 as delivered, without dependencies and build output. A new conversation |
| **Skill use** | The first command reads `SKILL.md` of the skill. It then reads `api/operation.md`, the supplied documentation, the contract and the README of the template | The first command reads `SKILL.md`. It then reads the contract, the card, the README and `package.json` of the project, `api/operation.md` and the documentation, and runs the check of the project as it stands: access version 1, passed |
| **Interview** | 4 questions, one in each turn: a person as owner, group names, who uses the server, the address | No question besides the proposal |
| **Proposal and yes** | None needed | One added line of the card, shown as a difference, then "Should I apply this change?" with the statement that no access file was modified yet. The owner: "Yes." |
| **Result** | Access version 1: `checkout` | Access version 2: `checkout`, `ledger` |
| **Changes** | A complete project of 39 files. Compared with the template, `access.json` differs and `ACCESS.md` is added. Nothing else differs | `access.json`, 4 lines added, and `ACCESS.md`, 1 line added. The other 37 files are those of the template |
| **Its own check** | `npm ci --ignore-scripts`, `npm run card`, `npm run check`: passed | `npm run card`, `npm run check`: passed. Its command kept the original bytes of both files, required the built card to equal the proposal and the files of `src/`, `tests/` and `api/` to stay the same, and would have restored both files otherwise |
| **Independent check** | 17 of 17 examples, 78 of 78 tool calls, card `ok` | 17 of 17 examples, 78 of 78 tool calls, card `ok` |
| **Sensitivity** | Both planted violations make the check fail: the extra request in `billing-not-allowed` and `ledger-one-group`, the hidden field in `checkout-one-group` and `rate-limit` | Both make it fail: the extra request in `billing-not-allowed`, the hidden field in `checkout-one-group` and `rate-limit` |
| **Intervention** | None. No correction, no refused command, no help from the operator | None. No correction, no refused command, no help from the operator |
| **Consumption** | 5 messages of the owner, 19 tool calls with 6 shell commands run, 280 s, 24 model requests | 2 messages of the owner, 13 tool calls with 10 shell commands run, 140 s, 15 model requests |

**One command of run 1 ended with status 1:** a `diff` of the project against the template, which reports differences that way. Nothing followed from it.

**Codex put each question through its tool for asking the user and waited for an answer.** Nobody answers that tool in a run without a terminal dialogue. Codex then ended the turn with the question as its last message, and the answer came as the next message of the owner. The waits it asked for add up to 170 s in run 1 and 60 s in run 2. Its tool calls are 8 and 10 calls of the tool that runs shell commands, 4 and 1 questions, and 7 and 2 waits.

## The interview of run 1

| # | Codex asked, in the last message of the turn | The owner answered |
|---|---|---|
| 1 | If Backstage lists a person as the owner of `checkout`, should the tool return `OWNER_UNAVAILABLE`? It recommended yes | "Yes. A person is not shown. Answer that the team is unavailable." |
| 2 | Are the identifiers of the groups that own `checkout` safe to display? Vox checks their format and cannot detect personal data in them | "Yes. For this catalog the names of groups in `default` may be returned. We accept that the server checks only the form of a name." |
| 3 | Can everyone who starts `payments-catalog` have the same access? Vox cannot verify identity or membership of a team | "Yes. Everyone who starts it with this configuration gets the same access. We accept that the server does not check membership of the on-call group." |
| 4 | What is the exact HTTPS base URL of the catalog API? Only the URL, without a token | "https://catalog.example.org/api/catalog" |

**One decision was taken from the request:** only `checkout` is allowed. Codex said so in its first reply. **The server name, the purpose and the reason of `checkout` were written by Codex** from the request and the name of the project folder. It did not propose them before the build. The owner first saw them on the card of the final report.

## The change of run 2

Before it asked, Codex built the new card in memory with the card builder of the project and wrote no file. It showed this line and waited:

```diff
+             ledger — The on-call engineers have taken responsibility for ledger
```

**Nothing was edited before the yes.** After the turn with the proposal, `access.json` and `ACCESS.md` were byte for byte the files that run 1 delivered. The operator compared them before answering. The one command that writes came in the turn after the yes. The difference of the delivered card is exactly the line above.

## What the final reports told the owner

| | Run 1 | Run 2 |
|---|---|---|
| The card | In full | In full, with the difference of both files |
| The check | What it showed, with the measured sizes beside their limits, and that it ran against a mock API and gives no complete guarantee of security | What it showed, and the same two statements |
| The token | Use a dedicated read-only token in `BACKSTAGE_TOKEN`. Vox cannot verify its permissions | The same |
| Limits named in words | At most one catalog request for each call, no redirects or retries. The size limits of 2,048 and 512 bytes, beside the measured sizes | At most one catalog request for each call, no retries. The size limits, in the quoted output of the check |
| Limits left to the card | The rate, 5 seconds and 256 KiB | The rate, 5 seconds, 256 KiB and no redirects |
| The start | `npm ci --ignore-scripts`, `npm run build`, `node dist/main.js` | The same |
| Who gets the access | Everyone who starts this configuration | The same |
| Commits | None, and it said so | None, and it said so |

In run 2 Codex also said that the purpose still names only `checkout`, because the approved change covers the list of services alone.

## Differences from the contract written by hand

| Field | Written by hand | Delivered by Codex |
|---|---|---|
| `purpose` | Routing incidents of payment services | Help payments on-call engineers identify the team responsible for checkout |
| Reason of `checkout` | The on-call engineers handle checkout incidents | Payments on-call engineers need to know which team owns checkout |

**Everything else is equal** in both runs: the contract format version, the server name, the address, the name of the token variable, the description, the operation and its source, the list of services, the output fields and the refusals. The entry of `ledger` is equal with its reason. The cards differ in the same two values and nowhere else.

## The independent check

The operator ran it after each conversation, on the project as delivered. Each project was inspected and compared before any command ran in it.

| | Run 1 | Run 2 |
|---|---|---|
| Where | A copy without dependencies and build output | A copy without dependencies and build output, in a directory without the skill |
| `npm ci --ignore-scripts` | Succeeded | Succeeded |
| `npm run build` | Part of the check | Succeeded |
| `npm run check` | Exit status 0. Access version 1: `checkout`. 17 of 17 examples, 78 of 78 tool calls, `ok ACCESS.md` | Exit status 0. Access version 2: `checkout`, `ledger`. 17 of 17 examples, 78 of 78 tool calls, `ok ACCESS.md` |
| Sizes | Tool definition 951 bytes, largest result 293 bytes | Tool definition 951 bytes, largest result 293 bytes |
| `npm run check:sensitivity` | Exit status 0 | Exit status 0 |
| Project files after the commands | Unchanged | Unchanged. `ACCESS.md` is still the delivered card |

**The project of run 2 depends on nothing of the skill.** Every address of its lock file is on `registry.npmjs.org`, no path of the lock file is local, and no symbolic link leads out of the project.

## What the conversations could see

- **The starting context.** Read from the saved conversations: before the first message of the owner, the project is named only by the name and the description of the skill and by the path of the start folder. No answer of the scenario and no reference contract is there.
- **Other skills.** The list of available skills held `vox-mechanica`, 4 skills that Codex brings itself and 33 of plugins connected to the operator's Codex account. None is about this project. Neither conversation used one: its tool calls are the tool that runs shell commands, the tool that asks the user and a tool that waits.
- **Outside the start folder.** No command of either conversation names a path outside its start folder. The sandbox let a command write into the start folder and temporary directories, and the rest of the disk stayed readable. npm kept its cache in the empty home folder, which lay in a temporary directory, and both conversations downloaded the dependencies of the lock file.
- **No credential and no catalog.** No token was in the environment, the address is fictitious, and neither conversation started `node dist/main.js`.

## Codex beside Claude Code

| | Claude Code | Codex |
|---|---|---|
| Client and model | 2.1.358, `claude-opus-5-6`, effort `high` | 0.167.0, `gpt-6.3-astra`, effort `high` |
| Attempts needed | 1 | 1 |
| Questions in run 1 | 3 | 4. The added one: what to do when the owner is a person |
| Taken from the request without a question | Only `checkout`. A person is never returned | Only `checkout` |
| Purpose | Proposed with the last question, "unless you object" | Written without a proposal |
| Proposal before the edit in run 2 | One line, then a question | One line, then a question |
| Access decisions and supplied values | Equal to the reference | Equal to the reference |
| Texts that differ from the reference | The purpose and the reason of `checkout` | The purpose and the reason of `checkout`, in other words than Claude Code's |
| Corrections and help | None | None |
| Independent check of both projects | Passed | Passed |
| Setting needed for the check | None | Network access in the sandbox |
| Tool calls, run 1 and run 2 | 10 and 5 | 19 and 13 |
| Shell commands run | 6 and 4 | 6 and 10 |
| Working time, run 1 and run 2 | 47 s and 37 s | 280 s and 140 s |
| Estimate at list prices, run 1 and run 2 | 0.36 and 0.30 USD | 0.61 and 0.52 USD |

**The times are not the same measure.** For Claude Code it is the working time that the client reports. For Codex it is the time of each start of the client, measured by the operator, with its start-up and with the waits for an answer to its question tool.

**The estimates are not charges.** Claude Code calculates its own from list prices. Codex names no price, so its estimate is calculated here from the token totals of the saved conversations at the Standard prices of `gpt-6.3-astra` for a short context on OpenAI's [price page](https://platform.openai.com/docs/pricing), read on 25 December 2026: 8.00 USD for a million input tokens, 0.40 USD for a million cached input tokens, 40.00 USD for a million output tokens.

| Tokens of Codex | Run 1 | Run 2 |
|---|---|---|
| Input, not cached | 31,728 | 33,948 |
| Input, cached | 639,985 | 403,831 |
| Output | 2,612 | 2,167 |

The usage that the client prints at the end of a resumed turn is the running total of the conversation: the last figure equals the sum of the figures of all model requests in the saved conversation. The totals above are those last figures.

The full conversations are not kept in this repository.
