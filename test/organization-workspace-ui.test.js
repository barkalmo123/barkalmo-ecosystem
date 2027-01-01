import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const html=await readFile(new URL("../admin-organization.html",import.meta.url),"utf8");
const script=await readFile(new URL("../src/admin/organization-workspace.js",import.meta.url),"utf8");

test("organization workspace loads its first-party authenticated client",()=>{
 assert.match(html,/src="\/src\/admin\/organization-workspace\.js"/);
 assert.match(script,/createApiClient/);
 assert.match(script,/getAccessToken/);
 assert.match(script,/\/v1\/hr\/departments/);
});

test("organization directory has no illustrative department records",()=>{
 assert.doesNotMatch(script,/const\s+departments\s*=\s*\[/);
 assert.match(script,/No sample data is shown/);
 assert.match(html,/No illustrative records are used/);
});

test("organization directory supports search and archived HR records",()=>{
 assert.match(html,/id="search"/);
 assert.match(html,/id="include-archived"/);
 assert.match(script,/includeArchived/);
 assert.match(script,/d\.version/);
});
