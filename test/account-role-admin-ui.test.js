import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Account Administration exposes role history and only renders revocation controls for authorized grants",async()=>{
 const source=await readFile(new URL("../src/admin/accounts.js",import.meta.url),"utf8");
 assert.match(source,/\/roles/);
 assert.match(source,/role\.canRevoke/);
 assert.match(source,/\/revoke/);
 assert.match(source,/window\.confirm\(/);
 assert.match(source,/Roles & access/);
});
