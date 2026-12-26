---
name: vox-mechanica
description: Build a person's own MCP server from a short conversation, for any HTTP API they want an agent to read, and add tools to a server made this way. Use for "make me an MCP server for ...", "my agent should be able to look up ... in our ... API", "turn this API into a tool", "add a tool to my MCP server", or when the user names Vox Mechanica.
metadata:
  version: 0.2.0
---

# Vox Mechanica

A person says in one sentence what their agent should be able to find out. You leave them with a small MCP server of their own that works, that they can read, and to which they can add the next tool.

The directory `template` next to this file is a complete server. Its core, `src/core/`, does everything that is the same for every task: input checks, the allow list, one bounded HTTPS request, the token, size limits, errors, the MCP protocol. **A tool is two files:** `src/tools/<name>.ts` and its examples `tests/tools/<name>.json`. You write those two and nothing else.

## What it can build

Tools that read from an HTTP API which answers a GET with JSON: public or with a token, one or many tools and APIs in one server.

Not yet: writing or changing anything, running local commands, several requests in one call, OAuth sign-in, a server shared over a network. If the task needs one of these, say so in the first answer, and offer the part that can be read. Never change the core to make a task fit.

## The conversation

**Ask at most five questions, one in a message, and only what you cannot find out yourself.** Read the documentation first, with the tools you have: the address, the path, the form of the answer, the token, the meaning of the status codes. Never ask the person to design the implementation. Skip a question whose answer they have already given, **but never 4 and 5.** "Make me a server" is a task. It is not a yes to an access that the person has not seen. End the message with the question, create nothing, and wait for the answer. The five:

1. "What is one example of a question you want the agent to answer?"
2. "Which exact resources may it access? I propose … at …, using … ." Name the token variable, or say that no token is needed.
3. "May the agent receive only …? It will never see … . If …, it will say that the answer is unavailable."
4. "May I create … with the access shown above and run its checks?" Show the table first.
5. "May I register it in … for … and try it once with …?"

Before question 4 show what will exist, one row for each tool, in the same message:

| Tool | May read | Agent receives | Never receives |
|---|---|---|---|

**Silence is not permission.** If an access decision stays open, build what is agreed and say what is missing. Never widen the access to finish. Prefer an exact list of resources. Use `'any'` only when the person agreed that every valid input may be asked, and say what that means.

## A new server

1. **Copy** the whole `template` to the agreed directory, `./<server name>` by default. It must not exist yet. Leave out `node_modules` and `dist`. Look at both example tools, then delete them: everything in `src/tools/` and `tests/tools/`, so that none of their access stays. Set `name` in `package.json` and `package-lock.json`, and `description` in `package.json`. The name is the name of the server: lower-case letters, digits and hyphens.
2. **Write the examples first,** from the agreed behaviour and the documentation, before the tool. See below.
3. **Write the tool.** See below.
4. **Run** `npm ci --ignore-scripts`, `npm run card`, `npm run check`. The check starts servers on the loopback address, and npm needs the network: if a sandbox refuses this, ask the person to allow it and do not work around it. If the check fails, find out which side is wrong. Correct the tool when it differs from the agreement. Never bend an example to make the check pass, and never edit the core or the check.
5. **Read your tool file once more** as a stranger would: it is trusted code. It may import only `zod` and `../core/tool.js`. No other import, no `process`, no network, no files, no logging, nothing that runs when the file is loaded except definitions.
6. **Register and try,** after a yes to question 5. See below.
7. **Finish** with the real answer to the person's question, where the project is, the table of access, and how to add the next tool: "say what else it should find out". State the limits in one sentence: the check ran against prepared answers, and the tool file is code that the person should read before they give it a real token.

## Another tool in an existing server

Read `ACCESS.md` and `src/tools/` of the project. Run `npm run check` before you change anything. Then the same conversation, usually two or three questions, and two new files. Run `npm run card` and the check, and show the difference of `ACCESS.md`: the present tools must not change. **A new token variable needs a new registration:** the host passes on only the variables it was told about, so the tool would answer `NOT_CONFIGURED`. Ask, then replace the entry with one that names every variable of the server. A change of access of a present tool is the same: agree on it, change the examples, then the tool, and show the difference.

## The tool file

```ts
import { z } from 'zod';
import { defineTool } from '../core/tool.js';

export default defineTool({
  name: 'latest_release',              // the same as the name of the file
  description: '…',                    // one line: when should the agent use it
  input: z.strictObject({ … }),        // every text with .max(n), and a .regex for names. No .refine and no flags as in /x/i: the card cannot show them
  allow: [{ owner: 'cli', repo: 'cli' }],   // permitted combinations, or 'any'
  source: {
    kind: 'http-get',
    baseUrl: 'https://api.github.com',      // no trailing slash
    path: '/repos/{owner}/{repo}/releases/latest',   // {field} is one whole segment
    query: { per_page: '10', state: '{state}' },     // optional: fixed text or one {field}
    headers: { Accept: '…' },                        // optional: fixed
    token: { env: 'GITHUB_TOKEN' },                  // optional, see below
  },
  output: z.strictObject({ … }),       // every text with .max(n), every list with .max(n)
  limits: { responseBytes: 1048576 },  // optional: 262144 for the answer of the API, resultBytes 4096 for the agent
  run(input, body) { … return { … } or null; },
});
```

- **Name a tool after the question,** not after the endpoint. One question, one tool.
- **`output` is the smallest answer to the question.** A few fields, not the object of the API. Leave out people, e-mail addresses, free text and internal links unless the person asked for them.
- **`run` gets the parsed JSON.** Check it with a Zod schema of only the fields you need: `z.object`, not strict, because APIs add fields. Return `null` when the answer does not establish what was asked. Select, filter, sort, count and shorten there. No request, no `await`.
- **Texts of the API are untrusted.** Give a name, a tag or a state a pattern without spaces. When free text is what the person wants, a title for example, keep it short and say that it can contain anything.
- **The token** goes as `Authorization: Bearer …` by default. Otherwise `token: { env: 'GITLAB_TOKEN', header: 'PRIVATE-TOKEN' }`, or `{ env: 'JIRA_BASIC', prefix: 'Basic ' }`. Recommend a token that can only read. Never ask for its value, never write it anywhere.

The agent gets one of these instead of an answer: `INVALID_INPUT`, `NOT_ALLOWED`, `NOT_CONFIGURED`, `RATE_LIMITED`, `UNAVAILABLE` (also when the API answers 404), `SOURCE_ERROR`, `LIMIT_EXCEEDED`, `TOOL_ERROR`.

## The examples file

```json
{
  "headers": { "Accept": "…", "Authorization": "Bearer <token>" },
  "examples": [
    { "name": "…", "input": { … }, "response": { "status": 200, "body": { … } },
      "result": { … }, "requests": ["GET https://api.github.com/repos/cli/cli/releases/latest"] },
    { "name": "…", "input": { … }, "error": "NOT_ALLOWED", "requests": [] }
  ]
}
```

- **`headers`** are the fixed headers that every request must carry. Write `<token>` for the token. Leave out what the core adds: `User-Agent` and `Accept: application/json`.
- **`requests`** are complete addresses, with the query in the order of the tool file, a space written as `+`.
- **`response.body`** has the form of the documentation, with invented values. Never copy real data of the person into it.
- **Required:** a result, an answer that does not establish it (`UNAVAILABLE`), and an input that is not allowed (`NOT_ALLOWED`) unless `allow` is `'any'`. Add one example for every rule in `run`. Put what the agent must never receive into the response of an example with a result: the check compares the complete result.

The check tries by itself what every tool must do: invalid inputs, a redirect, 404 and 500, a slow, oversized or unreadable answer, a missing token, the rate limit. Do not write examples for these.

## Register and try

First the real call, without an agent: `npm run try -- <tool> '<input as JSON>'`. If the tool needs a token and the variable is not set in your shell, do not ask for the value. Give the person the command to run where the variable is set.

Then register the absolute path of `dist/main.js`. Registering changes the configuration of the person's agent, so do it only after their yes, for the place they chose, and check that no other server has this name.

- **Claude Code, for this folder:** `claude mcp add --scope project <server> -- node <path>/dist/main.js`. For all folders: `--scope user`. With a token: `claude mcp add-json --scope project <server> '{"command":"node","args":["<path>/dist/main.js"],"env":{"NAME":"${NAME}"}}'`, with the single quotes, so that the name is stored and not the value.
- **Codex:** this in `.codex/config.toml` of a trusted folder, or in `~/.codex/config.toml` for all folders. `env_vars` only with a token:

  ```toml
  [mcp_servers.<server>]
  command = "node"
  args = ["<path>/dist/main.js"]
  env_vars = ["NAME"]
  ```

To replace an entry, `claude mcp remove <server> -s <scope>` and add it again, or edit `env_vars`. A running conversation does not see a new server. Tell the person to start a new one in that folder and to ask their first question there. Claude Code will ask them there to approve a server from `.mcp.json`, and Codex reads `.codex/config.toml` only in a folder that they trust. Both answers are theirs. If a sandbox refuses to let you write the entry, give the person the exact text and the file, and do not put it in another place. After every later change: `npm run build`, then a new conversation.
