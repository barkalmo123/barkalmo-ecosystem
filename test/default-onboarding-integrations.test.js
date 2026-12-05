import test from "node:test";
import assert from "node:assert/strict";
import {createHrOnboardingIntegrations} from "../src/hr/default-onboarding-integrations.js";

test("Careers bridge returns only a pending handoff backed by an accepted offer",async()=>{
 const calls=[];
 const centralPool={async query(sql,values){calls.push({sql,values});return {rows:[{id:"10000000-0000-4000-8000-000000000001",application_id:"a1",offer_id:"o1",applicant_id:"20000000-0000-4000-8000-000000000002",department_id:"30000000-0000-4000-8000-000000000003",position_id:null,status:"pending_hr_onboarding",offer_status:"accepted",responded_at:"2026-11-26T10:00:00Z"}],rowCount:1};}};
 const integrations=createHrOnboardingIntegrations({centralPool,platform:{access:{resolveAccess:async()=>({})}}});
 const handoff=await integrations.careersAdapter.getVerifiedAcceptedHireHandoff({handoffId:"10000000-0000-4000-8000-000000000001",serviceActor:{accountId:"internal"}});
 assert.equal(handoff.status,"pending_hr_onboarding");
 assert.equal(handoff.acceptedOffer.status,"accepted");
 assert.equal(handoff.positionId,"unassigned");
 assert.match(calls[0].sql,/o\.status='accepted'/);
 assert.match(calls[0].sql,/h\.status='pending_hr_onboarding'/);
});

test("Careers bridge marks receipt only for a still-pending handoff",async()=>{
 let queryText="";
 const centralPool={async query(sql){queryText=sql;return {rows:[{id:"handoff",status:"received_by_hr"}],rowCount:1};}};
 const integrations=createHrOnboardingIntegrations({centralPool,platform:{access:{resolveAccess:async()=>({})}}});
 const result=await integrations.careersAdapter.markHireHandoffReceived({handoffId:"handoff"});
 assert.equal(result.status,"received_by_hr");
 assert.match(queryText,/status='pending_hr_onboarding'/);
});

test("Careers is moved to hired only after HR receipt and an accepted offer",async()=>{
 const statements=[];
 const client={async query(sql,values=[]){statements.push({sql,values});if(sql.includes("select h.id,h.application_id"))return {rows:[{id:"h1",application_id:"a1",status:"received_by_hr",offer_status:"accepted",stage:"offered",version:4}],rowCount:1};if(sql.includes("update careers_private.hire_handoffs"))return {rows:[{id:"h1"}],rowCount:1};if(sql.includes("update careers_private.applications"))return {rows:[{id:"a1",stage:"hired",version:5}],rowCount:1};return {rows:[],rowCount:1};},release(){}};
 const centralPool={query:async()=>({rows:[]}),connect:async()=>client};
 const integrations=createHrOnboardingIntegrations({centralPool,platform:{access:{resolveAccess:async()=>({})}}});
 const result=await integrations.careersAdapter.markHireHandoffCompleted({handoffId:"h1",actorId:"123e4567-e89b-42d3-a456-426614174000"});
 assert.equal(result.applicationStage,"hired");
 assert.ok(statements.some(x=>x.sql.includes("application_stage_history")));
 assert.equal(statements[0].sql,"begin");
 assert.equal(statements.at(-1).sql,"commit");
});

test("HR candidate verification uses the central verified account registry",async()=>{
 let sql="";
 const centralPool={async query(query){sql=query;return {rowCount:1,rows:[{ok:1}]};}};
 const integrations=createHrOnboardingIntegrations({centralPool,platform:{access:{resolveAccess:async()=>({})}}});
 assert.equal(await integrations.identityAdapter.isVerifiedCandidate({accountId:"20000000-0000-4000-8000-000000000002"}),true);
 assert.match(sql,/identity_private\.accounts/);
 assert.match(sql,/verified_at is not null/);
});

test("HR activation creates an Employee role invitation for an existing verified candidate",async()=>{
 let received;
 const centralPool={async query(){return {rows:[{email:"candidate@example.com"}],rowCount:1};}};
 const platform={access:{resolveAccess:async()=>({})},identityService:{inviteEmployeeRoleFromHr:async input=>(received=input,{invitation:{id:"invite-hr-1",deliveryStatus:"queued"}})}};
 const integrations=createHrOnboardingIntegrations({centralPool,platform});
 const result=await integrations.identityAdapter.createActivationInvitation({actor:{accountId:"hr-1"},employeeId:"emp-1",candidateId:"candidate-1",idempotencyKey:"employee-onboarding:handoff-1"});
 assert.equal(result.invitationId,"invite-hr-1");
 assert.equal(received.actor.accountId,"hr-1");
 assert.equal(received.email,"candidate@example.com");
 assert.match(received.reason,/employee-onboarding:handoff-1/);
});

test("employee exit refuses to proceed while the linked account still has Super Admin authority",async()=>{
 const pool={async query(){return {rows:[{account_id:"acct-1"}],rowCount:1};}};
 const centralPool={async query(sql,values){assert.match(sql,/role_key='super-admin'/);assert.equal(values[0],"acct-1");return {rows:[{id:"assignment"}],rowCount:1};}};
 const integrations=createHrOnboardingIntegrations({pool,centralPool,platform:{access:{resolveAccess:async()=>({})}}});
 await assert.rejects(()=>integrations.identityAdapter.assertExitEligible({employeeId:"123e4567-e89b-42d3-a456-426614174000"}),error=>error.code==="ROOT_ADMIN_HANDOFF_REQUIRED");
});

test("employee exit revokes employment roles but preserves customer and tenant roles",async()=>{
 const pool={async query(){return {rows:[{account_id:"acct-1"}],rowCount:1};}};
 let statement,values;
 const centralPool={async query(sql,args){statement=sql;values=args;return {rows:[{id:"r1"},{id:"r2"}],rowCount:2};}};
 const integrations=createHrOnboardingIntegrations({pool,centralPool,platform:{access:{resolveAccess:async()=>({})}}});
 const result=await integrations.productAccessAdapter.revokeEmployeeMemberships({employeeId:"123e4567-e89b-42d3-a456-426614174000",actorId:"123e4567-e89b-42d3-a456-426614174001"});
 assert.equal(result.revokedMemberships,2);
 assert.match(statement,/role_key=any\(\$4::text\[\]\)/);
 assert.deepEqual(values[3],["employee","hr-manager","finance-manager","recruiter","cyber-operator"]);
 assert.doesNotMatch(statement,/role_key='customer'/);
});
