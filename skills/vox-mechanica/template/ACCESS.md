# Access of `my-mcp-server`

Built by `npm run card` from the files in `src/tools/`. Do not edit it by hand: the check compares it with a fresh build.

**For every tool.** Reading only. One HTTPS request for a call, no redirects and no retries, 5 seconds at most. 60 calls in 60 seconds for the whole server. An input that is not valid or not allowed causes no request. Only the fields under "Agent receives" leave the server. Everyone who starts the server gets this access.

## `get_service_owner`

Find the team that owns a service in the Backstage catalog, by the exact name of the service.

| | |
|---|---|
| **Reads** | `GET https://catalog.example.org/api/catalog/entities/by-name/component/default/{service}` |
| **Allowed** | `service` = `checkout`<br>`service` = `ledger` |
| **Agent sends** | `service`: text up to 63, pattern `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$` |
| **Agent receives** | `service`: text up to 63, pattern `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`; `ownerTeam`: text up to 63, pattern `^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$` |
| **Token** | From `BACKSTAGE_TOKEN` in the header `Authorization`, sent only to this address |
| **Size limits** | Answer of the API 256 KiB, result for the agent 4 KiB |

## `latest_release`

Find the tag of the latest published release of a GitHub repository.

| | |
|---|---|
| **Reads** | `GET https://api.github.com/repos/{owner}/{repo}/releases/latest` |
| **Header Accept** | `application/vnd.github+json` |
| **Header X-GitHub-Api-Version** | `2026-03-10` |
| **Allowed** | `owner` = `cli` and `repo` = `cli`<br>`owner` = `astral-sh` and `repo` = `uv` |
| **Agent sends** | `owner`: text up to 100, pattern `^[A-Za-z0-9][A-Za-z0-9._-]*$`; `repo`: text up to 100, pattern `^[A-Za-z0-9][A-Za-z0-9._-]*$` |
| **Agent receives** | `repository`: text up to 201; `tag`: text up to 128, pattern `^[A-Za-z0-9][A-Za-z0-9._+\/-]*$` |
| **Token** | None is sent |
| **Size limits** | Answer of the API 256 KiB, result for the agent 4 KiB |
