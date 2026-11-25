const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const ID=/^[a-z0-9][a-z0-9._-]{1,79}$/;
const CATEGORIES=new Set(["identity","access","hr","finance","careers","commerce","security","system"]);
const SEVERITIES=new Set(["info","low","medium","high","critical"]);
const SENSITIVE=/(password|secret|token|credential|email|phone|mobile|address|salary|gross|netpay|amount|bank|accountnumber|cv|resume|hobby|birth|national|passport|candidate.?name)/i;
function safeMetadata(value){
 if(!value||typeof value!=="object"||Array.isArray(value))fail("INVALID_EVENT","Metadata must be an object.");
 const entries=Object.entries(value);if(entries.length>12)fail("INVALID_EVENT","Metadata has too many fields.");
 const out={};for(const [key,item] of entries){if(!/^[a-z][a-zA-Z0-9_]{0,39}$/.test(key)||SENSITIVE.test(key))fail("SENSITIVE_METADATA","Sensitive metadata is not accepted.");if(!(typeof item==="string"&&item.length<=160||typeof item==="number"&&Number.isFinite(item)||typeof item==="boolean"||item===null))fail("INVALID_EVENT","Metadata values must be short scalar values.");if(typeof item==="string"&&(/@/.test(item)||/\b\+?\d[\d ()-]{7,}\b/.test(item)))fail("SENSITIVE_METADATA","Metadata appears to contain personal contact data.");out[key]=item;}return out;
}
function safeRef(v){if(v===null||v===undefined)return null;if(typeof v!=="string"||!/^ref_[a-zA-Z0-9_-]{8,80}$/.test(v))fail("INVALID_EVENT","Actor and target references must be pseudonymous references.");return v;}
function safeSummary(v){if(!text(v)||v.length>240||/@/.test(v)||/\b\+?\d[\d ()-]{7,}\b/.test(v))fail("INVALID_EVENT","Summary must be short and must not contain personal contact data.");return v.trim();}
export function createAuditSecurityService({repository,verifyProducer,resolveAccess,resolveDepartmentScope,clock=()=>new Date().toISOString()}={}){
 if(!repository||typeof repository.appendEvent!=="function"||typeof repository.listEvents!=="function"||typeof repository.getSecurityOverview!=="function")throw new TypeError("Audit repository is required.");
 if(typeof verifyProducer!=="function"||typeof resolveAccess!=="function"||typeof resolveDepartmentScope!=="function")throw new TypeError("Trusted producer and access resolvers are required.");
 async function access(actor,capability){if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account identity is required.");const a=await resolveAccess({accountId:actor.accountId});if(!a||!Array.isArray(a.capabilities)||!a.capabilities.includes(capability))fail("FORBIDDEN","You do not have permission for this audit operation.");return a;}
 async function scope(actor){const s=await resolveDepartmentScope({accountId:actor.accountId});if(!s||typeof s.allDepartments!=="boolean"||!Array.isArray(s.departmentIds))fail("ACCESS_UNAVAILABLE","Department scope is unavailable.");return s;}
 return Object.freeze({
  async ingest({rawBody,producerId,signature,timestamp}={}){
   if(!(rawBody instanceof Uint8Array)||rawBody.length<2||rawBody.length>32768)fail("INVALID_EVENT","Event body size is invalid.");
   const verified=await verifyProducer({producerId,signature,timestamp,rawBody});
   if(!verified||verified.verified!==true||verified.producerId!==producerId||!(/^[a-z0-9][a-z0-9-]{1,62}$/.test(verified.productId))||!Number.isInteger(verified.keyVersion))fail("PRODUCER_UNVERIFIED","A valid signed product event is required.");
   let body;try{body=JSON.parse(new TextDecoder().decode(rawBody));}catch{fail("INVALID_EVENT","Event body must be valid JSON.");}
   if(!body||typeof body!=="object"||Array.isArray(body))fail("INVALID_EVENT","Event body must be an object.");
   const allowed=["idempotencyKey","eventType","category","severity","actorRef","targetRef","departmentId","summary","metadata","occurredAt"];
   if(Object.keys(body).some(k=>!allowed.includes(k)))fail("INVALID_EVENT","Event contains unsupported fields.");
   if(!text(body.idempotencyKey)||body.idempotencyKey.length>160||body.idempotencyKey.length<8||!text(body.eventType)||!ID.test(body.eventType)||!CATEGORIES.has(body.category)||!SEVERITIES.has(body.severity)||!text(body.occurredAt)||!Number.isFinite(Date.parse(body.occurredAt)))fail("INVALID_EVENT","Event fields are invalid.");
   if(body.departmentId!==undefined&&body.departmentId!==null&&!ID.test(body.departmentId))fail("INVALID_EVENT","Department reference is invalid.");
   const event={producerId,productId:verified.productId,idempotencyKey:body.idempotencyKey,eventType:body.eventType,category:body.category,severity:body.severity,actorRef:safeRef(body.actorRef),targetRef:safeRef(body.targetRef),departmentId:body.departmentId??null,summary:safeSummary(body.summary),metadata:safeMetadata(body.metadata??{}),occurredAt:new Date(body.occurredAt).toISOString(),receivedAt:clock()};
   return repository.appendEvent(event);
  },
  async listEvents({actor,filters={}}={}){
   const a=await access(actor,"admin:audit:read");const s=await scope(actor);
   const allowed=new Set(["identity","access","hr","finance","careers","commerce","security","system"]);
   let categories=[...allowed],departmentIds=null;
   if(!a.capabilities.includes("admin:audit:read"))fail("FORBIDDEN","Audit access is required.");
   if(!s.allDepartments) { categories=[];if(a.capabilities.includes("hr:employees:read"))categories.push("hr");if(a.capabilities.includes("finance:dashboard:read"))categories.push("finance");departmentIds=s.departmentIds; }
   if(filters.category&&!categories.includes(filters.category))fail("FORBIDDEN","The requested audit category is outside your scope.");
   const normalized={...filters,categories:filters.category?[filters.category]:categories,departmentIds,limit:filters.limit??50};
   return repository.listEvents(normalized);
  },
  async securityOverview({actor}={}){
   const a=await access(actor,"admin:security:read");const s=await scope(actor);
   if(!a.capabilities.includes("admin:security:read"))fail("FORBIDDEN","Security operations access is required.");
   return repository.getSecurityOverview({departmentIds:s.allDepartments?null:s.departmentIds,since:new Date(Date.parse(clock())-24*60*60*1000).toISOString()});
  }
 });
}
