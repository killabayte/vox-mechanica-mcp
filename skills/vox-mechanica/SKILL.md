---
name: vox-mechanica
description: Build a person's own MCP server from a short conversation, for any HTTP API or local command-line program that they want an agent to read, or for one kind of change in an API that they confirm each time, and add tools to a server made this way. Use for "make me an MCP server for ...", "my agent should be able to look up ... in our ... API", "turn this API into a tool", "let my agent see what kubectl says about ...", "my agent should be able to open an issue in ...", "add a tool to my MCP server", or when the user names Vox Mechanica.
metadata:
  version: 0.4.1
---

# Vox Mechanica

A person says in one sentence what their agent should be able to find out or change. You leave them with a small MCP server of their own that works, that they can read, and to which they can add the next tool.

The directory `template` next to this file is a complete server. Its core, `src/core/`, does everything that is the same for every task: input checks, the allow list, one bounded HTTPS request or one local program, the question to the person before a change, the token, size limits, errors, the MCP protocol. **A tool is two files:** `src/tools/<name>.ts` and its examples `tests/tools/<name>.json`. You write those two and nothing else.

## What it can build

Tools that read from:

- **an HTTP API** which answers a GET with JSON, public or with a token;
- **a local program** which prints the answer, for example `kubectl get`, `git log`, `df`, or a script of the person. Take the API when both can answer: it depends less on the computer.

And tools that make **one change through an HTTP API:** one POST, PUT or PATCH with a JSON body, which the API answers with 200 or 201 and JSON when it is done. The person sees every single request and confirms it before it is sent. Open an issue, add a comment, set a status, create a record.

**Do not build a change that cannot be corrected afterwards or that reaches many:** deleting, money, permissions and access, messages to many people, merges, releases and deployments. Say so in the first answer, and offer the part that only reads.

One server holds one or many tools of every kind. Not yet: changes through a local program, several requests or programs in one call, OAuth sign-in, a server shared over a network. If the task needs one of these, say so in the first answer, and offer the part that can be read. Never change the core to make a task fit.

## The conversation

**Ask at most five questions, one in a message, and only what you cannot find out yourself.** Read the documentation first, with the tools you have: the address, the path, the form of the answer, the token, the meaning of the status codes. Never ask the person to design the implementation. Skip a question whose answer they have already given, **but never 4 and 5.** "Make me a server" is a task. It is not a yes to an access that the person has not seen. End the message with the question, create nothing, and wait for the answer. The five:

1. "What is one example of a question you want the agent to answer, or of a change you want it to make?"
2. "Which exact resources may it access? I propose … at …, using … ." Name the token variable, or say that no token is needed. For a program, show the complete command with its fixed arguments and its folder, and name the settings of the person that it uses, such as the kubeconfig or the configuration of a repository. For a change, name the method, the exact target and every field that is sent.
3. "May the agent receive only …? It will never see … . If …, it will say that the answer is unavailable."
4. "May I create … with the access shown above and run its checks?" Show the table first.
5. "May I register it in … for … and try it once with …?" For a change: "May I register it in … for … so that you can try the first change yourself?"

Before question 4 show what will exist, one row for each tool, in the same message:

| Tool | May read | May change | Agent receives | Never receives |
|---|---|---|---|---|

For a local program review the command first, as "The tool file" says, and put the complete command and its settings under "May read". Do both also when the person has already named the command.

For a change put the method, the target and the fields that are sent under "May change", and say below the table what the API does besides, as its documentation says: an issue on GitHub sends notifications, for example. Say that the person will be asked before every change, and that a hook or a setting of their agent can give this answer for them.

**Silence is not permission.** If an access decision stays open, build what is agreed and say what is missing. Never widen the access to finish. Prefer an exact list of resources. Use `'any'` only when the person agreed that every valid input may be asked, and say what that means.

## A new server

1. **Copy** the whole `template` to the agreed directory, `./<server name>` by default. It must not exist yet. Leave out `node_modules` and `dist`. Look at the example tools that are like your task, then delete all four: everything in `src/tools/` and `tests/tools/`, so that none of their access stays. Set `name` in `package.json` and `package-lock.json`, and `description` in `package.json`. The name is the name of the server: lower-case letters, digits and hyphens.
2. **Write the examples first,** from the agreed behaviour and the documentation, before the tool. See below.
3. **Write the tool.** See below.
4. **Run** `npm ci --ignore-scripts`, `npm run card`, `npm run check`. The check starts servers on the loopback address, and npm needs the network: if a sandbox refuses this, ask the person to allow it and do not work around it. If the check fails, find out which side is wrong. Correct the tool when it differs from the agreement. Never bend an example to make the check pass, and never edit the core or the check.
5. **Read your tool file once more** as a stranger would: it is trusted code. It may import only `zod` and `../core/tool.js`. No other import, no `process`, no network, no files, no logging, nothing that runs when the file is loaded except definitions.
6. **Register and try,** after a yes to question 5. See below.
7. **Finish** with the real answer to the person's question, where the project is, the table of access, and how to add the next tool: "say what else it should find out". State the limits in one sentence: the check ran against prepared answers, and the tool file is code that the person should read before they give it a real token.

## Another tool in an existing server

Read `ACCESS.md` and `src/tools/` of the project. Run `npm run check` before you change anything. Then the same conversation, usually two or three questions, and two new files. Run `npm run card` and the check, and show the difference of `ACCESS.md`: the present tools must not change. **A new variable, for a token or for a program, needs a new registration:** the host passes on only the variables it was told about, so the tool would answer `NOT_CONFIGURED`. Ask, then replace the entry with one that names every variable of the server. A change of access of a present tool is the same: agree on it, change the examples, then the tool, and show the difference.

**A project from an earlier version of this skill** has other shared files than `template`. Compare `src/core/`, `src/main.ts`, `src/write-card.ts`, `tests/*.mjs`, `tsconfig.json`, and in `package.json` the scripts and the dependencies. If they differ, find out first whether the person has changed them: the originals are in `skills/vox-mechanica/template` of https://github.com/killabayte/vox-mechanica-mcp, version 0.4.0 at commit `c5fdb33`, version 0.3.0 at commit `3271156` and version 0.2.0 at commit `5f4c0c9`. When the project has exactly the files of one of them, say which shared files will be updated, include it in question 4, and copy them from the template, with `package-lock.json` when a dependency changed. When something is different, or you cannot get the originals, show the differences and ask before you replace anything. Leave `src/tools/`, `tests/tools/` and the name of the server as they are. Run `npm ci --ignore-scripts`, the card and the check before you add the tool. The card may be worded in another way, but no present tool may read or return more.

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
  limits: { responseBytes: 1048576 },  // optional: 262144 for the answer that is read, resultBytes 4096 for the agent, timeoutMs 5000
  run(input, body) { … return { … } or null; },
});
```

For a local program only `source` is different:

```ts
  source: {
    kind: 'command',
    program: 'kubectl',                // its name in PATH, or an absolute path
    args: ['--context', 'staging', 'get', 'deployment', '{name}', '-n', 'shop', '-o', 'json'],   // {field} is one whole argument
    format: 'json',                    // or 'text': then run gets the text
    cwd: '/absolute/path',             // optional, / by default
    env: ['KUBECONFIG'],               // optional: further variables that it needs. One that holds a token goes into token: { env: 'NAME' }
  },
```

- **Only a command that reads,** such as `get`, `list`, `show`, `log`, `status`. Never one that changes, sends, opens a session or runs something else: no `apply`, `delete`, `push`, `checkout`, `exec`, `run`, no shell, no `find -exec`, no interpreter with code in its arguments, nothing that leaves work running in the background. The core cannot see what a program does. Look the command up in its documentation, and when you are not sure that it only reads, say so and do not build it.
- **Fix everything that is not the question:** the operation and every option, the context, the namespace, the repository, the output format. Without `--context` the answer changes with the last thing the person did.
- **A value from the agent is data and nothing else.** The core makes it one argument and refuses a leading `-`, and it cannot know what the program does with it. So put `{field}` only where this program takes a name: never in the place of an operation, and never where a plain word can be an option, as the first argument of `tar` can. Give the field a narrow pattern. `--` before it helps only where it keeps the meaning: for `git log` a name after `--` is a file, so a branch goes before it, `'log', '-1', '--format=%h', '{branch}', '--'`, and by its full name, `refs/heads/main`, because `main` can also be a tag.
- **When there is no such thing,** some programs end with a code that is documented for this alone: `grep` with 1, and with 2 for an error. Name it, `noAnswerCodes: [1]`, and the agent gets `UNAVAILABLE` and not a failure. `kubectl` and `brew` end with 1 for every failure, so leave it out there.
- **Programs obey settings.** For `git` begin with `--no-pager`, `--no-optional-locks`, `-c`, `core.fsmonitor=false`, name the repository in `cwd`, and use it only for a repository that the person trusts, because its settings can start other programs. Choose a machine format, `-o json` or `--format=…`, over a table made for people.
- **The program gets** `PATH`, `HOME`, `USER`, `TMPDIR`, `LC_ALL=C` and the variables that you name, and nothing else.

A change differs in `source` too:

```ts
  source: {
    kind: 'http-write',
    method: 'POST',                    // or 'PUT', 'PATCH'
    baseUrl: 'https://api.github.com',
    path: '/repos/{owner}/{repo}/issues',
    token: { env: 'GITHUB_TOKEN' },    // query, headers and token as for http-get
    body: { title: '{title}', body: '{description}' },   // fixed values, objects, and {field} for a whole value
  },
```

- **The core does the rest.** It shows the person the complete request and sends exactly this request once after their yes. Do not add a field such as `confirm`, and do not write such a question yourself.
- **The target is on the allow list.** When the input chooses a part of the address, every rule of `allow` must name what is permitted there: the repository, the project. What may vary inside it, the number of an issue for example, can be left out of the rule. **Some APIs take the target in the body,** a `projectId` or a channel for example, and the core cannot know this. Write such a value into the tool file as fixed text, or name the permitted ones in `allow`.
- **One object in one request,** and as few fields as the task needs. A field that the agent leaves out is not sent. Lists are not possible in the body.
- **`output` is a receipt:** what finds the change again, such as `{ repository, number }`. Compare the answer with the target, and return `null` when it does not show that the change was made there. Do not return the texts that were sent.
- **A token for a change** needs the permission to write, and a token that can only read makes the tool fail. Look up the narrowest permission that is enough, for the agreed place only, and tell the person what else it permits.

For all:

- **Name a tool after the question,** not after the endpoint. One question, one tool.
- **`output` is the smallest answer to the question.** A few fields, not the object of the API. Leave out people, e-mail addresses, free text and internal links unless the person asked for them.
- **`run` gets the parsed JSON** of the answer, or the text of a program. Check it with a Zod schema of only the fields you need: `z.object`, not strict, because APIs add fields. Return `null` when the answer does not establish what was asked. Select, filter, sort, count and shorten there. No request, no `await`.
- **Texts from outside are untrusted.** Give a name, a tag or a state a pattern without spaces. When free text is what the person wants, a title for example, keep it short and say that it can contain anything.
- **The token** of an API goes as `Authorization: Bearer …` by default. Otherwise `token: { env: 'GITLAB_TOKEN', header: 'PRIVATE-TOKEN' }`, or `{ env: 'JIRA_BASIC', prefix: 'Basic ' }`. For a tool that reads, recommend a token that can only read. Never ask for its value, never write it anywhere.

The agent gets one of these instead of an answer: `INVALID_INPUT`, `NOT_ALLOWED`, `NOT_CONFIGURED`, `RATE_LIMITED`, `UNAVAILABLE` (also when the API answers 404), `SOURCE_ERROR` (also when a program ends with a code that is not 0), `LIMIT_EXCEEDED`, `TOOL_ERROR`. For a change also `NOT_CONFIRMED`, when nothing was sent because nobody said yes, and `OUTCOME_UNKNOWN`, when the request was sent and the answer does not say what became of it. Such a request is never sent again.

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
- **For a program** there are no `headers`, a request is the list of the program and its arguments, `"requests": [["df", "-Pk", "/"]]`, and the response is `"body"` for JSON or `"text"` for text, with `"exit": 1` for another exit code than 0.
- **For a change** a request is `{ "line": "POST https://…", "body": { … } }`. The check says yes to the question and compares it with this request. `NOT_CONFIRMED` needs no example.
- **`response.body`** has the form of the documentation, with invented values. Never copy real data of the person into it.
- **Required:** a result, an answer that does not establish it (`UNAVAILABLE`, for a change `OUTCOME_UNKNOWN`), and an input that is not allowed (`NOT_ALLOWED`) unless `allow` is `'any'`. Add one example for every rule in `run`. Put what the agent must never receive into the response of an example with a result: the check compares the complete result.

The check tries by itself what every tool must do: invalid inputs, a redirect, 404 and 500, a failing program, a slow, oversized or unreadable answer, a missing variable, the rate limit, and for a change a person who does not say yes and a host that cannot ask. It never starts the real program. Do not write examples for these.

## Register and try

First the real call, without an agent: `npm run try -- <tool> '<input as JSON>'`. A change has no such call: skip it, and leave the first one to the person. If the tool needs a variable that is not set in your shell, do not ask for the value of a token. Give the person the command to run where the variable is set.

Then register the absolute path of `dist/main.js`. Registering changes the configuration of the person's agent, so do it only after their yes, for the place they chose, and check that no other server has this name.

**Name every variable that a tool needs,** from `token.env` and from `env`, for a program without a token too. The agent passes on only what the entry names. Without it the trial works and the registered server answers `NOT_CONFIGURED`.

- **Claude Code, for this folder:** `claude mcp add --scope project <server> -- node <path>/dist/main.js`. For all folders: `--scope user`. With variables: `claude mcp add-json --scope project <server> '{"command":"node","args":["<path>/dist/main.js"],"env":{"NAME":"${NAME}"}}'`, with the single quotes, so that the name is stored and not the value.
- **Codex:** this in `.codex/config.toml` of a trusted folder, or in `~/.codex/config.toml` for all folders. `env_vars` only when a tool needs variables:

  ```toml
  [mcp_servers.<server>]
  command = "node"
  args = ["<path>/dist/main.js"]
  env_vars = ["NAME"]
  ```

To replace an entry, `claude mcp remove <server> -s <scope>` and add it again, or edit `env_vars`. A running conversation does not see a new server. Tell the person to start a new one in that folder and to ask their first question there. Claude Code will ask them there to approve a server from `.mcp.json`, and Codex reads `.codex/config.toml` only in a folder that they trust. Both answers are theirs. If a sandbox refuses to let you write the entry, give the person the exact text and the file, and do not put it in another place. After every later change: `npm run build`, then a new conversation.

**The first change belongs to the person,** in an interactive session. Give them the sentence for it, with invented or harmless content, and tell them to read the question before they answer: the address and the whole body are in it. Without a valid yes nothing is sent, but the server cannot see who gave it. So it is the person's own yes only in an interactive session of an agent that they trust, without a hook or a setting that answers by itself. Do not use such a tool in a run without a person. In Codex the approval policy must let such questions through: `on-request`, or `granular` with `mcp_elicitations = true`. Put `tool_timeout_sec = 300` into the entry for Codex, so that there is time to read.
