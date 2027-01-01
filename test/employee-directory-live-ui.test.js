import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../admin-employees.html",import.meta.url),"utf8");
const js=readFileSync(new URL("../src/admin/employees.js",import.meta.url),"utf8");

test("employee directory remains backed by authenticated HR API",()=>{
 assert.match(html,/src="\.\/src\/admin\/employees\.js"/);
 assert.match(js,/getAccessToken/);
 assert.match(js,/\/v1\/hr\/employees\?limit=100/);
 assert.match(js,/\/v1\/hr\/departments/);
 assert.match(js,/\/v1\/hr\/workforce\/positions/);
});

test("catalogue failures do not discard a successful employee directory response",()=>{
 assert.match(js,/Promise\.allSettled/);
 assert.match(js,/employeeDirectoryAvailable=employeeResult\.status==="fulfilled"/);
 assert.match(js,/catalogAvailability\.departments/);
 assert.match(js,/catalogAvailability\.positions/);
 assert.match(js,/Employee directory loaded/);
 assert.match(js,/createButton\.disabled=!catalogAvailability\.departments\|\|!catalogAvailability\.positions/);
 assert.match(js,/move\.disabled=!catalogAvailability\.departments\|\|!catalogAvailability\.positions/);
});

test("employee directory does not show fabricated zero KPIs after primary API failure",()=>{
 assert.match(js,/for\(const id of \["total","active","onboarding","coverage"\]\)\$\(id\)\.textContent="Unavailable"/);
 assert.match(js,/No sample records are shown/);
});
