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
