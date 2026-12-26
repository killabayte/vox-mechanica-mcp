# Vox Mechanica MCP

*Describe it. Forge it. Own it.*

Vox Mechanica MCP is a skill that helps a team agree on what an agent is allowed to do and builds a standalone MCP server with checks of those limits. The skill was checked end to end on one scenario, in Claude Code and, unchanged, in Codex.

**Project status.** The first version exists and covers one scenario, described below. The repository holds the design of version 0.5, the [skill](skills/vox-mechanica/SKILL.md), its [project template](skills/vox-mechanica/template/README.md) and the [record of the end-to-end demonstration](docs/DEMONSTRATION.md): Claude Code prepared the server of the scenario with the skill and widened its access in a new conversation, and both projects passed the check without repair by hand. Codex then did the same with the unchanged skill. The server was also run against a real Backstage, version 1.58.0, installed locally with synthetic entities: the [record](docs/BACKSTAGE.md) confirms the route, the authorization, the structure of an entity and the owner rule.

## Why

Many tools build an MCP server from a description or from an OpenAPI specification. For a concrete task the team still has to decide which operations, objects and data to allow the agent. Vox Mechanica starts from the question "what may the agent do" and leaves the team three things that can be read and checked.

| What the team gets | What for |
|---|---|
| `access.json` | One place where it is written what is available to the agent |
| `ACCESS.md` | The same in plain words, on one screen. A change of rights is visible as a diff of this card |
| The server and its check | The server works without a model and without the skill. The check shows that a forbidden service causes no API request and that only the agreed data gets into the answer |

## Small and limited by default

- Vox Mechanica builds small MCP servers with explicit access limits.
- Review the allowed services, destination and returned fields on one screen.
- Check refusals, outgoing requests and data leakage against a recording mock API.
- Keep tool definitions and results within measured byte budgets.
- Every change of access goes through the same checks.

These protections need no setting. The design lists [each risk, what the server does about it and what checks it](docs/DESIGN.md#52-protections-and-what-checks-them).

## Example

> "The payments on-call engineers need to find out which team is responsible for checkout. Here is the documentation of our Backstage. Personal data must not be shown."

1. The skill reads the documentation and notices that the owner of a service in Backstage can be a person. It asks what to do in that case.
2. You allow only `checkout` and agree to return the service name and the owning group's identifier. A person is never returned as the owner. You accept that the group identifier itself may contain personal data.
3. The skill writes the decisions into `access.json`, builds a server with one tool, `get_service_owner`, and runs the check.
4. A week later you ask to add `ledger`. The reviewer sees what exactly changed in the rights.

```diff
 Purpose      Routing incidents of payment services
 Services     checkout — The on-call engineers handle checkout incidents
+             ledger — The on-call engineers have taken responsibility for ledger
 Request      GET /entities/by-name/component/default/{service}
```

The contract and the card of this example, written by hand, are in [`examples/backstage-owner/`](examples/backstage-owner/README.md).

## Use it

The skill is one directory, [`skills/vox-mechanica/`](skills/vox-mechanica): the instructions `SKILL.md` and the project template. There is no installer. You need Claude Code or Codex, Node.js and npm. It was tried with Claude Code 2.1.358 and Codex CLI 0.167.0, Node.js 22.6.0 and npm 10.8.2 on macOS.

1. **Get the repository.**

   ```sh
   git clone https://github.com/killabayte/vox-mechanica-mcp.git
   ```

2. **Copy the skill into the folder where you start Claude Code.** The command stops when a skill of this name is already there. It overwrites nothing.

   ```sh
   mkdir -p .claude/skills
   test ! -e .claude/skills/vox-mechanica && cp -R vox-mechanica-mcp/skills/vox-mechanica .claude/skills/vox-mechanica
   ```

   The demonstration ran this way. The personal directory `~/.claude/skills/` serves every folder, and it was not tried. To update the skill, remove your copy yourself and copy again.

3. **Ask.** Start Claude Code in that folder, say what the agent must find out and where the documentation of your Backstage is:

   > "Use the vox-mechanica skill. The payments on-call engineers need to find out which team is responsible for checkout. The documentation of our Backstage is in `docs/`. Personal data must not be shown."

4. **Decide.** The skill asks only what the request and the documents do not answer, one question at a time. It then creates the project, runs its check and shows you the card. It never asks for the token, and it commits nothing.

The finished project builds, starts and checks itself without the skill and without a model. Its own README says how.

**With Codex** the skill goes into `.agents/skills/` of the folder where you start Codex, and you ask in the same words:

```sh
mkdir -p .agents/skills
test ! -e .agents/skills/vox-mechanica && cp -R vox-mechanica-mcp/skills/vox-mechanica .agents/skills/vox-mechanica
```

The check of a project starts a mock API on the loopback address. Codex's sandbox for writing in a workspace has no network as it comes, and there the check ends with `listen EPERM: operation not permitted 127.0.0.1`. The demonstration gave Codex two options, which select that sandbox and allow network access in it:

```text
-c sandbox_mode=workspace-write
-c sandbox_workspace_write.network_access=true
```

The second option permits every network access of a command, not only the loopback address.

These two lines are options, not a whole command. The demonstration ran without a terminal dialogue. `codex exec` got the two options, `--skip-git-repo-check` because the start folder was no Git repository, and the task as its first message. Each answer of the owner went into the same conversation with `codex exec resume`. A session of Codex in the terminal was not tried. All of this was tried with Codex CLI 0.167.0 on macOS.

## Limits

- **`ownerTeam` names the target of an ownership relation in the catalog. It does not establish that the group exists.** Backstage writes the relation from the owner that a service names, whether or not it holds such a group, and the server makes one request and does not ask for the group. The name comes in lower case, as the catalog writes references. Both were [observed with a real Backstage](docs/BACKSTAGE.md#limits-found).
- Read only. One language, TypeScript. Started over stdio.
- Everyone who starts the server with the same configuration gets the same rights. Different rights for different users are a task for a gateway in front of the server.
- The check shows the behaviour on the agreed examples. It is not a complete proof of security.
- The server runs with the rights of the user who starts it. Vox does not isolate malicious code, verify what the token is allowed to do or protect against a malicious host.
- The first version supports one operation of one API. Another API needs code and checks of its own. A [trial with a second API](docs/SECOND-API.md) says what can be used again.
- The check brings prepared examples for two lists of services, `checkout` alone and `checkout` with `ledger`, and for the base path `/api/catalog`. For another list or path the skill explains the limitation and stops.

## Documents

| Document | What to look for in it |
|---|---|
| [Website](https://killabayte.github.io/vox-mechanica-mcp/) | The overview, the diagrams of how it works and the step-by-step guide, in three language versions |
| [Design](docs/DESIGN.md) | The scenario, how it works, the contract, context size, protections, the checks and when the first version is done |
| [Skill](skills/vox-mechanica/SKILL.md) | The instructions that Claude Code follows: the interview, a new server, a change of access |
| [Project template](skills/vox-mechanica/template/README.md) | The server, its start, the check and the access card, as every made project has them |
| [Demonstration](docs/DEMONSTRATION.md) | What the two conversations of the first scenario did in Claude Code and in Codex, what was checked independently and what the record does not show |
| [Real Backstage](docs/BACKSTAGE.md) | What a locally installed Backstage answered to the unchanged server, how to repeat the run, what differs from the mock API and which limits were found |
| [Second API](docs/SECOND-API.md) | What a trial with the GitHub REST API could use again, what had to be written, and what two models proposed for the field selection |
| [Tool choice](docs/TOOL-CHOICE.md) | For which of eight phrases Claude Code and Codex called the tool, and for which they left it alone |
| [Competitors](docs/COMPETITORS.md) | What is on the market, which features we take, and what we found about gRPC, context size and security |
| [ADR-002](docs/ADR-002.md) | Why design 0.3 was cut down, which options were considered, and the decisions of 0.5 |

The tasks are kept in [GitHub Issues](https://github.com/killabayte/vox-mechanica-mcp/issues).

## Website

The website with the guides is at https://killabayte.github.io/vox-mechanica-mcp/, in English, in Ukrainian and in a third version under the tab «СНГ».

- **Where it is.** The folder [`site/`](site) holds static files, and there is no build step. Every page exists three times with the same structure: `site/NAME.html`, `site/uk/NAME.html` and `site/cis/NAME.html`.
- **To change a text,** change the same place in all three files. Commands and code are the same in all three.
- **To publish,** run `make publish-site` after the change is merged into `main`. The command publishes the `site/` folder of `origin/main` on `gh-pages`, the branch served by GitHub Pages. It checks out nothing and preserves the publication history. If another publication advances `gh-pages` after the command reads its tip, Git refuses a conflicting push.

## What is kept in the repository

The materials of the skill itself are here. Built servers stay with their owners. Customers' documentation, credentials and private configurations do not belong in this repository.
