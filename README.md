# Vox Mechanica MCP

*Describe it. Forge it. Own it.*

**Tell your agent what it should be able to find out or change, and get your own MCP server for it.** Vox Mechanica is a skill for Claude Code and Codex, and a server template behind it. You answer a few questions about access. The skill writes one short file for your task. Everything that is the same for every server is already there: the protocol, input checks, an allow list, limits, the handling of the token, and a check that needs neither.

## Your first server

You need Claude Code or Codex, and Node.js 22.6 or newer.

**1. Put the skill into the folder where you start your agent.**

```sh
git clone https://github.com/killabayte/vox-mechanica-mcp.git

# Claude Code
mkdir -p .claude/skills && cp -R vox-mechanica-mcp/skills/vox-mechanica .claude/skills/

# Codex
mkdir -p .agents/skills && cp -R vox-mechanica-mcp/skills/vox-mechanica .agents/skills/
```

**2. Say what you need, and where the answer is:** an API, or a program on your computer.

> Use the vox-mechanica skill. My agent should be able to find out until when a Kubernetes version is supported. The API: https://endoflife.date/docs/api/v1/

> Use the vox-mechanica skill. My agent should be able to see how many replicas of a deployment are ready in our staging cluster. Use kubectl.

> Use the vox-mechanica skill. My agent should be able to open an issue in our repository on GitHub.

**3. Answer at most five questions.** What may it access, what may the agent see, may I create the project, where should I register it. The skill reads the documentation itself and never asks for the value of a token.

**4. Start a new conversation and ask your question.** The next tool is one more sentence: "add a tool that finds the latest version of an npm package".

## What you get

A small project that is yours and works without the skill and without a model. For every tool there are two files, and nothing else changes:

```ts
// src/tools/kubernetes_support.ts
const version = z.string().max(7).regex(/^\d{1,3}\.\d{1,3}$/);
const day = z.string().max(10).regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
const answer = z.object({ result: z.object({ name: version, isMaintained: z.boolean(), eolFrom: day }) });

export default defineTool({
  name: 'kubernetes_support',
  description: 'Find out until when a Kubernetes minor version, for example 1.33, is supported.',
  input: z.strictObject({ version }),
  allow: 'any',
  source: { kind: 'http-get', baseUrl: 'https://endoflife.date/api/v1', path: '/products/kubernetes/releases/{version}' },
  output: z.strictObject({ version, supported: z.boolean(), until: day }),
  run({ version }, body) {
    const found = answer.safeParse(body);
    if (!found.success || found.data.result.name !== version) return null;
    return { version, supported: found.data.result.isMaintained, until: found.data.result.eolFrom };
  },
});
```

```text
> npm run try -- kubernetes_support '{"version":"1.33"}'
{"version":"1.33","supported":false,"until":"2026-06-28"}
```

The second file holds examples: what must come back, and which requests must be made. `npm run check` tries every tool against a mock, without a token, without the network and without starting a real program. `ACCESS.md` says in plain words what each tool may read or change, so a change of access is a difference that you can review.

You can also write the two files by hand. The [template](skills/vox-mechanica/template) is a working server with four example tools, a public API, one with a token, a local program and a change that you confirm, and its [README](skills/vox-mechanica/template/README.md) says how.

## Safe by default

These protections are in the core. A tool file does not have to ask for them.

| | |
|---|---|
| **Input** | A strict schema and an allow list. Anything else causes no request |
| **Request** | One HTTPS GET to a fixed address. No redirects, no retries, a deadline and a size limit. A value from the agent takes exactly one encoded place |
| **Local program** | One program with fixed arguments, without a shell. A value from the agent is one whole argument and never begins with `-`. The program gets only the variables that the card names, and at the deadline it is stopped with its process group |
| **Change** | One POST, PUT or PATCH. Before it you see the complete request and say yes or no. It is sent once, exactly as shown, and never again by itself. Without a valid yes nothing is sent |
| **Token** | Only the name of an environment variable is written down. The value goes only to that address or program, never into a log, and a result that repeats it is refused |
| **Output** | Only the declared fields, limited in size. Everything else that comes back stays in the server |
| **Errors** | Ten fixed codes that tell the agent what to do and quote nothing |

**What this does not do.** A tool file is code that runs with your rights: read it before you give it a real token. A local program runs with your rights too, and the core cannot know that it only reads: the skill shows you the complete command before it builds anything. The question before a change goes to your agent, and the server cannot see whether it was shown to you: a hook or a setting can answer it. A permitted text can still hold a lie or an instruction. The check shows the behaviour on examples and proves nothing beyond them. Everyone who starts the server gets the same access.

## What it can build today

| | |
|---|---|
| **Yes** | Tools that read from an HTTP API which answers a GET with JSON, public or with a token, or from a local program on macOS or Linux. Tools that make one change through an HTTP API after you have confirmed it. Many tools in one server |
| **No** | Deleting, payments, permissions and other changes that cannot be corrected, changes through a local program, several requests or programs in one call, OAuth sign-in, a server shared over a network |

The server speaks MCP over standard input and output, and its check runs on protocol revisions 2026-07-28, 2025-11-25 and 2025-06-18, which Codex CLI 0.167.0 uses. The language is TypeScript. It was tried on macOS.

## More

- [The skill](skills/vox-mechanica/SKILL.md): the conversation and the rules it follows.
- [Website](https://killabayte.github.io/vox-mechanica-mcp/) with the guide, in three languages. To change it, edit the same place in `site/`, `site/uk/` and `site/cis/`, and run `make publish-site` after the merge.
- [History](docs/history/README.md): the previous design, its trials and the comparison with other tools.
- [Issues](https://github.com/killabayte/vox-mechanica-mcp/issues).

Your servers, tokens and documentation stay with you. They do not belong in this repository. Licensed under the terms of [LICENSE](LICENSE).
