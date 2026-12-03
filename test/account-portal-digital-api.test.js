import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Account Centre sends SSO authorization to the configured central API host",async()=>{
 const source=await readFile(new URL("../src/auth/account-portal.js",import.meta.url),"utf8");
 assert.match(source,/new URL\("\/api\/sso\/authorize",configuredApiBase\)/);
 assert.match(source,/VITE_BARKALMO_API_URL/);
 assert.match(source,/https:\/\/barkalmo-ecosystem-api\.onrender\.com/);
});
