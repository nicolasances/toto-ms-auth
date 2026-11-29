# Token Exchange
Exchanges a Google ID token for a Toto token (a JWT signed by Toto, valid for 3 months).

This document describes how the feature behaves **today**.

## Purpose
Toto apps (e.g. Toto Money web) sign the user in with Google and get a Google ID token. They call `GET /auth/token` to swap it for a **Toto token**, which they then use to call the other Toto microservices.

## Flow
1. The client calls `GET /auth/token` with the Google ID token in the `Authorization: Bearer <token>` header (and optionally an `x-client` header).
2. The Bearer token is extracted from the `Authorization` header (`src/util/TokenExtract.ts`). If the header is missing or has no `Bearer`, no token is extracted (see [Known issues](#known-issues)).
3. The Google client ID (the **audience**) is selected from the `x-client` header (see [Rules](#rules)).
4. The Google ID token is verified with Google, against that audience (`src/util/VerifyGoogleToken.ts`).
5. If the token is valid, the user's **email** is taken from the verified token payload.
6. A Toto JWT is signed for that email (`src/util/GenerateTotoJWTToken.ts`) and returned as `{ token }`.

Code: `src/dlg/GetTotoToken.ts` (entry point), `src/util/TokenSwap.ts` (orchestration).

## Rules

### Client selection (`x-client`)
| `x-client` | Audience (Google client ID secret) |
| ---------- | ---------------------------------- |
| `totoMoneyWeb` | `client-id-google-toto-money-web` |
| `totoMoneyiOS` | `client-id-google-toto-money-ios` (iOS app, not used anymore) |
| missing | `anyClient`: the Toto Money web client ID |

An unknown `x-client` value is a known issue (see below).

### Toto token
- Valid for **3 months** (`exp` is computed in the `Europe/Rome` timezone).
- Signed with **HS256** (the `jsonwebtoken` default) using the `jwt-signing-key` secret.
- Claims:

| Claim | Value |
| ----- | ----- |
| `user` | The user's email, from the Google token |
| `authProvider` | `"toto"` |
| `exp` | Expiration time (now + 3 months) |
| `iat` | Issued-at time, added by `jsonwebtoken` |

The signing key and claims must stay consistent with what [Token Verification](./token-verification.md) expects, since verification checks the tokens issued here.

## Dependencies
- **Secrets** (GCP Secret Manager, read at startup; startup fails if one is missing):
  - `jwt-signing-key`
  - `client-id-google-toto-money-web`
  - `client-id-google-toto-money-ios`
- **Google token verification**: the [`google-auth-library`](https://www.npmjs.com/package/google-auth-library) `OAuth2Client.verifyIdToken`, which calls Google.

## Known issues
Tracked in [#3](https://github.com/nicolasances/toto-ms-auth/issues/3):
- Invalid Google token returns HTTP 200 with a failure object (#3, item 1)
- Missing or malformed `Authorization` header returns 500 (#3, item 2)
- Unknown `x-client` passes all client IDs as audience (#3, item 5)

## Links
- Request and response: [`GET /auth/token`](../interfaces/api-endpoints.md#get-authtoken)
- [Token Verification](./token-verification.md)
