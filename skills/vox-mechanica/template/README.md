# Your MCP server

A small MCP server that you own. Each file in `src/tools/` is one tool. It was made from the template of [Vox Mechanica MCP](https://github.com/killabayte/vox-mechanica-mcp) and works without it.

**[`ACCESS.md`](ACCESS.md) says what it may read or change and what the agent gets.** Read it first.

## Use it

You need Node.js 22.6 or newer.

```sh
npm ci --ignore-scripts
npm run check                          # builds, and tries every tool against a mock: no token, no network, no real program
npm run try -- <tool> '<input JSON>'   # one real call of a tool that reads
```

Register `node <absolute path>/dist/main.js` in your agent, then start a new conversation:

```sh
claude mcp add --scope user <server> -- node <absolute path>/dist/main.js     # Claude Code
codex mcp add <server> -- node <absolute path>/dist/main.js                   # Codex
```

**A tool can need environment variables:** `ACCESS.md` names them in the row "Token", and for a local program also as "from the registration". Register every one of them. Store the name and not the value. In Claude Code:

```sh
claude mcp add-json --scope user <server> '{"command":"node","args":["<absolute path>/dist/main.js"],"env":{"NAME":"${NAME}"}}'
```

In Codex write this into `~/.codex/config.toml`:

```toml
[mcp_servers.<server>]
command = "node"
args = ["<absolute path>/dist/main.js"]
env_vars = ["NAME"]
```

Start the agent where the variables are set. Use a token that can only read, and for a tool that changes something the narrowest permission to write, in that one place. When a later tool needs another variable, add its name to the registration too: the agent passes on only the variables named there.

**A tool that changes something** asks for a yes before every change, and without a valid yes it sends nothing. The server cannot see who answered. So use it in an interactive session of an agent that you trust, without a hook or a setting that answers for you, and not in a run without a person. Codex needs an approval policy that lets such questions through, `on-request` for example, and `tool_timeout_sec = 300` in the entry gives you time to read.

## Add a tool

With the skill: "add a tool that finds out …". By hand it is two files, and nothing else changes:

1. `tests/tools/<name>.json`: what must come back and which requests must be made. Write it first.
2. `src/tools/<name>.ts`: the tool.

Then `npm run card`, `npm run check`, and read the difference of `ACCESS.md`. To remove a tool, delete both files and run the same commands.

## What protects you

| | |
|---|---|
| **The agent sends** | Only input that fits the schema and the allow list. Anything else causes no request |
| **The server requests** | One HTTPS GET to the address in the tool file. No redirects, no retries, a limit for the time and the size of the answer |
| **Or it starts** | One local program with the arguments in the tool file. No shell. A value from the agent is one whole argument and never begins with `-`. The program gets only the variables that `ACCESS.md` names. The same limits: at the end of the time it is stopped with its process group. Needs macOS or Linux |
| **Before a change** | The person is asked and sees the complete request: method, address, headers and body. It is sent once and exactly so, only after a yes within 5 minutes. At most 2 questions in a minute. An answer counts for one request |
| **After a change** | It is never sent again. When the answer does not say what became of it, the agent is told that the change may have been made |
| **The token** | From a named environment variable, given only to that address or program, never in a log. A result that repeats it is refused |
| **The agent receives** | Only the fields of `output`, checked and limited in size, or one of ten fixed errors |
| **All tools together** | 60 calls in 60 seconds |

**What does not.** A tool file is code that runs with your rights. The core limits what it does by itself, and it cannot stop code that you put next to it, so read a tool file before you give it a token. A local program does what it does: the core fixes how it starts, and cannot know that it only reads, or what a value from the agent means to it. The question before a change goes to your agent. The server cannot see whether it was shown to you: a hook or a setting can answer it. A permitted text can still hold a lie or an instruction. The check shows the behaviour on the examples and is not a proof. Everyone who starts the server gets the same access.

## What is here

| Path | What it is |
|---|---|
| `src/tools/`, `tests/tools/` | **Yours:** the tools and their examples |
| `ACCESS.md` | The access of every tool, built by `npm run card` |
| `src/core/` | Shared: the definition of a tool, the request, the question before a change, the start of a program, the checks around a call, the card |
| `tests/` | Shared: the check, the mock API, the tests of the core, `try` |

The server speaks MCP over standard input and output. The check runs on protocol revisions 2026-07-28, 2025-11-25 and 2025-06-18.
