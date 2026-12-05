import assert from "assert";
import jwt from "jsonwebtoken";
import { generateApiKey } from "../../src/util/GenerateApiKey";
import { TEST_SIGNING_KEY } from "../helpers/TestConfig";

describe("generateApiKey", () => {

    it("signs a user key representing the issuer, with the given name and scopes", () => {

        const result = generateApiKey({ keyType: "user", name: "gale-agent", scopes: ["expenses:read"], expiresInDays: 30, issuer: "issuer@example.com", signingKey: TEST_SIGNING_KEY });

        const claims = jwt.verify(result.apiKey, TEST_SIGNING_KEY) as any;

        assert.strictEqual(claims.authProvider, "toto");
        assert.strictEqual(claims.type, "apikey");
        assert.strictEqual(claims.keyType, "user");
        assert.strictEqual(claims.sub, "issuer@example.com");
        assert.strictEqual(claims.name, "gale-agent");
        assert.strictEqual(claims.issuedBy, undefined);
        assert.deepStrictEqual(claims.scopes, ["expenses:read"]);
        assert.strictEqual(claims.jti, result.id);
        assert.strictEqual(claims.exp, result.exp);
    });

    it("signs a service key whose sub is the service name and records who issued it", () => {

        const result = generateApiKey({ keyType: "service", name: "billing-sync", scopes: ["expenses:read", "expenses:write"], expiresInDays: 30, issuer: "issuer@example.com", signingKey: TEST_SIGNING_KEY });

        const claims = jwt.verify(result.apiKey, TEST_SIGNING_KEY) as any;

        assert.strictEqual(claims.keyType, "service");
        assert.strictEqual(claims.sub, "billing-sync");
        assert.strictEqual(claims.issuedBy, "issuer@example.com");
        assert.strictEqual(claims.name, undefined);
    });

    it("expires after the requested number of days", () => {

        const result = generateApiKey({ keyType: "user", name: "k", scopes: ["a:b"], expiresInDays: 7, issuer: "issuer@example.com", signingKey: TEST_SIGNING_KEY });

        const claims = jwt.decode(result.apiKey) as any;

        assert.strictEqual(claims.exp - claims.iat, 7 * 24 * 3600);
    });

    it("generates a different jti for every key", () => {

        const input = { keyType: "user" as const, name: "k", scopes: ["a:b"], expiresInDays: 7, issuer: "issuer@example.com", signingKey: TEST_SIGNING_KEY };

        assert.notStrictEqual(generateApiKey(input).id, generateApiKey(input).id);
    });
});
