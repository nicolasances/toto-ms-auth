import { Request } from 'express';
import jwt from 'jsonwebtoken';
import { Logger, TotoDelegate, TotoRuntimeError, UserContext, ValidationError } from 'totoms';
import { ControllerConfig } from '../Config';
import { ApiKeyType, generateApiKey } from '../util/GenerateApiKey';
import { TotoTokenPayload, verifyAndDecode } from '../util/JWTToken';
import { extractTokenFromHeader } from '../util/TokenExtract';

const SERVICE_USER = 'toto-service';
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SCOPE_PATTERN = /^[a-z0-9-]+:[a-z0-9-]+$/;
const MAX_NAME_LENGTH = 64;
const DEFAULT_EXPIRES_IN_DAYS = 30;
const MAX_EXPIRES_IN_DAYS = 90;

/**
 * Issues a scoped API Key on demand (Authorization: Bearer <Toto user token>).
 */
export class PostApiKey extends TotoDelegate<PostApiKeyRequest, PostApiKeyResponse> {

    /**
     * Issues the API Key and writes an audit log entry (never containing the key itself).
     *
     * @param {PostApiKeyRequest} req - the parsed, authorized and validated request
     * @param {UserContext} [userContext] - not used (no standard auth on this endpoint)
     *
     * @returns {Promise<PostApiKeyResponse>} the API Key, returned once and never stored, and its metadata
     */
    async do(req: PostApiKeyRequest, userContext?: UserContext): Promise<PostApiKeyResponse> {

        const key = generateApiKey({ ...req, signingKey: this.config.getSigningKey() });

        Logger.getInstance().compute(String(this.cid), `[PostApiKey] - Issued API Key jti=${key.id} keyType=${req.keyType} sub=${key.sub} issuer=${req.issuer} scopes=${req.scopes.join(',')} exp=${key.exp}`, "info");

        return { apiKey: key.apiKey, id: key.id, keyType: req.keyType, sub: key.sub, scopes: req.scopes, exp: key.exp };
    }

    /**
     * Authenticates and authorizes the caller, then validates the body.
     *
     * Rules:
     * - missing, invalid or expired token: 401
     * - the token is an API Key, belongs to toto-service, or its user is not in the allowlist (trimmed, case-insensitive): 403
     * - invalid body: 400 (keyType user|service, name lowercase kebab-case max 64, scopes non-empty "x:y" without wildcards, expiresInDays integer 1-90 default 30)
     *
     * @param {Request} req - the Express request
     *
     * @returns {PostApiKeyRequest} the parsed request, with the issuer email
     */
    parseRequest(req: Request): PostApiKeyRequest {

        const issuer = this.authorizeIssuer(req);

        const { keyType, name, scopes, expiresInDays = DEFAULT_EXPIRES_IN_DAYS } = req.body ?? {};

        if (keyType !== 'user' && keyType !== 'service') throw new ValidationError(400, "keyType is required and must be 'user' or 'service'");
        if (typeof name !== 'string' || !NAME_PATTERN.test(name) || name.length > MAX_NAME_LENGTH) throw new ValidationError(400, `name is required, lowercase kebab-case, max ${MAX_NAME_LENGTH} chars`);
        if (!Array.isArray(scopes) || scopes.length === 0) throw new ValidationError(400, "scopes is required and must be a non-empty array");
        if (!scopes.every(scope => typeof scope === 'string' && SCOPE_PATTERN.test(scope))) throw new ValidationError(400, "each scope must match <resource>:<action> (lowercase letters, digits, dashes; no wildcards)");
        if (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > MAX_EXPIRES_IN_DAYS) throw new ValidationError(400, `expiresInDays must be an integer between 1 and ${MAX_EXPIRES_IN_DAYS}`);

        return { keyType, name, scopes: [...new Set<string>(scopes)], expiresInDays, issuer };
    }

    /**
     * Checks that the caller is an allowlisted Toto user.
     *
     * @param {Request} req - the Express request
     *
     * @returns {string} the normalized (trimmed, lowercase) email of the issuer
     *
     * @throws {TotoRuntimeError} 401 if the token is missing, invalid or expired; 403 if the caller may not issue keys
     */
    private authorizeIssuer(req: Request): string {

        const token = extractTokenFromHeader(req.headers, String(this.cid));

        if (!token) throw new TotoRuntimeError(401, "Missing Bearer token");

        let claims: TotoTokenPayload;

        try { claims = verifyAndDecode(token, this.config.getSigningKey()); }
        catch (error) { throw new TotoRuntimeError(401, "Invalid or expired token"); }

        const user = typeof claims.user === 'string' ? claims.user.trim().toLowerCase() : '';

        if (claims.type === 'apikey') throw new TotoRuntimeError(403, "API Keys cannot issue API Keys");
        if (user === SERVICE_USER) throw new TotoRuntimeError(403, "The service token cannot issue API Keys");
        if (!user || !(this.config as ControllerConfig).isApiKeyIssuer(user)) throw new TotoRuntimeError(403, "Not allowed to issue API Keys");

        return user;
    }

}

interface PostApiKeyRequest {
    keyType: ApiKeyType;        // "user" or "service"
    name: string;               // Label (user key) or service account name (service key)
    scopes: string[];           // Deduplicated scopes
    expiresInDays: number;      // Validity in days (default 30, max 90)
    issuer: string;             // Normalized email of the authenticated issuer
}

interface PostApiKeyResponse {
    apiKey: string;             // The signed API Key (JWT). Returned once, never stored.
    id: string;                 // The jti of the key
    keyType: ApiKeyType;        // "user" or "service"
    sub: string;                // The subject of the key (issuer email for user keys, service name for service keys)
    scopes: string[];           // The scopes of the key
    exp: number;                // Expiration time (seconds since epoch)
}
