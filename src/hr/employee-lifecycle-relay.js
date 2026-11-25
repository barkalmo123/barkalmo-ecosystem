/**
 * Phase 39: privacy-minimised employee lifecycle outbox and cross-product relay.
 * HR owns the employee record. Consumers update their own product stores via adapters.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const EVENTS=new Set(["employee.created","employee.onboarding_started","employee.activated","employee.department_transferred","employee.status_changed","employee.exit_started","employee.terminated","employee.retired"]);
const CONSUMERS=["employee_dashboard","payroll","careers","collaboration","equipment","identity"];
const STATUSES=new Set(["onboarding","active","on_leave","resigned","terminated","retired"]);
const RIGHTS=Object.freeze({publish:"hr:employee-events:publish",dispatch:"hr:employee-events:dispatch",read:"hr:employee-events:read"});
const clean=(e)=>({
 employeeId:e.employeeId,eventType:e.eventType,lifecycleVersion:e.lifecycleVersion,
 status:e.status,departmentId:e.departmentId??null,positionId:e.positionId??null,
 managerEmployeeId:e.managerEmployeeId??null,effectiveAt:e.effectiveAt??null,
 sourceReference:e.sourceReference??null
});
export function createEmployeeLifecycleRelay({outboxRepository,consumerAdapters,authorization,audit,clock=()=>new Date()}={}){
 if(!outboxRepository||!consumerAdapters||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Outbox, consumer adapters, authorization and audit adapters are required.");
 for(const m of ["createIfAbsent","listDue","markDelivered","markFailed","getByIdempotencyKey"])if(typeof outboxRepository[m]!=="function")throw new TypeError("outboxRepository."+m+" is required.");
 for(const name of CONSUMERS)if(typeof consumerAdapters[name]?.applyEmployeeLifecycleEvent!=="function")throw new TypeError("consumerAdapters."+name+".applyEmployeeLifecycleEvent is required.");
 const permit=async(actor,right)=>{if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account required.");let ok=false;try{ok=await authorization({actor,permission:right});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");};
 const validate=(e)=>{if(!e||!text(e.employeeId)||!EVENTS.has(e.eventType)||!Number.isSafeInteger(e.lifecycleVersion)||e.lifecycleVersion<1||!STATUSES.has(e.status)||!text(e.idempotencyKey))fail("INVALID_EVENT","A valid employee lifecycle event and idempotency key are required.");if(e.effectiveAt!==null&&e.effectiveAt!==undefined&&!Number.isFinite(Date.parse(e.effectiveAt)))fail("INVALID_EVENT","effectiveAt must be a valid date-time.");return clean(e);};
 return Object.freeze({
  permissions:RIGHTS,
  async publish({actor,event}){await permit(actor,RIGHTS.publish);const safe=validate(event);const record={...safe,idempotencyKey:event.idempotencyKey,createdAt:clock().toISOString(),deliveryState:"pending",attempts:0};const stored=await outboxRepository.createIfAbsent({event:record});if(!stored)fail("OUTBOX_WRITE_FAILED","Lifecycle event could not be durably recorded.");await audit({actorId:actor.accountId,action:"employee.lifecycle_event_published",targetId:safe.employeeId,reason:safe.eventType,occurredAt:clock().toISOString()});return stored;},
  async dispatchDue({actor,limit=50}){await permit(actor,RIGHTS.dispatch);if(!Number.isSafeInteger(limit)||limit<1||limit>200)fail("INVALID_LIMIT","limit must be between 1 and 200.");const due=await outboxRepository.listDue({limit});const results=[];for(const item of due){const delivered=[];const failed=[];for(const name of CONSUMERS){if((item.deliveredConsumers||[]).includes(name)){delivered.push(name);continue;}try{await consumerAdapters[name].applyEmployeeLifecycleEvent({event:clean(item),idempotencyKey:item.idempotencyKey,source:"hr"});delivered.push(name);}catch(error){failed.push({consumer:name,code:text(error?.code)?error.code:"DELIVERY_FAILED"});}}if(failed.length){await outboxRepository.markFailed({eventId:item.id,expectedVersion:item.version,deliveredConsumers:delivered,failures:failed,nextAttemptAt:new Date(clock().getTime()+Math.min(3600000,30000*Math.max(1,item.attempts+1))).toISOString()});}else{await outboxRepository.markDelivered({eventId:item.id,expectedVersion:item.version,deliveredConsumers:delivered,deliveredAt:clock().toISOString()});}results.push({eventId:item.id,deliveredConsumers:delivered,failedConsumers:failed.map(x=>x.consumer),complete:failed.length===0});}return {processed:results.length,results};},
  async getStatus({actor,idempotencyKey}){await permit(actor,RIGHTS.read);if(!text(idempotencyKey))fail("INVALID_EVENT_ID","idempotencyKey is required.");return outboxRepository.getByIdempotencyKey({idempotencyKey});}
 });
}
export const EMPLOYEE_LIFECYCLE_EVENT_TYPES=Object.freeze([...EVENTS]);
export const EMPLOYEE_LIFECYCLE_CONSUMERS=Object.freeze([...CONSUMERS]);
