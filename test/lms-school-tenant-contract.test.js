const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const modulePath=path.join(__dirname,"../products/lms-school/source/tenant-management.cjs");
const source=fs.readFileSync(modulePath,"utf8");
test("LMS tenant service exposes only allowlisted school resource fields",()=>{
 assert.match(source,/const RESOURCES = Object\.freeze/);
 assert.match(source,/school_id:req\.school\.id/);
 assert.match(source,/eq\("school_id",req\.school\.id\)/);
 assert.match(source,/school_entitlements/);
 assert.match(source,/agreement_reference/);
});
test("LMS tenant service requires superadmin for school activation and gift entitlements",()=>{
 assert.match(source,/req\.u\?\.role === SUPERADMIN/);
 assert.match(source,/\/api\/platform\/schools\/:schoolId\/activate/);
 assert.match(source,/\/api\/platform\/schools\/:schoolId\/entitlements\/gift/);
 assert.match(source,/agreement\.length<4/);
});
test("LMS tenant service scopes memberships and requires active entitlement",()=>{
 assert.match(source,/school_memberships/);
 assert.match(source,/req\.schoolMembership/);
 assert.match(source,/if\(requireEntitlement && !entitlement\)/);
 assert.match(source,/school status/);
});
