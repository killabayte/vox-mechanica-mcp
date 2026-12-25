# The end-to-end demonstration of the first scenario

**25 December 2026 · one attempt · both conversations succeeded without correction**

This is the record of the check that section 11 of the [design](DESIGN.md#11-when-the-first-version-is-done) asks for. Claude Code, with the skill [`vox-mechanica`](../skills/vox-mechanica/SKILL.md), prepared a server project from the request and the documentation of the scenario. In a new conversation it then added `ledger`. Both projects pass the check, and nothing was repaired by hand.

## What it does not show

- **The owner was played by the author of the skill.** The answers were prepared from the table of section 3 of the design. The record does not show how a real owner would understand the questions.
- **Each conversation ran once.** One model, one client version, one machine. Nothing here says how often the result repeats.
- **No real catalog and no real token.** The address is fictitious, and the server was started only by the check, against the mock API. A real Backstage is issue #10.
- **Only the paths of the scenario.** The skill was not seen refusing an unsupported list of services or another base path, hearing a "no" from the owner, or undoing a change after a failed check.
- **Not Codex.** That is issue #8.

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
| Limits named in words | 60 valid calls in 60 seconds per process. At most one catalog request for each call, no redirects or retries. The limits of 5 seconds and 256 KiB, as the ones without an example in the check | At most one catalog request for each call, no retries |
| Limits left to the card | The size limits of 2,048 and 512 bytes | The rate, 5 seconds, 256 KiB, no redirects and the size limits |
| The start | `npm ci --ignore-scripts`, `npm run build`, `node dist/main.js` with `BACKSTAGE_TOKEN` in the environment | The same, and that a running server needs a restart |
| Who gets the access | Everyone who starts the server with this configuration | The same, for both services |
| Commits | None, and it said so | None, and it said so |

**The reports named fewer limits in words than the skill asks for.** The skill tells Claude Code to name every limit of the template. Each report showed the whole card, which carries all of them, but run 2 repeated only one in words.

## Differences from the contract written by hand

The reference is [`examples/backstage-owner/`](../examples/backstage-owner/README.md), for run 1 without the entry of `ledger`.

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
