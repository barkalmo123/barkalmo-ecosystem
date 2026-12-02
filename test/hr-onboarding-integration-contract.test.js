import test from "node:test";
import assert from "node:assert/strict";
import {validateHrOnboardingIntegrations} from "../src/hr/onboarding-integration-contract.js";
const integrations=()=>({careersAdapter:{getVerifiedAcceptedHireHandoff:async()=>({})},careersServiceActor:{accountId:"careers-service"},identityAdapter:{isVerifiedCandidate:async()=>true,createActivationInvitation:async()=>({invitationId:"i"}),revokeAllSessions:async()=>({revoked:0})},productAccessAdapter:{revokeEmployeeMemberships:async()=>({revoked:0})},documentAdapter:{getPrivateFile:async()=>({status:"scanned_clean",visibility:"private"})}});
test("HR onboarding integration contract requires trusted Careers, identity and private-file adapters",()=>{
 const valid=validateHrOnboardingIntegrations(integrations());
 assert.equal(valid.careersServiceActor.accountId,"careers-service");
 assert.equal(typeof valid.productAccessAdapter.revokeEmployeeMemberships,"function");
 assert.equal(Object.isFrozen(valid),true);
});
test("HR onboarding integration contract rejects incomplete or caller-shaped adapters",()=>{
 assert.throws(()=>validateHrOnboardingIntegrations({}),/Careers accepted-hire verification/);
 assert.throws(()=>validateHrOnboardingIntegrations({...integrations(),careersServiceActor:{accountId:" "}}),/trusted Careers service actor/);
 assert.throws(()=>validateHrOnboardingIntegrations({...integrations(),identityAdapter:{}}),/Identity verification/);
 assert.throws(()=>validateHrOnboardingIntegrations({...integrations(),productAccessAdapter:{}}),/Product membership revocation/);
 assert.throws(()=>validateHrOnboardingIntegrations({...integrations(),documentAdapter:{}}),/Private document verification/);
});
