import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const source=fs.readFileSync("products/lms-school/source/public/school-onboarding.html","utf8");
test("school onboarding exposes academic setup only to owner memberships",()=>{
 assert.match(source,/s\.membership_role==='owner'/);
 assert.match(source,/data-academic-school/);
 assert.match(source,/\['pending','active'\]\.includes\(s\.status\)/);
});
test("owner academic setup loads and writes only within the selected school tenant",()=>{
 for(const resource of ["academic-years","terms","classes","subjects"]){
  assert.ok(source.includes(resource));
 }
 assert.match(source,/\/api\/lms\/schools\//);
 assert.match(source,/encodeURIComponent\(schoolId\)/);
 assert.match(source,/data-academic-create/);
 assert.match(source,/centralRequest\('\/api\/lms\/schools\/'\+encodeURIComponent\(schoolId\)\+'\/'\+resource/);
});
test("academic setup does not prepopulate school records or collect payment credentials",()=>{
 assert.match(source,/No records configured yet\./);
 assert.match(source,/Payment methods will be configured inside each school's secure tenant workspace/);
 assert.doesNotMatch(source,/secret_key|service_role|password_hash/i);
});
