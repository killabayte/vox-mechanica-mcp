# Access of `my-mcp-server`

Built by `npm run card` from the files in `src/tools/`. Do not edit it by hand: the check compares it with a fresh build.

**For every tool.** One HTTPS request or one start of a local program for a call, no redirects and no retries. 60 calls in 60 seconds for the whole server. An input that is not valid or not allowed causes neither. Of the answer from the API or the program the agent gets only the fields under "Agent receives". Everyone who starts the server gets this access.

**Local programs** run with the rights of the person who starts the server. The core fixes which program starts and with which arguments. What the program then does, and which settings of yours it reads, is up to the program.

**Changes** are made by the tools with a row "Changes". The other tools for an API only read, with GET.

## `create_issue`

Open an issue in the repository of the team. The person confirms every issue before it is sent.

| | |
|---|---|
| **Changes** | `POST https://api.github.invalid/repos/{owner}/{repo}/issues` |
| **Sends** | `{"title":"{title}","body":"{description}"}` |
| **Header Accept** | `application/vnd.github+json` |
| **Header X-GitHub-Api-Version** | `2026-03-10` |
| **Token** | From `GITHUB_TOKEN` in the header `Authorization`, sent only to this address |
| **Confirmation** | The server asks for confirmation before every change. It sends the request only after an affirmative answer. Your agent or a hook can answer without showing you the form. At most 2 questions in 60 seconds, each valid for 5 minutes and for one request |
| **Allowed** | `owner` = `your-account` and `repo` = `your-repository` |
| **Agent sends** | `owner`: text up to 100, pattern `^[A-Za-z0-9][A-Za-z0-9._-]*$`; `repo`: text up to 100, pattern `^[A-Za-z0-9][A-Za-z0-9._-]*$`; `title`: text up to 200, minLength `1`; `description` (optional): text up to 1500 |
| **Agent receives** | `repository`: text up to 201; `number`: integer, exclusiveMinimum `0` |
| **Limits** | 5 seconds, answer 256 KiB, result for the agent 4 KiB |

## `free_disk_space`

Find out how much space is free on a disk of this computer, by its mount point, for example /.

| | |
|---|---|
| **Runs** | `df -Pk {path}` |
| **In the folder** | `/` |
| **Variables** | `LC_ALL=C`, `PATH`, `HOME`, `USER`, `TMPDIR` |
| **Token** | None is passed on |
| **Allowed** | `path` = `/` |
| **Agent sends** | `path`: text up to 200, pattern `^\/[A-Za-z0-9._\/ -]*$` |
| **Agent receives** | `path`: text up to 200, pattern `^\/[A-Za-z0-9._\/ -]*$`; `freeGiB`: number, minimum `0` |
| **Limits** | 5 seconds, answer 256 KiB, result for the agent 4 KiB |

## `get_service_owner`

Find the team that owns a service in the Backstage catalog, by the exact name of the service.

| | |
|---|---|
| **Reads** | `GET https://catalog.example.org/api/catalog/entities/by-name/component/default/{service}` |
| **Token** | From `BACKSTAGE_TOKEN` in the header `Authorization`, sent only to this address |
| **Allowed** | `service` = `checkout`<br>`service` = `ledger` |
| **Agent sends** | `service`: text up to 63, pattern `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$` |
| **Agent receives** | `service`: text up to 63, pattern `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`; `ownerTeam`: text up to 63, pattern `^[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$` |
| **Limits** | 5 seconds, answer 256 KiB, result for the agent 4 KiB |

## `latest_release`

Find the tag of the latest published release of a GitHub repository.

| | |
|---|---|
| **Reads** | `GET https://api.github.com/repos/{owner}/{repo}/releases/latest` |
| **Header Accept** | `application/vnd.github+json` |
| **Header X-GitHub-Api-Version** | `2026-03-10` |
| **Token** | None is sent |
| **Allowed** | `owner` = `cli` and `repo` = `cli`<br>`owner` = `astral-sh` and `repo` = `uv` |
| **Agent sends** | `owner`: text up to 100, pattern `^[A-Za-z0-9][A-Za-z0-9._-]*$`; `repo`: text up to 100, pattern `^[A-Za-z0-9][A-Za-z0-9._-]*$` |
| **Agent receives** | `repository`: text up to 201; `tag`: text up to 128, pattern `^[A-Za-z0-9][A-Za-z0-9._+\/-]*$` |
| **Limits** | 5 seconds, answer 256 KiB, result for the agent 4 KiB |
