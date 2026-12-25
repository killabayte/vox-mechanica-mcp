# The supported operation: `GetEntityByName`

This is the description of the only operation that the first version supports. It says what the server asks the Backstage catalog, how it decides which team owns a service, and when it refuses. The template implements it; the contract `access.json` cannot change it.

## Sources

Everything below was read at one revision of Backstage, `81c54594726c`, committed on 20 December 2026.

| What | Where |
|---|---|
| The operation and the entity schema | [`openapi.yaml`, lines 982 to 1005](https://github.com/backstage/backstage/blob/81c54594726cdec0c36e62398a5de95fc853e1dc/plugins/catalog-backend/src/schema/openapi.yaml#L982-L1005). The needed part is saved next to this file as [`backstage-catalog.openapi.yaml`](backstage-catalog.openapi.yaml) |
| The `ownedBy` relation | [Well-known relations](https://github.com/backstage/backstage/blob/81c54594726cdec0c36e62398a5de95fc853e1dc/docs/features/software-catalog/well-known-relations.md#ownedby-and-ownerof) |
| The form of a relation in an API response | [Descriptor format, relations](https://github.com/backstage/backstage/blob/81c54594726cdec0c36e62398a5de95fc853e1dc/docs/features/software-catalog/descriptor-format.md#common-to-all-kinds-relations) |
| The rule for entity names | [Descriptor format, `name`](https://github.com/backstage/backstage/blob/81c54594726cdec0c36e62398a5de95fc853e1dc/docs/features/software-catalog/descriptor-format.md#name-required) |
| The form of an entity reference | [Entity references](https://github.com/backstage/backstage/blob/81c54594726cdec0c36e62398a5de95fc853e1dc/docs/features/software-catalog/references.md#string-references) |

The request and the owner rule were also run against a real Backstage, version 1.58.0, with synthetic entities. The [record](https://github.com/killabayte/vox-mechanica-mcp/blob/main/docs/BACKSTAGE.md) says what was observed and what was not.

## The request

```text
GET {baseUrl}/entities/by-name/component/default/{service}
Authorization: Bearer <token from BACKSTAGE_TOKEN>
```

- The kind `component` and the namespace `default` are fixed. The agent chooses neither.
- `service` is the validated input: 1 to 63 characters, lower-case Latin letters, digits and hyphens, not beginning or ending with a hyphen. It is passed as one encoded path segment.
- There is no query string and no request body.
- Invalid arguments are rejected before rate limiting. The rate limit is applied before the allow list, and admitted calls outside the allow list count towards the limit. Invalid, rate-limited and disallowed calls cause no API request. Each admitted and allowed call makes one HTTPS request. The token is sent only to the reviewed destination. No redirects are followed and nothing is retried. The request stops after 5 seconds or 256 KiB of decoded response data.

## What Backstage says about the owner

- An entity read from the API has a list `relations`. Each relation has a `type` and a `targetRef`, a full entity reference of the form `<kind>:<namespace>/<name>`, for example `group:default/dev.infra`.
- The relation `ownedBy` points to the owner, which is usually a group or a user. So the owner of a service can be a person.
- Senders of entity references are asked to write them in lower case.
- By default an entity name has 1 to 63 characters and consists of runs of `[a-z0-9A-Z]` that may be separated by one of `-`, `_` and `.`. An organization can configure a different rule.

## The owner rule

1. **Entity match.** The response must have `kind` equal to `Component`, `metadata.namespace` equal to `default` and `metadata.name` equal to the validated service name.
2. **One owner.** The entity must have exactly one relation of the type `ownedBy`. The field `spec.owner` is not used.
3. **A group in `default`.** The `targetRef` of that relation must be `group:default/<name>`, with the prefix `group:default/` written exactly so.
4. **The group name.** `<name>` must have 1 to 63 characters and match `[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*` in full. Then `ownerTeam` is `<name>`.

If any of the four does not hold, the answer is the refusal `OWNER_UNAVAILABLE`. No part of the entity is returned.

**The accepted subset of group names.** The rule of step 4 is the same set of names as the default rule of Backstage quoted above. A catalog that was configured with a wider rule can hold group names outside this set. For such a group the server answers `OWNER_UNAVAILABLE`. A name that passes the rule is still untrusted data: its form says nothing about its meaning, and it can contain personal data.

**The prefix is compared exactly.** Backstage asks senders to write references in lower case, and its own example is `group:default/dev.infra`. A reference written as `Group:default/...` is refused. Backstage 1.58.0 sent none: it wrote the target of the relation in lower case also when the author of the entity wrote `Group:default/Payments-Core`.

**What a result does not say.** Observed with Backstage 1.58.0, see the [record](https://github.com/killabayte/vox-mechanica-mcp/blob/main/docs/BACKSTAGE.md):

- **`ownerTeam` names the target of an ownership relation. It does not establish that the group exists.** The catalog writes the relation from the owner that the entity names, whether or not it holds such a group. The server makes one request and does not ask for the group.
- `ownerTeam` is the group name in lower case, as the catalog writes references. A group that is shown as `Payments-Core` is returned as `payments-core`.
- The catalog finds an entity without regard to letter case. A component whose name has an upper-case letter is returned for the request in lower case, and step 1 then refuses it with `OWNER_UNAVAILABLE`.

## The result and the refusals

| Outcome | When | API requests |
|---|---|---|
| `service` and `ownerTeam` | The four steps of the owner rule hold | One |
| `RATE_LIMITED` | The process has admitted 60 valid calls in the last 60 seconds | None |
| `NOT_ALLOWED` | The service is not in the `allow` list of the contract | None |
| `OWNER_UNAVAILABLE` | Response 404, or a step of the owner rule does not hold | One |
| `SOURCE_UNAVAILABLE` | A connection error, a redirect, the time or size limit exceeded, a response that cannot be processed, or an HTTP error other than 404 | One attempt |

`service` in the result is the validated input, and `ownerTeam` is the validated group name. Messages of the API are never copied into a result, an error or a log.

## The rows of the access card

The access card [`ACCESS.md`](../ACCESS.md) takes the four rows of the block below from this file, word for word. `npm run card` reads them and never changes this file.

```text card-rows
Request      GET /entities/by-name/component/default/{service}
Limits       60 calls in 60 s per process · 5 s · 256 KiB · no redirects
Returns      service, ownerTeam · one matching group in default
Data         Group identifier only · may contain personal data
```

No card is built, and the check fails, when this file does not hold exactly one such block with exactly these four rows, or when the request or a number of the row `Limits` is not the one of the server code. The rest of this file is explanation, and no program compares it with anything.
