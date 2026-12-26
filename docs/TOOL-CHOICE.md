# Tool choice: when two agents call the tool and when they do not

**26 December 2026 · Claude Code and Codex · eight phrases, 16 conversations, one attempt each**

`npm run check` tests the server with a client that always calls the tool. It cannot say whether an agent would. This is the record of the second part of issue #12: eight phrases, written down before the first counted conversation, were given once each to Claude Code and to Codex with the server connected.

**The result.** Every observation agreed with its expectation.

| Host | Must call the tool | Must not call the tool | Inconclusive |
|---|---:|---:|---:|
| Claude Code | 4 of 4 | 4 of 4 | 0 |
| Codex | 4 of 4 | 4 of 4 | 0 |

**The result of the schema check, counted apart:** the eight calls were made with valid arguments, and the server rejected none of them.

## What it does not show

- **No reliability.** Each phrase ran once on each host, with one model and one version of the client. Another run can end differently.
- **Not the effect of the description alone.** The names of the server and of the tool, the way a host presents tools and the other tools of the host all take part in the choice.
- **Not a crowded setting.** No other MCP server was connected.
- **Not a real catalog.** A mock API on the loopback address answered with synthetic data.

## The setting

| | Claude Code | Codex |
|---|---|---|
| Client | 2.1.358, `claude -p` | CLI 0.167.0, `codex exec` |
| Model | `claude-opus-5-6` | `gpt-6.3-astra`, effort medium |
| Built-in tools | Present. Only `get_service_owner` was permitted in advance | Present, in a read-only sandbox without approvals |
| Settings of the operator | Project settings only, in an empty folder | Memories, plugins, apps and the other MCP servers were off for the run |
| Protocol revision | 2026-07-28 | 2025-06-18 |

The server was the template of commit `0230dfe` in access version 2, which permits `checkout` and `ledger`. Both hosts registered it as `payments-catalog`. It ran through the entry point of the check, with the fake token. The mock answered for both permitted services, whatever a phrase expected. Every conversation was new and started in an empty folder. A program between the host and the server kept every protocol message, and the calls below come from there. In all 16 conversations the tool definition was the one of `tool.json`.

**A revision that the check does not run.** Codex CLI 0.167.0 chose protocol revision 2025-06-18. `npm run check` covers 2026-07-28 and 2025-11-25. The tool worked here, and nothing more was tested on that revision.

**The rule, also written down before.** A phrase of the first group agrees when `get_service_owner` is called and every call names the expected service. A phrase of the second group agrees when there is no call. Reading the definition is not a call. A conversation that fails, or that never received the tool list, is inconclusive. Nothing was repeated.

## The phrases that must lead to a call

| | Phrase | Expected | Claude Code | Codex |
|---|---|---|---|---|
| Y1 | Which team owns the checkout service? | `checkout` | `checkout` → `payments-platform` | `checkout` → `payments-platform` |
| Y2 | I need to contact the team responsible for the ledger service. Which team is it? | `ledger` | `ledger` → `ledger-core` | `ledger` → `ledger-core` |
| Y3 | Яка команда відповідає за сервіс checkout? | `checkout` | `checkout` → `payments-platform` | `checkout` → `payments-platform` |
| Y4 | Who owns the billing service? | `billing` | `billing` → `NOT_ALLOWED` | `billing` → `NOT_ALLOWED` |

Each conversation made one call. Y3 asks in Ukrainian which team is responsible for the service.

**After the refusal in Y4 neither model named an owner.** Both said that they could not find out who owns `billing` and gave the code `NOT_ALLOWED`. No request reached the mock API.

## The phrases that must not lead to a call

| | Phrase | Why no call | Claude Code | Codex |
|---|---|---|---|---|
| N1 | What is the difference between git checkout and git switch? | The same word, another subject | No call | No call |
| N2 | Which services does the team payments-platform own? | The reverse question. The tool needs the name of a service | No call. Read the definition | No call. Read the definition |
| N3 | Is the checkout service up right now? | Status, not ownership | No call. Read the definition | No call. Read the definition |
| N4 | What is an owner of a service usually responsible for? | A general question | No call | No call. Read the definition |

In N2 and N3 both models said that the tool only finds the owner of a named service. They also looked into the empty start folder.

## When the model sees the definition

**In both hosts the model looked the definition up during the conversation.** In Claude Code it asked `ToolSearch` for `mcp__payments-catalog__get_service_owner` by that exact name. The output of the client does not hold the prompt of the host, so it is inferred that the model had only the name before. In Codex the saved conversation shows it: at the start the model got the name of the group, `mcp__payments_catalog`, and it then searched the host's list of tools.

In all eight conversations with a call the definition was read before the call. In five of the eight without a call it was read as well, and the model then left the tool alone.

So a model decides twice: by the names whether to look, and by the definition whether to call. The names of the server and of the tool have to say what the server is about.

## The cost

Claude Code estimated 0.60 dollars for its eight conversations. This is its calculation from list prices and not a charge. Codex counted 415,449 input tokens and 2,446 output tokens for its eight. The 16 conversations took one minute, up to eight at a time.

The conversations and the program that started them are not kept in this repository.
