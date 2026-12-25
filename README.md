# Vox Mechanica MCP

*Describe it. Forge it. Own it.*

Vox Mechanica MCP is planned as a skill that helps a team agree on what an agent is allowed to do and builds a standalone MCP server with checks of those limits. The first planned end-to-end check of the skill is one scenario in Claude Code. A run of the same skill in Codex is planned separately.

**Project status.** The repository holds the design of version 0.5 and, for the first scenario, the [acceptance data, a minimal server, the access card and the check through MCP](skills/vox-mechanica/template/README.md), with a test that the check fails on two planted violations. The check serves both access versions of the scenario. The template and the skill do not exist yet. The first goal is one working scenario, described below.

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
  Tool         get_service_owner
  Services     checkout — the on-call engineers handle checkout incidents
+              ledger — the on-call engineers have taken responsibility for ledger
  Request      GET /entities/by-name/component/default/{service}
```

## Limits

- Read only. One language, TypeScript. Started over stdio.
- Everyone who starts the server with the same configuration gets the same rights. Different rights for different users are a task for a gateway in front of the server.
- The check shows the behaviour on the agreed examples. It is not a complete proof of security.
- The server runs with the rights of the user who starts it. Vox does not isolate malicious code, verify what the token is allowed to do or protect against a malicious host.
- The first version supports one operation of one API. Portability to other APIs is still to be checked.

## Documents

| Document | What to look for in it |
|---|---|
| [Design](docs/DESIGN.md) | The scenario, how it works, the contract, context size, protections, the checks and when the first version is done |
| [Competitors](docs/COMPETITORS.md) | What is on the market, which features we take, and what we found about gRPC, context size and security |
| [ADR-002](docs/ADR-002.md) | Why design 0.3 was cut down, which options were considered, and the decisions of 0.5 |

The tasks are kept in [GitHub Issues](https://github.com/killabayte/vox-mechanica-mcp/issues).

## What is kept in the repository

The materials of the skill itself are here. Built servers stay with their owners. Customers' documentation, credentials and private configurations do not belong in this repository.
