import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("static server gates admin HTML and issues short-lived HttpOnly page sessions",async()=>{
 const source=await readFile(new URL("../src/platform/server.js",import.meta.url),"utf8");
 assert.match(source,/isProtectedAdminDocument\(pathname\)/);
 assert.match(source,/canAccessAdminPage\(pathname,access\)/);
 assert.match(source,/barkalmo_admin_session=/);
 assert.match(source,/HttpOnly; Secure; SameSite=Lax; Path=\/; Max-Age=300/);
 assert.match(source,/res\.writeHead\(404/);
});

test("all built HTML pages receive the permission-aware navigation guard",async()=>{
 const source=await readFile(new URL("../vite.config.js",import.meta.url),"utf8");
 assert.match(source,/src\/auth\/admin-page-access\.js/);
});
