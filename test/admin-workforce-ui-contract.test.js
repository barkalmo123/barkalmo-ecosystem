import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolveStaticModulePath} from "../src/platform/static-module-paths.js";

const read=path=>readFile(new URL(path,import.meta.url),"utf8");

test("Workforce Planning is mounted under the private digital directory",async()=>{
 const html=await read("../admin-workforce.html");
 const route=resolveStaticModulePath("/digital/admin-workforce/");
 assert.equal(route?.entryPath,"/digital/admin-workforce/index.html");
 assert.match(html,/src\/admin\/workforce\.js/);
 assert.match(html,/id="position-form"/);
 assert.match(html,/id="handoff"/);
});

test("Workforce Planning loads departments, positions and analysis only through the protected API",async()=>{
 const source=await read("../src/admin/workforce.js");
 for(const path of ["/v1/hr/departments","/v1/hr/workforce/positions","/v1/hr/workforce/analysis"]){
  assert.ok(source.includes(path),"Missing protected workforce API call: "+path);
 }
 assert.match(source,/getAccessToken/);
 assert.match(source,/hr\/workforce\/positions\/.*requisition-suggestion/);
 assert.match(source,/No sample data is shown/i);
 assert.doesNotMatch(source,/salaryAmount|compensationEnvelopeMinor/);
});

test("Workforce position changes require a reason and never publish a Careers vacancy",async()=>{
 const source=await read("../src/admin/workforce.js");
 assert.match(source,/position-reason/);
 assert.match(source,/reason:.*\.trim\(\)/);
 assert.match(source,/draft created or already linked/);
 assert.match(source,/separate HR approval and Careers publication workflow/);
 assert.doesNotMatch(source,/publishVacancy|publish-vacancy/);
});

test("workforce screen exposes audited HR approval separately from Careers publication",()=>{const source=readFileSync(new URL("../src/admin/workforce.js",import.meta.url),"utf8");assert.match(source,/requisition-approval/);assert.match(source,/Record the HR approval reason/);assert.match(source,/Careers publication remains a separate recruiter action/);});
