import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("LMS SSO derives callback and API endpoints from the active base path",async()=>{
 const source=await readFile(new URL("../public/barkalmo-sso.js",import.meta.url),"utf8");
 assert.match(source,/new URL\("auth\/barkalmo\/callback",document\.baseURI\)/);
 assert.match(source,/endpoint\("api\/sso\/login"\)/);
 assert.match(source,/location\.replace\(document\.baseURI\)/);
});
test("LMS SSO opens the digital Account Centre",async()=>{
 const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
 assert.ok(html.includes("https://barkalmo-ecosystem-api.onrender.com/digital/account.html"));
});

test("LMS Render configuration uses the unified digital directory for callback and account links",async()=>{
 const config=await readFile(new URL("../render.yaml",import.meta.url),"utf8");
 assert.match(config,/APP_URL, value: https:\/\/barkalmo-ecosystem-api\.onrender\.com\/digital\/lms-school/);
 assert.match(config,/SCHOOL_ALLOWED_ORIGINS, value: https:\/\/barkalmo-ecosystem-api\.onrender\.com,https:\/\/barkalmo\.co\.ke/);
 assert.match(config,/BARKALMO_SSO_REDIRECT_URI,[^\n]*digital\/lms-school\/auth\/barkalmo\/callback/);
});
