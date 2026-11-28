import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("employee administration table headers align with rendered row fields",()=>{
 const html=readFileSync(new URL("../admin-employees.html",import.meta.url),"utf8");
 const js=readFileSync(new URL("../src/admin/employees.js",import.meta.url),"utf8");
 const headers=html.match(/<th>[^<]+<\/th>/g)||[];
 assert.deepEqual(headers.map(value=>value.replace(/<\/?th>/g,"")),["Employee","Role","Department","Employment type","Reports to","Status","Version","Actions"]);
 assert.match(js,/reportsTo=node\("td",manager\?\.displayName\|\|"Not assigned"\)/);
 assert.match(js,/tr\.append\(name,role,department,type,reportsTo,state,version,actions\)/);
 assert.match(js,/td\.colSpan=8/);
});
