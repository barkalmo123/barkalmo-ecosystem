import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../admin-workforce.html",import.meta.url),"utf8");
const js=readFileSync(new URL("../src/admin/workforce.js",import.meta.url),"utf8");

test("workforce planning supports searching and reviewing archived positions",()=>{
 assert.match(html,/id="position-search"/);
 assert.match(html,/id="position-status"/);
 assert.match(js,/position-search/);
 assert.match(js,/status==="all"\|\|p\.status===status/);
 assert.match(js,/includeArchived=true/);
});

test("workforce planning preserves independent service availability",()=>{
 assert.match(js,/Promise\.allSettled/);
 assert.match(js,/serviceState\.departments/);
 assert.match(js,/serviceState\.positions/);
 assert.match(js,/serviceState\.analysis/);
 assert.match(js,/textContent="Unavailable"/);
});

test("unavailable catalogues and analysis cannot trigger writes or Careers handoff",()=>{
 assert.match(js,/submit\.disabled=!serviceState\.departments/);
 assert.match(js,/staffing analysis is unavailable/i);
 assert.match(js,/Careers handoff is disabled/);
});
