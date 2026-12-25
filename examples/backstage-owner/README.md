# Backstage owner: the decisions of the first scenario

This is the only scenario of the first version, described in section 3 of the [design](../../docs/DESIGN.md): the payments on-call engineers ask which team owns the service `checkout`, and a week later the access is widened to `ledger`.

The directory holds the access decisions of that scenario, written by hand before the skill existed. They are the result that the skill must reach.

| File | What it is |
|---|---|
| [`access.json`](access.json) | The contract of the scenario at access version 2, contract format version 1: `checkout` and `ledger`, each with its reason |
| [`ACCESS.md`](ACCESS.md) | The access card that `npm run card` builds from that contract |

Access version 1 is the same contract without the entry of `ledger`.

The card is kept exactly as it was built, so its link to `api/operation.md` leads nowhere from this directory. That file is [in the template](../../skills/vox-mechanica/template/api/operation.md).

Everything else of the server project is in the [template](../../skills/vox-mechanica/template/README.md) of the skill: the server, the description of the operation, the independent examples and the check. The template holds no decision of an owner. Its `access.json` is an unfilled skeleton, and it has no card.

## Make the project by hand and check it

No model is needed. From the root of this repository:

```sh
project="$(mktemp -d)/payments-catalog"
cp -R skills/vox-mechanica/template "$project"
cp examples/backstage-owner/access.json "$project/access.json"
(cd "$project" && npm ci --ignore-scripts && npm run card && npm run check && npm run check:sensitivity)
cmp "$project/ACCESS.md" examples/backstage-owner/ACCESS.md
```

`npm run card` must write the same bytes as the card of this directory, so `cmp` prints nothing. This is also how a change of the template is checked.
