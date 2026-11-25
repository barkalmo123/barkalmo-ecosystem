/**
 * Accounting period administration. All access decisions come from trusted server-side authorization.
 * The repository is responsible for row locks, optimistic versions, close checks, audit and outbox atomicity.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const RIGHTS=Object.freeze({read:"finance:period:read",manage:"finance:period:manage",reopen:"finance:period:reopen"});
export function createAccountingPeriodControl({periodRepository,authorization,audit}={}){
 if(typeof periodRepository?.create!=="function"||typeof periodRepository?.get!=="function"||typeof periodRepository?.list!=="function"||typeof periodRepository?.close!=="function"||typeof periodRepository?.reopen!=="function"||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Accounting period repository, authorization and audit adapters are required.");
 async function permit(actor,permission){if(!actor||!txt(actor.accountId))fail("AUTH_REQUIRED","Verified finance identity is required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Accounting period permission denied.");}
 return Object.freeze({
  permissions:RIGHTS,
  async list({actor,limit=100}){await permit(actor,RIGHTS.read);if(!Number.isInteger(limit)||limit<1||limit>500)fail("INVALID_LIMIT","Limit must be between 1 and 500.");return periodRepository.list({limit});},
  async create({actor,periodStart,periodEnd,reason}){await permit(actor,RIGHTS.manage);if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(periodStart??"")||!/^\\d{4}-\\d{2}-\\d{2}$/.test(periodEnd??"")||periodEnd<periodStart||!txt(reason))fail("INVALID_PERIOD","Valid non-overlapping period dates and a reason are required.");return periodRepository.create({periodStart,periodEnd,actorId:actor.accountId,reason});},
  async close({actor,periodId,expectedVersion,reason}){await permit(actor,RIGHTS.manage);if(!txt(periodId)||!Number.isInteger(expectedVersion)||!txt(reason))fail("INVALID_CLOSE","Period, expected version and close reason are required.");const period=await periodRepository.get({periodId});if(!period||period.status!=="open"||period.version!==expectedVersion)fail("PERIOD_CONFLICT","Only the current open period can be closed.");const result=await periodRepository.close({periodId,actorId:actor.accountId,reason,expectedVersion});await audit({actorId:actor.accountId,eventType:"finance.period.close_requested",targetId:periodId,reason});return result;},
  async reopen({actor,periodId,expectedVersion,reason}){await permit(actor,RIGHTS.reopen);if(!txt(periodId)||!Number.isInteger(expectedVersion)||!txt(reason))fail("INVALID_REOPEN","Period, expected version and documented reason are required.");const period=await periodRepository.get({periodId});if(!period||period.status!=="closed"||period.version!==expectedVersion)fail("PERIOD_REOPEN_DENIED","Only the current closed period can be reopened.");const result=await periodRepository.reopen({periodId,actorId:actor.accountId,reason,expectedVersion});await audit({actorId:actor.accountId,eventType:"finance.period.reopen_requested",targetId:periodId,reason});return result;}
 });
}
