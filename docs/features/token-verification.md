# Token Verification
Verifies a Toto token and returns its claims.

This document describes how the feature behaves **today**.

## Purpose
Checks that a Toto token (issued by [Token Exchange](./token-exchange.md)) is genuine and not expired, and returns the claims it carries, so the caller knows which user it belongs to.

It is called through `POST /auth/verify` by:
- **Toto microservices**, through the custom auth verifier of `totoms`. The endpoint is read from the `toto-auth-endpoint` secret.
- **Toto frontends**.

## Flow
1. The caller calls `POST /auth/verify` with the Toto token in the `Authorization: Bearer <token>` header.
2. The Bearer token is extracted from the `Authorization` header (`src/util/TokenExtract.ts`). If the header is missing or has no `Bearer`, no token is extracted (see [Known issues](#known-issues)).
3. The token's signature and expiry are verified with the `jwt-signing-key` secret (`src/util/JWTToken.ts`).
4. If the token is verified, its claims are returned.

Code: `src/dlg/VerifyToken.ts` (entry point), `src/util/JWTToken.ts` (verification).

## Rules
- The signature is checked as **HS256** (the `jsonwebtoken` default) with the `jwt-signing-key` secret.
- An **expired** token isn't valid.
- On success the response contains these fields:

| Field | Value |
| ----- | ----- |
| `valid` | `true` |
| `email` | The user's email (same value as `user`) |
| `user` | The user's email |
| `authProvider` | The auth provider that issued the token (`"toto"`) |
| `exp` | Expiration time (seconds since epoch) |
| `iat` | Issued-at time (seconds since epoch) |

## Dependencies
- **Secret** `jwt-signing-key` (GCP Secret Manager, read at startup). It must be **the same key** [Token Exchange](./token-exchange.md) signs tokens with, and the claims must match what it issues, otherwise every token fails verification.

## Known issues
Tracked in [#3](https://github.com/nicolasances/toto-ms-auth/issues/3):
- An invalid or expired token, or a missing `Authorization` header, returns 500 instead of `{ "valid": false }` (#3, item 3)

## Links
- Request and response: [`POST /auth/verify`](../interfaces/api-endpoints.md#post-authverify)
- [Token Exchange](./token-exchange.md)
