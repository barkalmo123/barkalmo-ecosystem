import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("employee administration table headers align with rendered row fields",()=>{
 const html=readFileSync(new URL("../admin-employees.html",import.meta.url),"utf8");
 const js=readFileSync(new URL("../src/admin/employees.js",import.meta.url),"utf8");
 const headers=html.match(/<th>[^<]+<\/th>/g)||[];
 assert.deepEqual(headers.map(value=>value.replace(/<\/?th>/g,"")),["Employee","Job title","About Us assignment","Department","Employment type","Reports to","Status","Version","Actions"]);
 assert.match(js,/reportsTo=node\("td",manager\?\.displayName\|\|"Not assigned"\)/);
 assert.match(js,/publicTeamRoleKey\|\|""/);
 assert.match(js,/\/v1\/admin\/company\/team\/employees\//);
 assert.match(js,/tr\.append\(name,role,publicRoleCell,department,type,reportsTo,state,version,actions\)/);
 assert.match(js,/td\.colSpan=9/);
 assert.match(js,/\/v1\/admin\/accounts\?q=/);
 assert.match(js,/\/account-link/);
 assert.match(js,/a\.status==="active"&&a\.verifiedAt&&String\(a\.email\|\|""\)\.trim\(\)\.toLowerCase\(\)===requestedEmail/);
 assert.match(js,/e\.accountId\?"Login account linked":"No login account linked"/);
});
