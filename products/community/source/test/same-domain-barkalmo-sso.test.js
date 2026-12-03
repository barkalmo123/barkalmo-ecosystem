import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("Community SSO derives callback and API endpoints from active base path",async()=>{const source=await readFile(new URL("../public/barkalmo-sso.js",import.meta.url),"utf8");assert.match(source,/new URL\\(\"auth\\/barkalmo\\/callback\",document\\.baseURI\\)/);assert.match(source,/endpoint\\(\"api\\/sso\\/login\"\\)/);assert.match(source,/endpoint\\(\"api\\/sso\\/link-confirm\"\\)/);assert.match(source,/location\\.replace\\(document\\.baseURI\\)/);});
test("Community derives API and Socket.IO routes from active module base",async()=>{const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");assert.match(html,/new URL\\(\"\\.\", document\\.baseURI\\)\\.href\\.replace/);assert.match(html,/path: modulePath \\+ \"\\/socket\\.io\"/);});
test("Community SSO account links point to ecosystem Account Centre",async()=>{const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");assert.ok(html.includes("https://barkalmo-ecosystem-api.onrender.com/digital/account.html"));});
