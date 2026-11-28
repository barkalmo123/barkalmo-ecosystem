const text=v=>typeof v==="string"&&v.trim().length>0;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const TYPES=new Set(["full_time","part_time","contract","intern","temporary"]);
const STATUSES=new Set(["pending","accepted","approved_for_hire","declined","rejected"]);
function validate(event){
 if(!event||typeof event!=="object"||Array.isArray(event))fail("INVALID_EVENT","A structured Careers hire event is required.");
 if(event.type!=="careers.hire.approved"||event.schemaVersion!==1)fail("UNSUPPORTED_EVENT","Only version 1 approved-hire events are accepted.");
 const d=event.data;
 if(!d||typeof d!=="object"||Array.isArray(d))fail("INVALID_EVENT","Event data is required.");
 for(const key of ["handoffId","applicationId","offerId","candidateAccountId","vacancyId","positionId","departmentId","startDate","approvedBy","idempotencyKey"])if(!text(d[key]))fail("INVALID_EVENT","Required hire handoff fields are missing.");
 if(!TYPES.has(d.employmentType)||!STATUSES.has(d.offerStatus))fail("INVALID_EVENT","Employment type or offer status is invalid.");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.startDate)||Number.isNaN(Date.parse(d.startDate+"T00:00:00Z")))fail("INVALID_EVENT","A valid ISO start date is required.");
 if(d.offerStatus!=="accepted")fail("OFFER_NOT_ACCEPTED","HR handoff requires an accepted offer.");
 return Object.freeze({...d});
}
/**
 * Careers -> HR boundary. The event bus must authenticate the producer before calling
 * consume(); the idempotency store and HR adapter must be backed by durable services.
 * No shared database or direct table access is used.
 */
export function createCareersHrHandoff({idempotencyStore,hrOnboarding,audit,clock=()=>new Date()}={}){
 if(!idempotencyStore||typeof idempotencyStore.runOnce!=="function")throw new TypeError("A durable idempotencyStore.runOnce adapter is required.");
 if(!hrOnboarding||typeof hrOnboarding.createOnboardingCase!=="function")throw new TypeError("hrOnboarding.createOnboardingCase is required.");
 if(typeof audit!=="function")throw new TypeError("An audit adapter is required.");
 return Object.freeze({
  async consume(event,{producerVerified=false}={}){
   if(producerVerified!==true)fail("UNTRUSTED_PRODUCER","Careers event producer must be authenticated by the event gateway.");
   const d=validate(event);
   const result=await idempotencyStore.runOnce({key:"careers-hr:"+d.idempotencyKey,operation:async()=>{
    const onboarding=await hrOnboarding.createOnboardingCase({
     source:"careers",sourceHandoffId:d.handoffId,applicationId:d.applicationId,offerId:d.offerId,
     candidateAccountId:d.candidateAccountId,vacancyId:d.vacancyId,positionId:d.positionId,
     departmentId:d.departmentId,startDate:d.startDate,employmentType:d.employmentType,
     approvedBy:d.approvedBy,acceptedOffer:true
    });
    await audit({action:"careers.hr.onboarding_case_created",targetId:onboarding.id,sourceHandoffId:d.handoffId,occurredAt:clock().toISOString()});
    return Object.freeze({status:"processed",handoffId:d.handoffId,onboardingCaseId:onboarding.id});
   }});
   return result;
  }
 });
}
