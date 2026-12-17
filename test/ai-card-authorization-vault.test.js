import test from "node:test";
import assert from "node:assert/strict";
import { createAiCardAuthorizationVault } from "../src/billing/ai-card-authorization-vault.js";

const key = Buffer.alloc(32, 19).toString("base64");
const input = { accountId: "acct-1", authorizationId: "auth-1", value: { authorizationCode: "AUTH_secret", email: "original@example.com" } };
test("card authorization and original email are authenticated and encrypted at rest", () => {
 const vault = createAiCardAuthorizationVault({ key });
 const sealed = vault.seal(input);
 assert.equal(JSON.stringify(sealed).includes("AUTH_secret"), false);
 assert.equal(JSON.stringify(sealed).includes("original@example.com"), false);
 assert.deepEqual(vault.open({ ...sealed, accountId: input.accountId, authorizationId: input.authorizationId }), input.value);
 assert.throws(() => vault.open({ ...sealed, accountId: "other-account", authorizationId: input.authorizationId }));
 assert.throws(() => vault.open({ ...sealed, accountId: input.accountId, authorizationId: "other-auth" }));
 const tampered = { ...sealed, tag: (sealed.tag[0] === "A" ? "B" : "A") + sealed.tag.slice(1), accountId: input.accountId, authorizationId: input.authorizationId };
 assert.throws(() => vault.open(tampered));
});
test("vault fails closed on missing or invalid key and malformed authorization", () => {
 assert.throws(() => createAiCardAuthorizationVault({ key: "bad" }));
 const vault = createAiCardAuthorizationVault({ key });
 assert.throws(() => vault.seal({ ...input, value: { authorizationCode: "", email: "x@y.com" } }));
});
