import test from "node:test";
import assert from "node:assert/strict";
import {createHrOnboardingAdapter} from "../src/integrations/hr-onboarding-adapter.js";

test("re-reads and verifies the handoff through the HR onboarding service",async()=>{
 const calls=[];
 const adapter=createHrOnboardingAdapter({
  serviceActor:{accountId:"careers-hr-integration"},
  employeeOnboardingService:{receiveAcceptedHire:async input=>(calls.push(input),{id:"onb-42"})}
 });
 const result=await adapter.createOnboardingCase({source:"careers",sourceHandoffId:"handoff-42",candidateAccountId:"untrusted-from-event"});
 assert.equal(result.id,"onb-42");
 assert.deepEqual(calls,[{actor:{accountId:"careers-hr-integration"},handoffId:"handoff-42",reason:"Verified Careers accepted-offer event"}]);
});

test("rejects non-Careers or missing handoff references",async()=>{
 const adapter=createHrOnboardingAdapter({serviceActor:{accountId:"integration"},employeeOnboardingService:{receiveAcceptedHire:async()=>({id:"x"})}});
 await assert.rejects(()=>adapter.createOnboardingCase({source:"unknown",sourceHandoffId:"h"}),{code:"INVALID_HANDOFF"});
 await assert.rejects(()=>adapter.createOnboardingCase({source:"careers",sourceHandoffId:""}),{code:"INVALID_HANDOFF"});
});

test("requires persisted HR onboarding result",async()=>{
 const adapter=createHrOnboardingAdapter({serviceActor:{accountId:"integration"},employeeOnboardingService:{receiveAcceptedHire:async()=>null}});
 await assert.rejects(()=>adapter.createOnboardingCase({sourceHandoffId:"h"}),{code:"ONBOARDING_CREATE_FAILED"});
});
