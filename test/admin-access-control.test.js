import test from "node:test";
import assert from "node:assert/strict";
import {DEMO_ACCOUNTS,SYSTEM_ROLES,filterAccounts,validateRoleChange} from "../src/admin/access-control.js";

test("account directory filters by query, department, role and status",()=>{
 assert.equal(filterAccounts(DEMO_ACCOUNTS,{department:"Finance"}).length,1);
 assert.equal(filterAccounts(DEMO_ACCOUNTS,{status:"suspended"})[0].id,"acct-005");
 assert.equal(filterAccounts(DEMO_ACCOUNTS,{query:"example.test",role:"employee"}).length,1);
});
test("role catalogue keeps protected roles distinct",()=>{
 assert.equal(SYSTEM_ROLES["super-admin"].protected,true);
 assert.equal(SYSTEM_ROLES["platform-admin"].protected,true);
 assert.ok(!SYSTEM_ROLES.employee.permissions.includes("hr:compensation:read"));
});
test("self role changes are rejected",()=>{
 assert.equal(validateRoleChange({actorId:"a",targetId:"a",currentRole:"super-admin",nextRole:"employee",activeSuperAdminCount:2}).code,"SELF_ROLE_CHANGE_BLOCKED");
});
test("last super administrator cannot be downgraded",()=>{
 assert.equal(validateRoleChange({actorId:"root",targetId:"other",currentRole:"super-admin",nextRole:"employee",activeSuperAdminCount:1}).code,"LAST_SUPER_ADMIN_PROTECTED");
});
test("protected role assignment requires break-glass process",()=>{
 assert.equal(validateRoleChange({actorId:"root",targetId:"other",currentRole:"super-admin",nextRole:"platform-admin",activeSuperAdminCount:2}).code,"PROTECTED_ROLE_REQUIRES_BREAK_GLASS");
});
test("ordinary role changes are proposals requiring approval and audit",()=>{
 assert.deepEqual(validateRoleChange({actorId:"root",targetId:"staff",currentRole:"platform-admin",nextRole:"hr-manager",activeSuperAdminCount:2}),{allowed:true,code:"PROPOSAL_ALLOWED",requiresApproval:true,auditRequired:true});
});
