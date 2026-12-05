import assert from "assert";
import { Logger } from "totoms";
import { ControllerConfig } from "../src/Config";
import { DEFAULT_TEST_SECRETS, fakeSecretsManager, TEST_IOS_CLIENT_ID, TEST_SIGNING_KEY, TEST_WEB_CLIENT_ID } from "./helpers/TestConfig";

describe("ControllerConfig", () => {

    before(() => Logger.init("toto-ms-auth"));

    it("loads the base Toto secrets and the Google client IDs", async () => {

        const { secretsManager, requestedSecrets } = fakeSecretsManager();
        const config = new ControllerConfig(secretsManager);

        await config.load();

        assert.deepStrictEqual([...requestedSecrets].sort(), [
            "apikey-issuers",
            "client-id-google-toto-money-ios",
            "client-id-google-toto-money-web",
            "jwt-signing-key",
            "mongo-host",
            "toto-expected-audience",
            "toto-registry-endpoint",
        ]);
        assert.strictEqual(config.getSigningKey(), TEST_SIGNING_KEY);
    });

    it("fails to load when a secret is missing", async () => {

        const { secretsManager } = fakeSecretsManager({ "jwt-signing-key": TEST_SIGNING_KEY });
        const config = new ControllerConfig(secretsManager);

        await assert.rejects(() => config.load());
    });

    it("exposes the Google client IDs with the web client as default (anyClient)", async () => {

        const config = new ControllerConfig(fakeSecretsManager().secretsManager);

        await config.load();

        assert.deepStrictEqual(config.getAuthorizedClientIDs(), { google: { totoMoneyiOS: TEST_IOS_CLIENT_ID, totoMoneyWeb: TEST_WEB_CLIENT_ID, anyClient: TEST_WEB_CLIENT_ID } });
    });

    it("disables Toto auth validation and keeps the correlation id setting", () => {

        const config = new ControllerConfig(fakeSecretsManager().secretsManager);

        assert.deepStrictEqual(config.getProps(), { noAuth: true, noCorrelationId: false });
        assert.strictEqual(config.getMongoSecretNames(), null);
    });

    describe("apikey-issuers secret", () => {

        /**
         * Loads a config whose apikey-issuers secret has the given value.
         */
        async function loadWithIssuers(value?: string): Promise<ControllerConfig> {

            const secrets = { ...DEFAULT_TEST_SECRETS };

            if (value === undefined) delete secrets["apikey-issuers"];
            else secrets["apikey-issuers"] = value;

            const config = new ControllerConfig(fakeSecretsManager(secrets).secretsManager);

            await config.load();

            return config;
        }

        it("loads a JSON array of emails", async () => {

            const config = await loadWithIssuers('["alice@example.com", "bob@example.com"]');

            assert.ok(config.isApiKeyIssuer("alice@example.com"));
            assert.ok(config.isApiKeyIssuer("bob@example.com"));
        });

        it("matches emails trimmed and case-insensitively, on both sides", async () => {

            const config = await loadWithIssuers('["  Alice@Example.com "]');

            assert.ok(config.isApiKeyIssuer(" alice@example.COM "));
        });

        it("does not match users that are not in the list, nor wildcards or domains", async () => {

            const config = await loadWithIssuers('["alice@example.com"]');

            assert.strictEqual(config.isApiKeyIssuer("mallory@example.com"), false);
            assert.strictEqual(config.isApiKeyIssuer("*@example.com"), false);
        });

        it("allows an empty array, in which case nobody is an issuer", async () => {

            const config = await loadWithIssuers("[]");

            assert.strictEqual(config.isApiKeyIssuer("alice@example.com"), false);
        });

        it("fails startup when the secret is missing", async () => {

            await assert.rejects(() => loadWithIssuers(undefined));
        });

        it("fails startup when the secret is not valid JSON (e.g. single quotes)", async () => {

            await assert.rejects(() => loadWithIssuers("['alice@example.com']"), /apikey-issuers/);
        });

        it("fails startup when the secret is not an array", async () => {

            await assert.rejects(() => loadWithIssuers('{"a":"b@example.com"}'), /array/);
        });

        it("fails startup when an entry is not a string", async () => {

            await assert.rejects(() => loadWithIssuers('["alice@example.com", 3]'), /string/);
        });

        it("fails startup when an entry is not a plausible email", async () => {

            await assert.rejects(() => loadWithIssuers('["alice@example.com", "*@example.com"]'), /email/);
        });
    });
});
