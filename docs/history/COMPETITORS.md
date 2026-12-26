# Vox Mechanica MCP · Competitors and what we take from them

> **Historical.** This describes the version before 0.2.0 of the skill, which built one server for one Backstage operation. The present project is in the [README](../../README.md).

**Checked on 24 December 2026.** The sources are the products' own documentation, READMEs and announcements. Where a fact comes from someone else's review, this is said next to it. We did not run the products. The market changes fast, so every fact has a link.

## In short

1. Many tools can make an MCP server from a description or from OpenAPI today, the official Anthropic skills among them. Competing on that is pointless.
2. The authors of the converters themselves advise against turning every endpoint into a tool. A good server is a few tools for concrete tasks.
3. The rules for "which user may do what" are sold by gateways. We do not build an identity system of our own.
4. In the materials we studied we did not find a solution that describes together agreed access limits, a check that a service outside the allow list causes no API request, and a check that no hidden data appears in the answer.

## OpenAPI to MCP converters

| Solution | What it does | What is useful to us | Weak point |
|---|---|---|---|
| [openapi-mcp-generator 5.0.1](https://mcp.pidata.tech/guides/openapi-to-mcp-generators-compared), by its author's tests | Writes a TypeScript project that belongs to you | Input is validated before the request. No request leaves without credentials. The tests use a local mock API that records every request | One tool for each operation. Generating again with `--force` erases manual edits |
| [FastMCP `from_openapi`](https://gofastmcp.com/docs/integrations/openapi) | Creates tools from the specification at start | Renaming, hiding and arguments filled in beforehand | Its authors themselves recommend it for prototypes, not for a mirror of the API |
| [Speakeasy](https://www.speakeasy.com/docs/standalone-mcp/build-server) | A CLI writes a TypeScript server; hosting is available | `read` and `write` scopes, a list of allowed tools, MCPB packages | Response validation is off by default. Many settings |
| [AWS Labs OpenAPI MCP Server](https://github.com/awslabs/mcp/blob/main/src/openapi-mcp-server/README.md) | Reads the specification at start, stdio | Operations are selected by tags. Addresses are checked before a call | A mirror of the API |
| [Zuplo](https://zuplo.com/docs/handlers/mcp-server), [MCPEasy](https://mcpeasy.net/openapi-mcp-generators) | A gateway and hosting with a choice of operations | The operations of a server are listed explicitly | The server lives on someone else's platform |

In May 2026 [Anthropic acquired Stainless](https://www.anthropic.com/news/anthropic-acquires-stainless). According to a [third-party review](https://mcpeasy.net/openapi-mcp-generators), new sign-ups at Stainless are closed.

The common advice of their authors is [not to mirror the API](https://jlowin.dev/blog/stop-converting-rest-apis-to-mcp): start from tasks, name a tool after its task, [keep about ten tools](https://strawgate.com/writing/openapi-tool-transformation/), shorten the answers, and write descriptions and errors as hints for the model. According to [one study](https://tangle.tools/blog/agent-readiness-index-methodology/), 92 % of 116 official servers are plain wrappers over an API.

## Skills and "from a description" generators

| Solution | What it does | What is useful to us | Weak point |
|---|---|---|---|
| [mcp-builder, Anthropic](https://github.com/anthropics/skills/blob/main/skills/mcp-builder/SKILL.md) | A skill of four phases: study, write, check, compose ten evaluation questions | Rules for descriptions and errors. Evaluation questions | When in doubt it advises covering the whole API |
| [mcp-server-dev, Anthropic](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/mcp-server-dev/skills/build-mcp-server/SKILL.md) | Questions first, code second. [About 34 thousand installs](https://claude.com/marketplace/plugins/mcp-server-dev) | Find out the task first. One tool for each action when there are fewer than fifteen actions | Five general questions in one message. None of them is about the limits of access to data |
| [mcp-builder-v2](https://www.claudepluginhub.com/plugins/ancplua-mcp-builder-v2-plugins-mcp-builder-v2) | Ready templates; the server is checked by clients of both protocol revisions | A template in place of code from memory: in its test 72 of 87 with the skill and 36 of 87 without it. All versions in one file | Nothing about access and data |
| [Tempered](https://github.com/chuckabox/Tempered) | Generates a server and sends every tool one invalid call for each schema rule | A check for "the server accepted an invalid input and answered as if all was well" | Checks only the input schema |
| [mcpboot](https://github.com/vivekhaldar/mcpboot) | The model works only at start; after that the saved code runs | The model only at build time. Requests only to the listed addresses | The code is created at start and is not meant for review |
| [mcpforge](https://github.com/saagpatel/mcpforge), [MCP-Factory](https://github.com/nathishdev-netizen/MCP-Factory) | One phrase or a chat gives a project with tests | The plan in JSON is validated before generation | The README does not show where the access limits are written |

## Gateways with access policies

| Solution | What it does |
|---|---|
| [Amazon Bedrock AgentCore, Policy](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/policy.html) | Cedar rules for a tool and its arguments, deny by default, rules can be written in plain language, masking of the answer |
| [agentgateway](https://agentgateway.dev/docs/kubernetes/main/mcp/guardrails/about) | CEL rules for a tool, hiding tools from the list, masking of fields |
| [Kong AI Gateway](https://developer.konghq.com/ai-gateway/changelog/) | A plugin that masks personal data in tool calls |

A gateway decides **who** may use a tool. Our server decides **what** the tool is able to do at all. These are different layers, and they add up: a narrow server behind a gateway.

## Protocol, context size and security guidance

The owner asked whether a newer protocol such as gRPC would save the model's context, and asked for security as a feature. This is what the sources say.

| Topic | What we found | Decision |
|---|---|---|
| gRPC as an MCP transport | The proposal to make it a standard transport, [SEP-1352](https://github.com/modelcontextprotocol/modelcontextprotocol/issues/1352), was closed by its authors in January 2026 in favour of pluggable transports. [SEP-2598](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2598) is still in review and keeps stdio and Streamable HTTP as the only standard transports. [Google's transport package](https://github.com/GoogleCloudPlatform/mcp-grpc-transport-py) calls its API experimental. [Google names](https://cloud.google.com/blog/products/networking/grpc-as-a-native-transport-for-mcp) smaller messages on the wire, streaming and a fit for back ends that already use gRPC | Not doing. It reduces bytes on the wire. We found no statement that it makes the model's context smaller |
| Cache hints for the tool list | Revision 2026-07-28 [requires `ttlMs` and `cacheScope`](https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching) on a `tools/list` result. The [TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28.html) sends `ttlMs: 0` and `cacheScope: "private"` by default | First version, with the SDK defaults |
| Structured results | The [SDK validates](https://ts.sdk.modelcontextprotocol.io/v2/servers/tools) `structuredContent` against `outputSchema` before a result leaves the server | First version |
| Tool search and programmatic tool calling | Features of the host. [Claude Code](https://code.claude.com/docs/en/agent-sdk/tool-search) withholds tool definitions and searches them on demand. In [code mode](https://modelcontextprotocol.io/docs/2026-07-28/develop/clients/client-best-practices) the model writes code that calls tools | Not doing in Vox. They belong to the host. One small tool costs little with or without them |
| Duties of a server | The [specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) says a server must validate inputs, control access, limit the rate of tool calls and sanitize outputs | First version |
| Lists of risks | The [OWASP MCP Top 10](https://github.com/OWASP/www-project-mcp-top-10/) and the [OWASP MCP Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html), which advises returning extracted structured data and treating it as untrusted all the same | First version. The design names the risk next to each protection |
| A local server | The draft MCP guide [Local Server Security](https://modelcontextprotocol.io/docs/draft/tutorials/security/local-server-security): a stdio server is an ordinary process with the user's rights, and pinning through `npx` fixes only the top-level package | First version: exact versions, a lock file, a start from the local build. Isolation of the process is later |
| Node.js permission model | The [documentation](https://nodejs.org/api/permissions.html) calls it a "seat belt" that does not protect against malicious code. A restriction of the network exists only from Node.js 25 | Later. Not tried |

## What we take

| Feature | Source of the idea | Decision | Why |
|---|---|---|---|
| Read only and an explicit list of tools | Speakeasy, Zuplo | First version | Least privilege |
| Arguments filled in beforehand | FastMCP | First version | The agent does not have to choose the kind and the namespace |
| A runnable template with pinned versions | mcp-builder-v2 | First version | Fewer generation errors |
| A recording mock API | The tests of openapi-mcp-generator | First version | Shows which requests were really made |
| One allowed address and base path | mcpboot for the restriction of addresses. The restriction of the base path is Vox's decision | First version | Limits where requests go and where the token is sent |
| OAuth and scopes | Speakeasy, gateways | Later | To be considered when the shared server is designed |
| A check of both MCP revisions, Inspector CLI | mcp-builder-v2 for the check of revisions. Inspector CLI is a proposal for a further check | Later | They confirm compatibility, not access |
| The official conformance tests | A proposal for checking the compatibility of the shared HTTP server | Later | To be considered together with the shared HTTP server |
| Automatic generation of invalid inputs for every schema rule | Tempered | Later | When variants of inputs accumulate |
| A check that the model chooses the tool | Design 0.3 | Later | When repeating errors appear |
| A check for outdated SDK usage | mcp-builder-v2 | Later | With one template it has nothing to catch yet |
| MCPB packages | Speakeasy, mcp-server-dev | Later | When installation needs it |
| Integration with Cedar and CEL policies | AgentCore, agentgateway | Later | When different rights for users are needed |
| A dynamic mode, "search plus execute" | Speakeasy, mcp-server-dev | Not doing | They make it harder to check which actions are available |
| Running code written by the agent | [Speakeasy](https://www.speakeasy.com/product/mcp-server) | Not doing | Arbitrary code is incompatible with a simple list of permissions |
| JQ filters in the contract | Speakeasy, according to a [third-party review](https://mcp.pidata.tech/guides/openapi-to-mcp-generators-compared) | Not doing | A second programming language for the reviewer |
| A required ten evaluation questions | mcp-builder | Not doing | The number of examples depends on the task |
| A classifier of hidden data | Our own alternative to explicit field selection. Masking was considered at AgentCore and Kong | Not doing | Not predictable enough for the boundary of what is returned |
| Our own hosting and policy engine | Speakeasy, Zuplo, AgentCore, agentgateway | Not doing | Separate products with their own operations |

## Limits of the review

- We read documentation, READMEs and announcements. We ran none of the products.
- Three facts come from other people's reviews and are marked: the closed sign-ups at Stainless, the JQ filters at Speakeasy and the figure of 92 % of servers.
- The GitHub repository of mcp-builder-v2 returned HTTP 404 when we checked it again on the day of the review. Its row is based on the README we read earlier that day. The link leads to a plugin directory listing.
- We looked at the solutions in the tables above. The market is wider.
- The facts about the protocol and security were read in specifications, proposals and documentation on the same date. Nothing was run.
- The conclusion applies only to the materials studied and to the date of the review. We may have missed features that they do not describe.
