import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../admin-hr-departments.html",import.meta.url),"utf8");
const js=readFileSync(new URL("../src/admin/hr-departments.js",import.meta.url),"utf8");

test("department administration exposes search and status filters",()=>{
 assert.match(html,/id="search"/);
 assert.match(html,/id="status-filter"/);
 assert.match(js,/\[d\.name,d\.code,d\.description,d\.id\]/);
 assert.match(js,/statusFilter==="all"\|\|d\.status===statusFilter/);
});

test("department administration retrieves archived history without deleting it",()=>{
 assert.match(js,/\/v1\/hr\/departments\?includeArchived=true/);
 assert.match(js,/No department records are available/);
 assert.match(js,/Department archived; its history is retained/);
});

test("department mutations remain authenticated and versioned",()=>{
 assert.match(js,/getAccessToken/);
 assert.match(js,/expectedVersion:d\.version/);
 assert.match(js,/reason,expectedVersion:d\.version/);
});
