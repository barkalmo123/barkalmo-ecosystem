import test from "node:test";
import assert from "node:assert/strict";
import {buildLegacyLmsDryRunReport,collectLegacyLmsDryRun} from "../src/lms-school/legacy-dry-run.js";

test("legacy dry-run report contains aggregate counts and no raw personal or payment identifiers",()=>{
 const report=buildLegacyLmsDryRunReport({
  users:[{id:"u1",role:"student",email:"private@example.test"},{id:"u2",role:"teacher"}],
  payments:[{id:"p1",amount:"15000",reference:"secret-reference"}],
  attendance:[{id:"a1",kind:"student",ref:"u1"},{id:"a2",kind:"staff",ref:"u2"}],
  lessons:[{id:"l1",teacher_id:"u2"}],
  settings:[{key:"fee",value:"private-value"},{key:"logo",value:"private-logo"}],
  activity:[{id:"x1",user_id:"u1"}]
 });
 assert.equal(report.mode,"read-only-dry-run");
 assert.equal(report.source_tables.users.count,2);
 assert.deepEqual(report.source_tables.users.roles,{student:1,teacher:1});
 assert.equal(report.source_tables.payments.amount_total_kes,15000);
 assert.equal(report.source_tables.attendance.rows_matching_legacy_user,2);
 assert.equal(report.source_tables.lessons.rows_with_matching_teacher,1);
 assert.equal(report.source_tables.activity_log.rows_with_matching_actor,1);
 assert.deepEqual(report.source_tables.settings.keys,["fee","logo"]);
 const serialized=JSON.stringify(report);
 for(const secret of ["private@example.test","secret-reference","private-value","private-logo","u1","u2","p1"])
  assert.equal(serialized.includes(secret),false);
 assert.equal(report.safeguards.legacy_password_hashes_selected,false);
 assert.equal(report.safeguards.central_memberships_created,false);
});

test("legacy collector starts a read-only transaction, selects no password hashes, and always rolls back",async()=>{
 const calls=[];
 const fixtures={
  "public.users":[{id:"u1",role:"student"}],
  "public.payments":[],
  "public.attendance":[],
  "public.lessons":[],
  "public.settings":[],
  "public.activity_log":[]
 };
 const client={async query(sql){
  calls.push(sql);
  if(sql==="begin read only"||sql==="rollback")return {rows:[]};
  const table=Object.keys(fixtures).find(name=>sql.includes("from "+name));
  assert.ok(table,"unexpected query");
  assert.doesNotMatch(sql,/pw_hash|password_hash/i);
  return {rows:fixtures[table]};
 }};
 const report=await collectLegacyLmsDryRun(client);
 assert.equal(report.source_tables.users.count,1);
 assert.equal(calls[0],"begin read only");
 assert.equal(calls.at(-1),"rollback");
});

test("legacy collector rolls back when a source read fails",async()=>{
 const calls=[];
 const client={async query(sql){calls.push(sql);if(sql==="begin read only"||sql==="rollback")return {rows:[]};throw Object.assign(new Error("denied"),{code:"42501"});}};
 await assert.rejects(()=>collectLegacyLmsDryRun(client));
 assert.equal(calls.at(-1),"rollback");
});
