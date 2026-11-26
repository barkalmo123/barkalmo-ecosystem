/**
 * Trusted bridge from the Careers event consumer into the HR-owned onboarding service.
 * HR re-reads the handoff from Careers and verifies acceptance; event payload fields are
 * never used as authority for candidate, position, department or employment data.
 */
const text=v=>typeof v==="string"&&v.trim().length>0;
export function createHrOnboardingAdapter({employeeOnboardingService,serviceActor}={}){
 if(!employeeOnboardingService||typeof employeeOnboardingService.receiveAcceptedHire!=="function")throw new TypeError("employeeOnboardingService.receiveAcceptedHire is required.");
 if(!serviceActor||!text(serviceActor.accountId))throw new TypeError("A verified HR integration service actor is required.");
 return Object.freeze({
  async createOnboardingCase({sourceHandoffId,source="careers"}={}){
   if(source!=="careers"||!text(sourceHandoffId))throw Object.assign(new Error("A Careers handoff reference is required."),{code:"INVALID_HANDOFF"});
   const result=await employeeOnboardingService.receiveAcceptedHire({
    actor:serviceActor,
    handoffId:sourceHandoffId,
    reason:"Verified Careers accepted-offer event"
   });
   if(!result||!text(result.id))throw Object.assign(new Error("HR onboarding service did not return a persisted case."),{code:"ONBOARDING_CREATE_FAILED"});
   return result;
  }
 });
}
