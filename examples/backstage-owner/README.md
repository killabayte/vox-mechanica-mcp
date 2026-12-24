# Backstage owner: the first example

This is the only scenario of the first version, described in section 3 of the [design](../../docs/DESIGN.md): the payments on-call engineers ask which team owns the service `checkout`, and a week later the access is widened to `ledger`.

**Status.** The directory holds the acceptance data and a minimal server with the first access version. The check that runs the acceptance data against the server is issue #4 and is not in the repository yet. The access card, the template and the skill come after it. The acceptance data was written first so that the expectations do not follow the implementation.

## What is here

| Path | What it is |
|---|---|
| [`access.json`](access.json) | The contract: the access decisions of version 1 |
| [`src/`](src) | The server: the contract validator, the tool with the rate limit and the allow list, the one request and the owner rule |
| `package.json`, `package-lock.json`, `tsconfig.json` | The exact dependency versions and the build settings |
| [`api/backstage-catalog.openapi.yaml`](api/backstage-catalog.openapi.yaml) | The saved part of the Backstage catalog API: the operation `GetEntityByName` and what it refers to |
| [`api/operation.md`](api/operation.md) | The description of the supported operation: the request, the owner rule, the accepted group names, the refusals, and the sources |
| [`api/NOTICE`](api/NOTICE) | The attribution for the saved part of the Backstage API |
| [`tests/acceptance/`](tests/acceptance/README.md) | The independent examples: inputs, mock API responses, expected results and expected requests for both access versions |

## The two access versions

| Version | Allowed services | Why |
|---|---|---|
| 1 | `checkout` | The on-call engineers handle checkout incidents |
| 2 | `checkout`, `ledger` | A developer asks to add `ledger` a week later |

The tool, its input and its output are the same in both versions. Only the list of allowed services differs. `access.json` is version 1.

## Build and start

The server was built and run with Node.js 22.6.0 and npm 10.8.2 on macOS. No other version was tried.

1. **Review the address.** The token is sent to `upstream.baseUrl` of `access.json`. The address in this example is fictitious. Replace it with the address of your catalog.
2. **Build.**

   ```sh
   npm ci --ignore-scripts
   npm run build
   ```

3. **Start.** Supply the token in the environment variable `BACKSTAGE_TOKEN` of the process and run:

   ```sh
   node dist/main.js
   ```

- **The server speaks MCP over stdio.** An MCP host starts it as a child process with the command `node dist/main.js` and the variable `BACKSTAGE_TOKEN`. Start `node` directly: standard output carries only the protocol, and a wrapper such as an npm script writes its own lines there.
- **Use a dedicated read-only token** of the catalog. The server cannot verify what a token is allowed to do.
- **Everyone who starts the server with this configuration gets the same access.** The server does not check who is asking.

## When the server does not start

The server writes the reason to standard error and exits with code 1 before it serves a call:

- `BACKSTAGE_TOKEN` is not set, is empty, begins or ends with white space, or cannot be sent in a header.
- `access.json` is not valid JSON, has an unknown field or lacks a field.
- `upstream.baseUrl` is not an HTTPS address written exactly as it is used: no credentials, no query, no fragment, no trailing slash.
- `upstream.tokenEnv` is not `BACKSTAGE_TOKEN`.
- `server` is not 1 to 32 characters of lower-case Latin letters, digits and hyphens, or it begins or ends with a hyphen.
- `description` is not one line of 1 to 160 printable ASCII characters.
- The tool, the operation, the output fields or the refusal codes differ from the supported operation.
- A service in `allow` is not a name that the tool accepts, is listed twice or has no reason.
- `purpose`, a `reason` or `source.file` is empty or is not one line of text.

## Limits that need no setting

| Limit | Value |
|---|---|
| Valid calls admitted | 60 in any 60 seconds for each process |
| API requests for one call | At most one, on a connection of its own. Nothing is repeated, and no redirect is followed |
| Time for the request and its response | 5 seconds |
| Decoded response data | 256 KiB |
| Encoding of the response | None or gzip. A response in another encoding is refused |
| Structured content of a valid tool call | `service` and `ownerTeam`, or one of four refusal codes |

Invalid arguments receive a fixed validation error of the SDK without structured content.

## What the acceptance data needs

Nothing: no network, no secrets, no installed program. Every address in it is fictitious, and the token is a marker, not a credential.
