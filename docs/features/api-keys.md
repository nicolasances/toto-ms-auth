# API Keys
Issues **scoped API Keys** on demand, for service-to-service integrations and personal scripts/agents, so that they do not need all-powerful credentials (user tokens or the unscoped `toto-service` token).

API Keys are JWTs signed with the shared Toto signing key (`jwt-signing-key`, HS256) and `authProvider: "toto"`. They are **verified and enforced locally by totoms** (see [toto-microservice-sdk#12](https://github.com/nicolasances/toto-microservice-sdk/issues/12)), not by this service. This service only **issues** them. The key is returned **once** and is **never stored** (no database).

## Issuing: `POST /auth/apikeys`
Authenticated with `Authorization: Bearer <Toto user token>`. See [API Endpoints](../interfaces/api-endpoints.md#post-authapikeys).

Request body:
```json
{ "keyType": "user" | "service", "name": "gale-agent", "scopes": ["expenses:read"], "expiresInDays": 30 }
```

Response:
```json
{ "apiKey": "<jwt>", "id": "<jti>", "keyType": "user", "sub": "...", "scopes": ["expenses:read"], "exp": 1796342400 }
```

> **Status code:** the issue asks for `201`. `totoms` always answers `200` on success, so the endpoint answers `200` until the SDK supports custom success codes.

## Who can issue keys
Only **Toto user tokens** of an allowlisted user:

| Caller | Result |
| ------ | ------ |
| Missing, invalid or expired token | `401` |
| Token with `type: "apikey"` (keys cannot mint keys) | `403` |
| Token with `user: "toto-service"` | `403` |
| User not in the allowlist | `403` |

### The allowlist: secret `apikey-issuers`
A GCP secret holding a **JSON array of emails** (double quotes!):
```json
["alice@example.com", "bob@example.com"]
```
- Loaded **at startup**: a change needs a restart / redeploy.
- **Validated at startup**: if missing, not valid JSON (e.g. Python-style `['a@b.com']`), not an array of strings, or containing an entry that is not a plausible email, **startup fails** with an explanatory error.
- `[]` is allowed: nobody can issue keys (every request is `403`). Use it to disable the feature without a code change.
- Entries and the token's `user` are trimmed and compared **case-insensitively**. Exact emails only: no wildcards or domains.

## Key types
**User key** - represents the issuing user, restricted to the given scopes:
```json
{ "authProvider": "toto", "type": "apikey", "keyType": "user", "sub": "<issuer email>", "name": "<label>", "jti": "<uuid>", "scopes": [...], "iat": ..., "exp": ... }
```

**Service key** - represents a service account only, not bound to any user:
```json
{ "authProvider": "toto", "type": "apikey", "keyType": "service", "sub": "<name>", "issuedBy": "<issuer email>", "jti": "<uuid>", "scopes": [...], "iat": ..., "exp": ... }
```

## Validation rules (`400` otherwise)
- `keyType`: required, `user` or `service`.
- `name`: required, lowercase kebab-case, max 64 chars. A label for user keys; the service account name (free-form, no registry) for service keys.
- `scopes`: required, non-empty; each must match `^[a-z0-9-]+:[a-z0-9-]+$`; duplicates are removed; no wildcards. Format check only, there is no scope catalog.
- `expiresInDays`: optional positive integer, default **30**, max **90**. Above the max or invalid is a `400` (no silent capping).

## Audit log
Every issued key is logged (`jti`, `keyType`, `sub`, issuer, `scopes`, `exp`). The key itself is **never** logged.

## Verification
`POST /auth/verify` returns `valid: false` for API Keys. See [Token Verification](./token-verification.md).

## Out of scope
Revocation / listing of keys, a service account registry, a scope catalog, per-issuer scope permissions, non-expiring keys or keys longer than 90 days, asymmetric signing.

**Code:** [`src/dlg/PostApiKey.ts`](../../src/dlg/PostApiKey.ts), [`src/util/GenerateApiKey.ts`](../../src/util/GenerateApiKey.ts), [`src/Config.ts`](../../src/Config.ts)
