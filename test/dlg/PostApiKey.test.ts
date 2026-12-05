import assert from "assert";
import { Request } from "express";
import jwt from "jsonwebtoken";
import { TotoMessageBus, TotoRuntimeError, ValidationError } from "totoms";
import { PostApiKey } from "../../src/dlg/PostApiKey";
import { generateTotoJWTToken } from "../../src/util/GenerateTotoJWTToken";
import { fakeSecretsManager, DEFAULT_TEST_SECRETS, loadedTestConfig, TEST_SIGNING_KEY } from "../helpers/TestConfig";
import { ControllerConfig } from "../../src/Config";
import { Logger } from "totoms";

const ISSUER = "issuer@example.com";

async function newDelegate(issuers: string = JSON.stringify([ISSUER])): Promise<PostApiKey> {

    Logger.init("toto-ms-auth");

    const config = new ControllerConfig(fakeSecretsManager({ ...DEFAULT_TEST_SECRETS, "apikey-issuers": issuers }).secretsManager);

    await config.load();

    return new PostApiKey(null as unknown as TotoMessageBus, config);
}

function request(token: string | null, body: any): Request {

    return { headers: token ? { authorization: `Bearer ${token}` } : {}, body } as Request;
}

const VALID_BODY = { keyType: "user", name: "gale-agent", scopes: ["expenses:read"] };

function userToken(email: string = ISSUER): string {

    return generateTotoJWTToken(email, TEST_SIGNING_KEY);
}

async function assertRejectsWith(promiseFn: () => any, code: number, errorClass: any = TotoRuntimeError) {

    await assert.rejects(async () => promiseFn(), (error: any) => {

        assert.ok(error instanceof errorClass, `unexpected error ${error}`);
        assert.strictEqual(error.code, code);

        return true;
    });
}

describe("PostApiKey", () => {

    describe("authentication and authorization", () => {

        it("401 when no token is provided", async () => {

            const delegate = await newDelegate();

            await assertRejectsWith(() => delegate.parseRequest(request(null, VALID_BODY)), 401);
        });

        it("401 when the token is malformed", async () => {

            const delegate = await newDelegate();

            await assertRejectsWith(() => delegate.parseRequest(request("garbage", VALID_BODY)), 401);
        });

        it("401 when the token is signed with another key", async () => {

            const delegate = await newDelegate();

            await assertRejectsWith(() => delegate.parseRequest(request(generateTotoJWTToken(ISSUER, "other-key"), VALID_BODY)), 401);
        });

        it("401 when the token is expired", async () => {

            const delegate = await newDelegate();
            const expired = jwt.sign({ user: ISSUER, authProvider: "toto", exp: Math.floor(Date.now() / 1000) - 60 }, TEST_SIGNING_KEY);

            await assertRejectsWith(() => delegate.parseRequest(request(expired, VALID_BODY)), 401);
        });

        it("403 when the caller token is itself an API Key (keys cannot mint keys)", async () => {

            const delegate = await newDelegate();
            const apiKey = jwt.sign({ authProvider: "toto", type: "apikey", keyType: "user", sub: ISSUER, scopes: ["a:b"] }, TEST_SIGNING_KEY, { expiresIn: 60 });

            await assertRejectsWith(() => delegate.parseRequest(request(apiKey, VALID_BODY)), 403);
        });

        it("403 when the caller is the toto-service user", async () => {

            const delegate = await newDelegate();

            await assertRejectsWith(() => delegate.parseRequest(request(userToken("toto-service"), VALID_BODY)), 403);
        });

        it("403 when the caller is not in the allowlist", async () => {

            const delegate = await newDelegate();

            await assertRejectsWith(() => delegate.parseRequest(request(userToken("mallory@example.com"), VALID_BODY)), 403);
        });

        it("403 for everybody when the allowlist is empty", async () => {

            const delegate = await newDelegate("[]");

            await assertRejectsWith(() => delegate.parseRequest(request(userToken(), VALID_BODY)), 403);
        });

        it("accepts the issuer email case-insensitively", async () => {

            const delegate = await newDelegate();

            const parsed = delegate.parseRequest(request(userToken("Issuer@Example.COM"), VALID_BODY));

            assert.strictEqual(parsed.issuer, ISSUER);
        });
    });

    describe("body validation", () => {

        async function assertInvalid(body: any) {

            const delegate = await newDelegate();

            await assertRejectsWith(() => delegate.parseRequest(request(userToken(), body)), 400, ValidationError);
        }

        it("400 when keyType is missing", () => assertInvalid({ ...VALID_BODY, keyType: undefined }));
        it("400 when keyType is not user or service", () => assertInvalid({ ...VALID_BODY, keyType: "admin" }));
        it("400 when name is missing", () => assertInvalid({ ...VALID_BODY, name: undefined }));
        it("400 when name is not lowercase kebab-case", () => assertInvalid({ ...VALID_BODY, name: "Gale Agent" }));
        it("400 when name is longer than 64 chars", () => assertInvalid({ ...VALID_BODY, name: "a".repeat(65) }));
        it("400 when scopes is missing", () => assertInvalid({ ...VALID_BODY, scopes: undefined }));
        it("400 when scopes is empty", () => assertInvalid({ ...VALID_BODY, scopes: [] }));
        it("400 when a scope has the wrong format", () => assertInvalid({ ...VALID_BODY, scopes: ["expenses"] }));
        it("400 when a scope is a wildcard", () => assertInvalid({ ...VALID_BODY, scopes: ["expenses:*"] }));
        it("400 when a scope is not a string", () => assertInvalid({ ...VALID_BODY, scopes: [1] }));
        it("400 when expiresInDays is above 90 (no silent capping)", () => assertInvalid({ ...VALID_BODY, expiresInDays: 91 }));
        it("400 when expiresInDays is zero", () => assertInvalid({ ...VALID_BODY, expiresInDays: 0 }));
        it("400 when expiresInDays is not an integer", () => assertInvalid({ ...VALID_BODY, expiresInDays: 1.5 }));
        it("400 when expiresInDays is a string", () => assertInvalid({ ...VALID_BODY, expiresInDays: "30" }));

        it("defaults expiresInDays to 30", async () => {

            const delegate = await newDelegate();

            assert.strictEqual(delegate.parseRequest(request(userToken(), VALID_BODY)).expiresInDays, 30);
        });

        it("accepts expiresInDays up to 90", async () => {

            const delegate = await newDelegate();

            assert.strictEqual(delegate.parseRequest(request(userToken(), { ...VALID_BODY, expiresInDays: 90 })).expiresInDays, 90);
        });

        it("removes duplicate scopes", async () => {

            const delegate = await newDelegate();

            const parsed = delegate.parseRequest(request(userToken(), { ...VALID_BODY, scopes: ["a:b", "a:b", "c:d"] }));

            assert.deepStrictEqual(parsed.scopes, ["a:b", "c:d"]);
        });
    });

    describe("issuing", () => {

        it("issues a user key for the issuer and returns it with its metadata", async () => {

            const delegate = await newDelegate();

            const response = await delegate.processRequest(delegate.parseRequest(request(userToken(), VALID_BODY)));

            const claims = jwt.verify(response.apiKey, TEST_SIGNING_KEY) as any;

            assert.strictEqual(response.keyType, "user");
            assert.strictEqual(response.sub, ISSUER);
            assert.deepStrictEqual(response.scopes, ["expenses:read"]);
            assert.strictEqual(response.id, claims.jti);
            assert.strictEqual(response.exp, claims.exp);
        });

        it("issues a service key whose sub is the service name", async () => {

            const delegate = await newDelegate();

            const response = await delegate.processRequest(delegate.parseRequest(request(userToken(), { ...VALID_BODY, keyType: "service", name: "billing-sync" })));

            const claims = jwt.verify(response.apiKey, TEST_SIGNING_KEY) as any;

            assert.strictEqual(response.sub, "billing-sync");
            assert.strictEqual(claims.issuedBy, ISSUER);
        });

        it("does not leak the API Key to the logs", async () => {

            const delegate = await newDelegate();
            const logged: string[] = [];
            const originalLog = console.info;

            console.info = (...args: any[]) => { logged.push(args.join(" ")); };

            let response;

            try { response = await delegate.processRequest(delegate.parseRequest(request(userToken(), VALID_BODY))); }
            finally { console.info = originalLog; }

            assert.ok(logged.length > 0, "expected an audit log entry");
            assert.ok(logged.every(line => !line.includes(response.apiKey)));
            assert.ok(logged.some(line => line.includes(response.id)));
        });
    });
});
