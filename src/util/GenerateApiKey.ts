import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { AUTH_PROVIDERS } from 'totoms';

/**
 * Generates an API Key: a scoped JWT, signed with the Toto signing key.
 *
 * Rules:
 * - the key is signed with HS256 (jsonwebtoken default)
 * - a "user" key acts for the issuer: sub = issuer email, name = label
 * - a "service" key acts for a service account: sub = service name, issuedBy = issuer email. It is not bound to any user.
 * - every key has a unique id (jti)
 * - the key is not stored anywhere
 *
 * @param {GenerateApiKeyInput} input - what to put in the key
 *
 * @returns {GeneratedApiKey} the signed key and its metadata
 */
export function generateApiKey(input: GenerateApiKeyInput): GeneratedApiKey {

    const id = randomUUID();
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + input.expiresInDays * 24 * 3600;

    const identityClaims = input.keyType === 'user'
        ? { sub: input.issuer, name: input.name }
        : { sub: input.name, issuedBy: input.issuer };

    const claims = { authProvider: AUTH_PROVIDERS.toto, type: 'apikey', keyType: input.keyType, ...identityClaims, jti: id, scopes: input.scopes, iat, exp };

    return { apiKey: jwt.sign(claims, input.signingKey), id, sub: identityClaims.sub, exp };
}

export type ApiKeyType = 'user' | 'service';

export interface GenerateApiKeyInput {
    keyType: ApiKeyType;        // "user" (acts for the issuer) or "service" (acts for a service account)
    name: string;               // Label of a user key, or name of the service account of a service key
    scopes: string[];           // The scopes granted to the key
    expiresInDays: number;      // Validity of the key, in days
    issuer: string;             // Email of the user issuing the key
    signingKey: string;         // The Toto JWT signing key
}

export interface GeneratedApiKey {
    apiKey: string;             // The signed JWT. Returned once, never stored.
    id: string;                 // The jti of the key
    sub: string;                // The subject of the key
    exp: number;                // Expiration time (seconds since epoch)
}
