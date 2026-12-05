import { APIOptions, TotoControllerConfig } from 'totoms';

const GOOGLE_CLIENT_ID_SECRETS = {
    totoMoneyWeb: 'client-id-google-toto-money-web',
    totoMoneyiOS: 'client-id-google-toto-money-ios',
};

const API_KEY_ISSUERS_SECRET = 'apikey-issuers';
const EMAIL_PATTERN = /^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/;

export class ControllerConfig extends TotoControllerConfig {

    googleAuthorizedClientIDs: GoogleAuthorizedClientIDs = {};     // The Google OAuth client IDs whose ID tokens can be exchanged for a Toto token. Loaded from the Secrets Manager.
    private apiKeyIssuers: Set<string> = new Set();                // Normalized (trimmed, lowercase) emails of the users allowed to issue API Keys. Loaded at startup from the "apikey-issuers" secret.

    /**
     * Loads the configuration.
     *
     * Loads the standard Toto secrets (through the base configuration: mongo-host, jwt-signing-key, toto-expected-audience, toto-registry-endpoint)
     * and, in addition, the Google client IDs of the clients that are authorized to exchange a Google ID token for a Toto token.
     *
     * @returns {Promise<void>} resolves when all secrets are loaded. Rejects if any secret cannot be loaded.
     */
    async load(): Promise<void> {

        const [, totoMoneyWeb, totoMoneyiOS, apiKeyIssuersSecret] = await Promise.all([
            super.load(),
            this.secretsManager.getSecret(GOOGLE_CLIENT_ID_SECRETS.totoMoneyWeb),
            this.secretsManager.getSecret(GOOGLE_CLIENT_ID_SECRETS.totoMoneyiOS),
            this.secretsManager.getSecret(API_KEY_ISSUERS_SECRET),
        ]);

        this.googleAuthorizedClientIDs = { totoMoneyWeb, totoMoneyiOS };
        this.apiKeyIssuers = parseApiKeyIssuers(apiKeyIssuersSecret);
    }

    /**
     * Tells whether a user is allowed to issue API Keys.
     *
     * Rules:
     * - the email and the allowlist entries are trimmed and compared case-insensitively
     * - exact emails only: no wildcards or domain patterns
     *
     * @param {string} email - the email of the user (the "user" claim of the Toto token)
     *
     * @returns {boolean} true if the user is in the allowlist
     */
    isApiKeyIssuer(email: string): boolean {

        return this.apiKeyIssuers.has(email.trim().toLowerCase());
    }

    /**
     * This service has no database.
     *
     * @returns {null} always null
     */
    getMongoSecretNames(): { userSecretName: string; pwdSecretName: string; } | null {

        return null;
    }

    /**
     * Returns the API options used by the Toto Validator.
     *
     * Rules:
     * - noAuth must be true: the endpoints of this service receive Google ID tokens (GET /token) or validate Toto tokens themselves (POST /verify),
     *   so the standard Toto authorization check must not run before the delegates.
     *
     * @returns {APIOptions} the API options
     */
    getProps(): APIOptions {

        return { noAuth: true, noCorrelationId: false };
    }

    /**
     * Returns the client IDs authorized to exchange their tokens, per auth provider.
     *
     * Rules:
     * - anyClient is the client ID used when the caller does not specify a client (x-client header). It is the Toto Money web client.
     *
     * @returns {AuthorizedClientIDs} the authorized client IDs
     */
    getAuthorizedClientIDs(): AuthorizedClientIDs {

        return { google: { ...this.googleAuthorizedClientIDs, anyClient: this.googleAuthorizedClientIDs.totoMoneyWeb } };
    }

}

/**
 * Parses and validates the value of the "apikey-issuers" secret.
 *
 * Rules:
 * - must be a JSON array (double quotes) of plausible email addresses
 * - an empty array is valid: nobody can issue API Keys
 *
 * @param {string} secretValue - the raw secret value
 *
 * @returns {Set<string>} the normalized (trimmed, lowercase) emails
 *
 * @throws {Error} explaining why the secret is not valid
 */
function parseApiKeyIssuers(secretValue: string): Set<string> {

    let parsed: unknown;

    try { parsed = JSON.parse(secretValue); }
    catch (error) { throw new Error(`Secret "${API_KEY_ISSUERS_SECRET}" is not valid JSON (it must be an array of emails with double quotes): ${(error as Error).message}`); }

    if (!Array.isArray(parsed)) throw new Error(`Secret "${API_KEY_ISSUERS_SECRET}" must be a JSON array of emails`);

    const issuers = new Set<string>();

    for (const entry of parsed) {

        if (typeof entry !== 'string') throw new Error(`Secret "${API_KEY_ISSUERS_SECRET}" must contain only strings, found: ${JSON.stringify(entry)}`);

        const email = entry.trim().toLowerCase();

        if (!EMAIL_PATTERN.test(email)) throw new Error(`Secret "${API_KEY_ISSUERS_SECRET}" contains an entry that is not a valid email: ${JSON.stringify(entry)}`);

        issuers.add(email);
    }

    return issuers;
}

export interface GoogleAuthorizedClientIDs {
    totoMoneyWeb?: string;      // Google OAuth client ID of the Toto Money web app
    totoMoneyiOS?: string;      // Google OAuth client ID of the Toto Money iOS app (not used anymore)
}

export interface GoogleClientIDs extends GoogleAuthorizedClientIDs {
    anyClient?: string;         // Google OAuth client ID to use when the caller does not specify a client (x-client header)
}

export interface AuthorizedClientIDs {
    google: GoogleClientIDs;    // Authorized client IDs for Google as auth provider
}
