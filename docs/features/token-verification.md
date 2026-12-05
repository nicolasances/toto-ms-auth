# Token Verification
Verifies a Toto token and returns its claims.

API Keys (tokens with `type: "apikey"`, see [api-keys](api-keys.md)) share the signing key and `authProvider: "toto"`, but are **not** user tokens: `POST /auth/verify` returns `{ "valid": false }` for them. API Keys are verified locally by totoms.
