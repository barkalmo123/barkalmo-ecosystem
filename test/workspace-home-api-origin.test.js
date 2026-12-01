import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("workspace home uses the central API origin, not the static-site origin",async()=>{
 const source=await readFile(new URL("../src/auth/workspace-home.js",import.meta.url),"utf8");
 assert.match(source,/createApiClient/);
 assert.match(source,/VITE_BARKALMO_API_BASE_URL\|\|"https:\/\/barkalmo-ecosystem-api\.onrender\.com"/);
 assert.match(source,/apiClient\.request\("\/v1\/workspace\/home"/);
 assert.doesNotMatch(source,/fetch\("\/v1\/workspace\/home"/);
});
