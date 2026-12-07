# Token Verification
Verifies a Toto token and returns its claims.

API Keys (tokens with `type: "apikey"`, see [api-keys](api-keys.md)) share the signing key and `authProvider: "toto"`, but are **not** user tokens: `POST /auth/verify` returns `{ "valid": false }` for them. API Keys are verified locally by totoms.

This document describes how the feature behaves **today**.

## Purpose
Checks that a Toto token is genuine and still valid, and tells the caller who the token was issued to.

It is called by:
- **Toto microservices**, through the `totoms` custom auth verifier. The endpoint is read from the `toto-auth-endpoint` secret.
- **Toto frontends**.

Because every Toto microservice and frontend depends on this endpoint, a change to its response or error handling can break consumers.

## Flow
1. The client calls `POST /auth/verify` with the Toto token in the `Authorization: Bearer <token>` header.
2. The Bearer token is extracted from the `Authorization` header (`src/util/TokenExtract.ts`). If the header is missing or has no `Bearer`, no token is extracted (see [Known issues](#known-issues)).
3. The token's signature and expiry are verified with the `jwt-signing-key` secret (`src/util/JWTToken.ts`).
4. If the token is an API Key (`type: "apikey"`), `{ "valid": false }` is returned.
5. Otherwise the claims are returned: `{ valid: true, email, user, authProvider, exp, iat }`.

Code: `src/dlg/VerifyToken.ts` (entry point), `src/util/JWTToken.ts` (verification).

## Rules
- The response of a valid user token contains these fields:

| Field | Value |
| ----- | ----- |
| `valid` | `true` |
| `email` | The user's email (same value as `user`) |
| `user` | The user's email |
| `authProvider` | The auth provider of the token (`"toto"`) |
| `exp` | Expiration time (seconds since epoch) |
| `iat` | Issued-at time (seconds since epoch) |

- The signature is verified as **HS256** (the `jsonwebtoken` default) with the `jwt-signing-key` secret.
- An **expired** token is not valid.
- An **API Key** (`type: "apikey"`) is not valid on this endpoint: it returns `{ "valid": false }`.

## Dependencies
- The `jwt-signing-key` secret. It **must be the same key** that [Token Exchange](token-exchange.md) uses to sign tokens. Otherwise tokens issued by Token Exchange fail verification.

## Known issues
See [#3, item 3](https://github.com/nicolasances/toto-ms-auth/issues/3): an invalid or expired token, or a missing header, returns `500` instead of `{ "valid": false }`.

## Links
- [`POST /auth/verify`](../interfaces/api-endpoints.md#post-authverify): request and response.
- [Token Exchange](token-exchange.md): issues the tokens this feature verifies.
- [API Keys](api-keys.md): why API Keys are not valid here.
