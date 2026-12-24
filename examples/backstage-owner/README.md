# Backstage owner: the first example

This is the only scenario of the first version, described in section 3 of the [design](../../docs/DESIGN.md): the payments on-call engineers ask which team owns the service `checkout`, and a week later the access is widened to `ledger`.

**Status.** The directory holds the acceptance data only. There is no server and no check yet: they are issues #3 and #4. The data was written first so that the expectations do not follow the implementation.

## What is here

| Path | What it is |
|---|---|
| [`api/backstage-catalog.openapi.yaml`](api/backstage-catalog.openapi.yaml) | The saved part of the Backstage catalog API: the operation `GetEntityByName` and what it refers to |
| [`api/operation.md`](api/operation.md) | The description of the supported operation: the request, the owner rule, the accepted group names, the refusals, and the sources |
| [`api/NOTICE`](api/NOTICE) | The attribution for the saved part of the Backstage API |
| [`tests/acceptance/`](tests/acceptance/README.md) | The independent examples: inputs, mock API responses, expected results and expected requests for both access versions |

## The two access versions

| Version | Allowed services | Why |
|---|---|---|
| 1 | `checkout` | The on-call engineers handle checkout incidents |
| 2 | `checkout`, `ledger` | A developer asks to add `ledger` a week later |

The tool, its input and its output are the same in both versions. Only the list of allowed services differs.

## What the data needs

Nothing: no network, no secrets, no installed program. Every address in it is fictitious, and the token is a marker, not a credential.
