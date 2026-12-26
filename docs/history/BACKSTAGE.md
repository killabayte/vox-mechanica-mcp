# The check against a real Backstage

> **Historical.** This describes the version before 0.2.0 of the skill, which built one server for one Backstage operation. The present project is in the [README](../../README.md).

**25 December 2026 · Backstage 1.58.0, a new app on the operator's machine · synthetic entities only**

Until now the server was checked only against a mock API. This is the record of issue #10: the unchanged server was started through its production entry point and asked the catalog of a real Backstage. The route, the authorization, the structure of an entity and the owner rule are confirmed. Two synthetic error responses were inaccurate and are corrected. Three limits were found and are written down [at the end](#limits-found).

## What it does not show

- **One version, one start.** Backstage 1.58.0 as `@backstage/create-app` makes it, in the development start of the backend. A production build was not tried. Its error answers may lack the member `stack`.
- **One way of authorization.** A static token for external callers. No JWKS token, no token of a user, no proxy in front of the catalog and no other base path than `/api/catalog`.
- **A default catalog.** No processor or name rule of an organization. Such a catalog can write relations that this one cannot, see [below](#compared-with-the-mock-api).
- **No real data.** Every team, service and person here is invented. Production catalogs and real data of employees are outside this check.
- **Not what the token can do in general.** The refusals of the tables below were observed for the requests named there. They are no guarantee that the token can perform no write at all.
- **No load, and not the limits of 5 seconds and 256 KiB.** Every answer came within 40 ms, and the largest was 1,807 bytes.
- **No model.** The server was called by a program. What a model does with the tool is the subject of the [demonstration](DEMONSTRATION.md).

## How it was run

| | |
|---|---|
| Backstage | 1.58.0, a new app made by `@backstage/create-app` 0.9.5. `@backstage/plugin-catalog-backend` 4.1.0, `@backstage/backend-defaults` 0.20.0, `@backstage/catalog-model` 1.10.4 |
| Where | In a container of the image `node:24-bookworm`, Node.js 24.24.0, because a new app needs Node.js 24 or 26. Port 7007 was open on the machine itself only |
| Start | `yarn workspace backend start`: the backend alone, in its development start, with the embedded PostgreSQL of a new app |
| Settings | [`examples/local-backstage/app-config.local.yaml`](local-backstage/app-config.local.yaml): HTTPS, two static tokens from the environment, and one more catalog location |
| Entities | [`examples/local-backstage/entities.yaml`](local-backstage/entities.yaml): 17 synthetic entities. The example entities of a new app stayed |
| Server | The template of this repository with the server code of commit `6163bbb`, started as `node dist/main.js` |
| Caller | A program with the MCP client of the SDK, 2.6.0, over stdio, on both revisions: 2026-07-28 and 2025-11-25. It is not part of the repository |
| Machine | macOS, Node.js 22.6.0, npm 10.8.2, Docker 20.10.22 |

**The server accepts no `http:` address.** So the local Backstage serves HTTPS with a certificate for `localhost`, signed by a test certificate authority that was made for this run. Node.js trusts that authority only in the processes that get its certificate in `NODE_EXTRA_CA_CERTS`.

**The commands,** in a new empty directory, with `REPO` set to a clone of this repository. They were run as written.

**Use a working directory that only you can open,** for example one made with `mkdir -m 700`. It will hold the key of the test authority and the two tokens, and step 1 makes the key of the certificate readable for every user, so that the user of the container can read it. In this run the working directory was inside a directory that only the operator could open.

```sh
mkdir -p instance/certs instance/catalog

# 1. A test certificate authority and a certificate for localhost, valid for 30 days
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout ca.key -out instance/certs/ca.pem -days 30 -subj "/CN=local test CA" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout instance/certs/localhost.key -out localhost.csr -subj "/CN=localhost"
printf 'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n' > leaf.ext
openssl x509 -req -in localhost.csr -CA instance/certs/ca.pem -CAkey ca.key -CAcreateserial \
  -out instance/certs/localhost.pem -days 30 -extfile leaf.ext
chmod 644 instance/certs/localhost.key

# 2. Two random tokens, in a file that only you can read
(
  umask 077
  {
    printf 'VOX_CATALOG_TOKEN=%s\n' "$(node -p 'require("crypto").randomBytes(24).toString("base64url")')"
    printf 'VOX_OTHER_TOKEN=%s\n' "$(node -p 'require("crypto").randomBytes(24).toString("base64url")')"
    printf 'NODE_EXTRA_CA_CERTS=/instance/certs/ca.pem\n'
  } > backstage.env
)

# 3. The entities and the settings of this repository
cp "$REPO/examples/local-backstage/entities.yaml" instance/catalog/entities.yaml
cp "$REPO/examples/local-backstage/app-config.local.yaml" instance/app-config.local.yaml

# 4. A new Backstage app in a container, with port 7007 open on this machine only
docker run -d --name backstage-local -p 127.0.0.1:7007:7007 \
  -v backstage-local:/work -v "$PWD/instance:/instance:ro" node:24-bookworm sleep infinity
docker exec -u root backstage-local sh -c 'chown node:node /work && corepack enable'
docker exec -u node -w /work backstage-local \
  sh -c 'printf "app\n" | npx --yes @backstage/create-app@0.9.5 --path /work/app'
docker exec -u node -w /work/app backstage-local cp /instance/app-config.local.yaml app-config.local.yaml

# 5. The backend alone, in its development start
docker exec -d -u node -w /work/app --env-file backstage.env backstage-local \
  sh -c 'yarn workspace backend start > /work/backend.log 2>&1'
```

The five steps took a minute and a half, nearly all of it in step 4, which put about 2 GB into the volume. The backend answered nine seconds after step 5. The key of the test authority, `ca.key`, stays outside the directory that the container sees.

**The server project** is a copy of the template with a contract for this run.

```sh
cp -R "$REPO/skills/vox-mechanica/template" server
cd server
node -e '
const fs = require("fs");
const contract = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
contract.upstream.baseUrl = "https://localhost:7007/api/catalog";
contract.tools.get_service_owner.allow = process.argv.slice(2).map((service) => ({
  service,
  reason: "A synthetic entity of the check against a local Backstage",
}));
fs.writeFileSync("access.json", JSON.stringify(contract, null, 2) + "\n");
' "$REPO/examples/backstage-owner/access.json" \
  checkout ledger example-website large-description owner-mixed-case owner-missing-group \
  owner-is-person owner-other-namespace mixed-case-service only-in-staging orders-db no-such-service
npm ci --ignore-scripts
npm run card
```

**The server runs on the machine, not in the container,** so it gets its two variables from the caller that starts it, not from `backstage.env`. The calling program started `node dist/main.js` in the directory `server` with:

- `BACKSTAGE_TOKEN`: the value of `VOX_CATALOG_TOKEN`, read from `backstage.env` in the working directory.
- `NODE_EXTRA_CA_CERTS`: the absolute path of `instance/certs/ca.pem` on the machine. Seen from `server`, that file is `../instance/certs/ca.pem`.

The line `NODE_EXTRA_CA_CERTS=/instance/certs/ca.pem` of `backstage.env` is for the backend alone: `/instance` is where the container sees the directory `instance`, and with this line the backend trusts its own certificate when it calls itself. The path means nothing on the machine.

**The contract of this run is not an access version.** It allows twelve services, one for each case below, and leaves `billing` out. The check of the project, `npm run check`, brings prepared expectations for two lists only, `checkout` alone and `checkout` with `ledger`, and it runs against the mock API. It was not run with this contract. `npm run card` builds the server and writes the card, and it needs no expectations.

**To remove everything:** `docker rm -f backstage-local`, `docker volume rm backstage-local`, and the working directory.

## Authorization

Requests sent with `curl` to `https://localhost:7007`.

| Request | Answer of Backstage |
|---|---|
| The catalog token, `GET /api/catalog/entities/by-name/component/default/checkout` | 200 and the entity |
| No `Authorization` header | 401, `AuthenticationError`, "Missing credentials" |
| A token that is not configured | 401, `AuthenticationError`, "Illegal token" |
| The token that is restricted to the plugin `search`, on the same route | 403, `NotAllowedError` |
| The catalog token on `/api/search/query` | 403, `NotAllowedError` |
| The catalog token, `POST /api/catalog/refresh` | 403, `NotAllowedError` |
| The catalog token over plain HTTP | No answer. The port speaks TLS only |

**A static token that is restricted to the plugin `catalog` and to the permission `catalog.entity.read` is enough for the server.** It is sent as `Authorization: Bearer <token>`, as the server does. Without credentials the route that the server uses answered 401. Other routes were not tried without credentials.

Through the server, a token that is not configured and the token of the other plugin both gave `SOURCE_UNAVAILABLE`, after one request each. Without `NODE_EXTRA_CA_CERTS` the server also answered `SOURCE_UNAVAILABLE`, and Backstage logged no request: the server does not accept the certificate, so it sends nothing. The token appeared neither on stdout nor on stderr of the server, and stderr stayed empty.

## The route

| Path after `/api/catalog/entities/by-name/` | Answer of Backstage |
|---|---|
| `component/default/checkout`, the request of the server | 200. `kind` is `Component`, `metadata.namespace` is `default`, `metadata.name` is `checkout` |
| `Component/default/checkout`, `component/default/CHECKOUT`, `component/default/checkout/` | 200 and the same entity. The catalog compares kind and name without regard to letter case and accepts a trailing slash |
| `component/default/mixed-case-service` | 200 and the entity whose `metadata.name` is `Mixed-Case-Service` |
| `component/default/no-such-service` | 404, `NotFoundError` |
| `component/default/orders-db`, which exists as a Resource only | 404 |
| `component/default/only-in-staging`, which exists in the namespace `staging` only | 404 |

Answers are `application/json; charset=utf-8`. The server allows `gzip` in its request. An answer of 885 bytes came unpacked. An answer of 1,807 bytes came with `Content-Encoding: gzip`, 402 bytes on the wire, and the server read it.

## The structure of an entity

- **An entity has the members `apiVersion`, `kind`, `metadata`, `spec` and `relations`,** and a relation has `type` and `targetRef`. This is the structure of the synthetic responses.
- `metadata` always has `namespace`, `name`, `uid`, `etag` and `annotations`. The catalog adds two annotations of its own, `backstage.io/managed-by-location` and `backstage.io/managed-by-origin-location`.
- **`spec.owner` is the text that the author wrote.** The `ownedBy` relation is derived from it and is always a full reference in lower case: `payments-platform` becomes `group:default/payments-platform`, and `Group:default/Payments-Core` becomes `group:default/payments-core`.
- **An error answer** is `{"error": {"name", "message", "stack"}, "request": {"method", "url"}, "response": {"statusCode"}}`. `request.url` is relative to the plugin: `/entities/by-name/component/default/no-such-service`, without `/api/catalog`. In this development start every error answer had `stack`, the answers 401, 403 and 404 included, and `stack` holds file paths of the installation. The server copies no part of an error answer.

## The owner rule

Through the server. The results were the same on both revisions.

| Service | In the catalog | Result of the tool |
|---|---|---|
| `checkout` | `spec.owner: payments-platform`, relation `ownedBy group:default/payments-platform` | `ownerTeam` `payments-platform` |
| `ledger` | `spec.owner: group:default/ledger-core` | `ownerTeam` `ledger-core` |
| `example-website` | The example entity of a new app. `spec.owner: guests`, relation `ownedBy group:default/guests` | `ownerTeam` `guests` |
| `large-description` | The answer comes compressed | `ownerTeam` `payments-platform` |
| `owner-mixed-case` | `spec.owner: Group:default/Payments-Core`. The group's `metadata.name` is `Payments-Core`. Relation `ownedBy group:default/payments-core` | `ownerTeam` `payments-core` |
| `owner-missing-group` | `spec.owner: group:default/no-such-group`. The catalog holds no such group and writes the relation all the same | `ownerTeam` `no-such-group` |
| `owner-is-person` | Relation `ownedBy user:default/example-person` | `OWNER_UNAVAILABLE` |
| `owner-other-namespace` | Relation `ownedBy group:finance/treasury` | `OWNER_UNAVAILABLE` |
| `mixed-case-service` | The catalog returns the entity named `Mixed-Case-Service` | `OWNER_UNAVAILABLE`: the name is not the requested one |
| `only-in-staging`, `orders-db`, `no-such-service` | 404 | `OWNER_UNAVAILABLE` |
| `billing` | Exists and is owned by `payments-platform`. Not in the allow list of the contract | `NOT_ALLOWED` |

**One request for each admitted call, and none for `billing`.** Backstage logs every request it receives. For the run above it logged 24: one for each of the twelve allowed services on each of the two revisions. It logged no request of the server for `billing`.

Two direct requests with the catalog token confirm what the table says about the catalog. `GET …/by-name/group/default/no-such-group` answers 404, so the group that `owner-missing-group` names does not exist. `GET …/by-name/component/default/billing` answers 200, so the server refuses a service that the catalog holds.

The largest result of the tool was 311 bytes on revision 2026-07-28 and 194 bytes on revision 2025-11-25. The limit is 512.

## Compared with the mock API

**The same as observed.** The route, the `Authorization` header, the members of an entity and of a relation, the form of a relation target, the answers 200 and 404, and the members of an error answer.

**Corrected in the synthetic responses.**

- `request.url` of an error answer is relative to the plugin. `responses/error.404.json` and `responses/error.500.json` wrote it with `/api/catalog`. Both are corrected. A real answer 500 was not observed: its correction is an inference from the answers 401, 403 and 404, which share one form.
- `responses/error.404.json` now has `stack`, as a real answer 404 of a development start has. `responses/error.500.json` already had it.

The expectations of the check did not change: the server decides by the status and copies nothing of an error answer.

**Different on purpose, and kept.**

- In selected synthetic responses `spec.owner` names another group than the `ownedBy` relation, to establish which of the two the server reads. `checkout.one-group.json` is one of them. `ledger.one-group.json` is not: there the two agree. In the Component entities returned during this run, the `ownedBy` relation identified the owner named by `spec.owner`, after normalization.
- Markers are planted in fields of the synthetic responses that the server must not return. Not every such field of every response holds one.

**Not observed, and not to be expected from a default catalog.** The entity model of Backstage leaves no room for these cases, as its documentation describes it. This run did not try to make the catalog accept them. The synthetic examples stay as protection against catalogs that have processors or rules of their own.

- Several `ownedBy` relations, and a component without one. The descriptor format gives a Component one required `spec.owner`, and the relation is derived from it.
- A relation target written with upper-case letters. In the one case that was tried, the catalog wrote it in lower case although the author had not.
- A group name outside the default name rule of Backstage.

**Not exercised.** The following cases were outside this integration run. The independent acceptance examples cover redirects and HTTP 500 responses. They do not cover the 5-second deadline or the 256 KiB limit.

- A redirect.
- An answer 500, or any HTTP error other than 401, 403 and 404.
- An answer over the size limit of 256 KiB, and an answer later than 5 seconds.
- A connection that fails after the request was sent.

## Limits found

The server code is unchanged. Each of the three is either a refusal or a faithful copy of what the catalog says. A change of the owner rule would be a new decision.

- **`ownerTeam` names the target of an ownership relation. It does not establish that the group exists.** The catalog writes the relation from `spec.owner` whether or not it holds such a group, and the server makes one request and does not ask for the group. `owner-missing-group` was answered with `ownerTeam` `no-such-group`.
- **`ownerTeam` is the group name in lower case,** as the catalog writes references. A group that is shown as `Payments-Core` is returned as `payments-core`.
- **A component whose name in the catalog has an upper-case letter is refused** with `OWNER_UNAVAILABLE`. The tool accepts lower case only, the catalog finds the entity without regard to letter case, and the owner rule requires the exact name.
