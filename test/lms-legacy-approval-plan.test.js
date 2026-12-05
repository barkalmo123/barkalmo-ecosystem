import test from "node:test";
import assert from "node:assert/strict";
import {buildLegacyLmsApprovalPlan} from "../src/lms-school/legacy-approval-plan.js";

test("approval plan links only unique active central identities and never grants membership or ownership",()=>{
 const plan=buildLegacyLmsApprovalPlan({
  users:[
   {id:"u-student",email:"student@example.test",role:"student"},
   {id:"u-teacher",email:"teacher@example.test",role:"teacher"},
   {id:"u-board",email:"board@example.test",role:"board"},
   {id:"u-root",email:"root@example.test",role:"superadmin"}
  ],
  centralAccounts:[
   {id:"a1",email:" STUDENT@example.test ",status:"active"},
   {id:"a2",email:"root@example.test",status:"active"},
   {id:"a3",email:"teacher@example.test",status:"suspended"}
  ]
 });
 assert.equal(plan.identity.total,4);
 assert.equal(plan.identity.links[0].linkStatus,"matched_pending_approval");
 assert.equal(plan.identity.links[0].centralAccountId,"a1");
 assert.equal(plan.identity.links[1].linkStatus,"invitation_or_manual_link_required");
 assert.equal(plan.identity.links[2].linkStatus,"invitation_or_manual_link_required");
 assert.equal(plan.identity.links[3].proposedMembershipRole,null);
 assert.equal(plan.identity.links[3].grantsSchoolOwnership,false);
 assert.equal(plan.identity.membershipWrites,0);
 assert.equal(plan.tenant.status,"not_created");
 assert.equal(plan.safeguards.ownerGranted,false);
 assert.equal(JSON.stringify(plan).includes("student@example.test"),false);
});

test("duplicate active identity matches are held for manual review",()=>{
 const plan=buildLegacyLmsApprovalPlan({
  users:[{id:"u1",email:"same@example.test",role:"teacher"}],
  centralAccounts:[
   {id:"a1",email:"same@example.test",status:"active"},
   {id:"a2",email:"SAME@example.test",status:"active"}
  ]
 });
 assert.equal(plan.identity.links[0].linkStatus,"ambiguous_manual_review");
 assert.equal(plan.identity.links[0].centralAccountId,null);
});

test("student and teacher attendance are routed to separate archive destinations",()=>{
 const plan=buildLegacyLmsApprovalPlan({
  users:[{id:"u1",email:"x@example.test",role:"student"},{id:"u2",email:"y@example.test",role:"teacher"}],
  attendance:[
   {id:"att1",kind:"student",ref:"u1"},
   {id:"att2",kind:"teacher",ref:"u2"},
   {id:"att3",kind:"unknown",ref:"missing"}
  ]
 });
 assert.equal(plan.attendance.proposedDestinations.student,1);
 assert.equal(plan.attendance.proposedDestinations.teacher,1);
 assert.equal(plan.attendance.proposedDestinations.manualReview,1);
 assert.equal(plan.attendance.records.every(row=>row.writes===false),true);
});

test("lesson, activity and historical payment are archive-only with no settlement",()=>{
 const plan=buildLegacyLmsApprovalPlan({
  users:[{id:"u1",email:"x@example.test",role:"teacher"}],
  lessons:[{id:"l1",teacher_id:"u1",cls:"Form 2",str:"East",subject:"Math",slot:"Mon 8am"}],
  activity:[{id:"log1",user_id:"u1",name:"private name",detail:"private detail"}],
  payments:[{id:"p1",amount:"15000",reference:"secret"}],
  settings:[{key:"fee",value:"private"}]
 });
 assert.equal(plan.lessons.records[0].destination,"school_lessons");
 assert.equal(plan.lessons.records[0].teacherExists,true);
 assert.equal(plan.historicalActivity.total,1);
 assert.equal(plan.historicalActivity.destination,"school_legacy_activity");
 assert.equal(plan.historicalActivity.currentAuditEventsCreated,0);
 assert.equal(plan.historicalPayments.amountTotalKes,15000);
 assert.equal(plan.historicalPayments.liveInvoicesCreated,0);
 assert.equal(plan.historicalPayments.providerSettlementAttempted,false);
 const serialized=JSON.stringify(plan);
 for(const secret of ["private name","private detail","secret","private","x@example.test"])
  assert.equal(serialized.includes(secret),false);
 assert.equal(plan.safeguards.centralDatabaseModified,false);
});
