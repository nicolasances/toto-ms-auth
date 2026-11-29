# Token Verification

Verifies a Toto token and returns its claims.

## Purpose

`POST /auth/verify` checks a Toto token presented by a caller and reports whether it is valid, together with the claims it carries. It is used by Toto microservices through the `totoms` custom auth verifier (configured with the `toto-auth-endpoint` secret) and by the Toto frontends. The tokens it verifies are issued by [Token Exchange](token-exchange.md).

This page describes how the code behaves today; it does not define a new contract.

## Flow

1. The request's `Authorization` header is parsed and the bearer token is extracted by `extractTokenFromHeader` (`src/util/TokenExtract.ts`).
2. `verifyAndDecode` (`src/util/JWTToken.ts`) verifies the token with the configured `jwt-signing-key` using `jsonwebtoken.verify`. The signature and the expiry are checked.
3. If verification succeeds, the endpoint returns the verification result plus the token's claims. If verification throws, the request does not produce a `{ "valid": false }` response (see [Known issues](#known-issues)).

## Rules

- The success response contains `valid: true` and the fields `email` and `user` (both carry the same value, the user's email), `authProvider`, `exp` and `iat` (seconds since epoch).
- The token is signed with HS256 and verified with the `jwt-signing-key` secret.
- An expired token is not accepted: `jwt.verify` rejects it, so the response is not a valid verification result.
- The endpoint itself requires no authentication; the token is the only input.

## Dependencies

- `jwt-signing-key`: the secret used to verify the signature. It must be the same key that [Token Exchange](token-exchange.md) uses to sign tokens, otherwise every verification fails.

## Known issues

An invalid or expired token, or a missing `Authorization` header, currently results in a 500 response instead of `{ "valid": false }`. See [issue #3](https://github.com/nicolasances/toto-ms-auth/issues/3). This document records the current behaviour and does not change it.

## Links

- [POST /auth/verify — request and response](../interfaces/api-endpoints.md#post-authverify)
- [Token Exchange](token-exchange.md) — issues the tokens verified here
