import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Account Centre uses the digital base path for SSO authorization by default",async()=>{
 const source=await readFile(new URL("../src/auth/account-portal.js",import.meta.url),"utf8");
 assert.match(source,/new URL\("\/api\/sso\/authorize",location\.origin\)/);
 assert.doesNotMatch(source,/\|\|"https:\/\/barkalmo-ecosystem-api\.onrender\.com"/);
});
