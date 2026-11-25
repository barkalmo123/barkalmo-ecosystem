import test from "node:test";
import assert from "node:assert/strict";
import {createCareersHrHandoff} from "../src/integrations/careers-hr-handoff.js";
const event=(overrides={})=>({type:"careers.hire.approved",schemaVersion:1,data:{handoffId:"h-1",applicationId:"a-1",offerId:"o-1",candidateAccountId:"acct-1",vacancyId:"v-1",positionId:"p-1",departmentId:"d-1",startDate:"2027-01-05",employmentType:"full_time",approvedBy:"recruiter-1",offerStatus:"accepted",idempotencyKey:"hire:a-1:o-1",...overrides}});
function setup(){const calls=[];const service=createCareersHrHandoff({idempotencyStore:{runOnce:async({operation})=>operation()},hrOnboarding:{createOnboardingCase:async x=>(calls.push(x),{id:"onb-1"})},audit:async x=>calls.push(x),clock:()=>new Date("2026-11-25T12:00:00.000Z")});return {service,calls};}
test("rejects unauthenticated event producers",async()=>{const {service}=setup();await assert.rejects(()=>service.consume(event()),{code:"UNTRUSTED_PRODUCER"});});
test("requires accepted offer before HR onboarding",async()=>{const {service,calls}=setup();await assert.rejects(()=>service.consume(event({offerStatus:"pending"}),{producerVerified:true}),{code:"OFFER_NOT_ACCEPTED"});assert.equal(calls.length,0);});
test("creates HR onboarding case from accepted Careers handoff",async()=>{const {service,calls}=setup();const result=await service.consume(event(),{producerVerified:true});assert.deepEqual(result,{status:"processed",handoffId:"h-1",onboardingCaseId:"onb-1"});assert.equal(calls[0].source,"careers");assert.equal(calls[0].acceptedOffer,true);});
test("rejects missing identity and position references",async()=>{const {service}=setup();await assert.rejects(()=>service.consume(event({candidateAccountId:""}),{producerVerified:true}),{code:"INVALID_EVENT"});});
