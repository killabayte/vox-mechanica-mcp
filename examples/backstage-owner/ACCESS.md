# Access card

This card is built by `npm run card` from the contract [`access.json`](access.json) and the description of the supported operation, [`api/operation.md`](api/operation.md). Do not edit it by hand: the check compares it with a fresh build.

```text
Server       payments-catalog
Access       Everyone who starts this configuration
Source       https://catalog.example.org/api/catalog
Credential   BACKSTAGE_TOKEN

Tool         get_service_owner
Description  Find the team that owns a service by its exact name. If the team is
             unavailable, say so and do not guess.
Purpose      Routing incidents of payment services
Services     checkout — The on-call engineers handle checkout incidents
             ledger — The on-call engineers have taken responsibility for ledger
Request      GET /entities/by-name/component/default/{service}
Limits       60 calls in 60 s per process · 5 s · 256 KiB · no redirects
Returns      service, ownerTeam · one matching group in default
Data         Group identifier only · may contain personal data
No request   Invalid input · NOT_ALLOWED · RATE_LIMITED
After GET    OWNER_UNAVAILABLE · SOURCE_UNAVAILABLE
Size limits  Tool definition 2,048 bytes · result 512 bytes
```
