/** Administrative Careers HTTP boundary. Domain services remain the authorization authority. */
const fail=(status,code,message)=>({status,body:{error:{code,message}}});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
const MAX=64*1024;
export function createCareersAdminHttpApi({authenticate,verifyCsrf,profileService,recruitmentService}={}){
 if(typeof authenticate!=="function"||typeof verifyCsrf!=="function")throw new TypeError("Trusted authentication and CSRF/origin verification callbacks are required.");
 for(const [name,s] of Object.entries({profileService,recruitmentService}))if(!s)throw new TypeError(name+" is required.");
 const requiredProfile=["generateVacancyDraft","updateVacancyDraft","approveVacancyDraft"];
 const requiredRecruitment=["listApplications","moveStage","scheduleInterview","submitAssessment","createOffer","approveOffer","approveHireHandoff"];
 for(const m of requiredProfile)if(typeof profileService[m]!=="function")throw new TypeError("profileService."+m+" is required.");
 for(const m of requiredRecruitment)if(typeof recruitmentService[m]!=="function")throw new TypeError("recruitmentService."+m+" is required.");
 async function handle(req){
  const method=String(req?.method||"GET").toUpperCase(),path=String(req?.path||"/"),headers=req?.headers||{},body=req?.body??{};
  if(method!=="GET"&&method!=="HEAD"&&method!=="OPTIONS"){let ok=false;try{ok=await verifyCsrf({method,path,headers,origin:headers.origin||headers.Origin||null});}catch{}if(ok!==true)return fail(403,"CSRF_REJECTED","Request origin or CSRF proof was not accepted.");}
  const auth=headers.authorization||headers.Authorization||"",token=/^Bearer\s+(.+)$/i.exec(auth)?.[1];if(!token)return fail(401,"AUTH_REQUIRED","A valid access token is required.");
  let identity=null;try{identity=await authenticate(token,{audience:"barkalmo-api"});}catch{}if(!identity||!str(identity.subject))return fail(401,"AUTH_REQUIRED","The access token could not be verified.");
  if(new TextEncoder().encode(JSON.stringify(body)).length>MAX)return fail(413,"BODY_TOO_LARGE","Request body exceeds the permitted size.");
  const actor=Object.freeze({accountId:identity.subject,issuer:identity.issuer});
  try{
   if(method==="GET"&&path==="/api/admin/careers/applications"){const url=new URL("https://barkalmo.invalid"+(req.queryString?"?"+req.queryString:""));return {status:200,body:{data:await recruitmentService.listApplications({actor,vacancyId:url.searchParams.get("vacancyId")||null,stage:url.searchParams.get("stage")||null})}};}
   if(method==="POST"&&path==="/api/admin/careers/vacancy-drafts"){if(!obj(body.position)||!str(body.position.title)||!str(body.position.departmentId)||!str(body.requisitionId)||!obj(body.context??{}))return fail(400,"INVALID_REQUEST","Approved position details, requisitionId and context are required.");return {status:201,body:{data:await profileService.generateVacancyDraft({actor,position:body.position,requisitionId:body.requisitionId,context:body.context??{}})}};}
   const draft=/^\/api\/admin\/careers\/vacancy-drafts\/([^/]+)$/.exec(path);
   if(method==="PATCH"&&draft){if(!obj(body)||!obj(body.patch)||!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","Draft patch and expectedVersion are required.");return {status:200,body:{data:await profileService.updateVacancyDraft({actor,draftId:decodeURIComponent(draft[1]),patch:body.patch,expectedVersion:body.expectedVersion})}};}
   const approveDraft=/^\/api\/admin\/careers\/vacancy-drafts\/([^/]+)\/approve$/.exec(path);
   if(method==="POST"&&approveDraft){if(!obj(body)||!Number.isSafeInteger(body.expectedVersion)||!str(body.closingAt)||!str(body.reason))return fail(400,"INVALID_REQUEST","Expected version, closingAt and approval reason are required.");return {status:200,body:{data:await profileService.approveVacancyDraft({actor,draftId:decodeURIComponent(approveDraft[1]),expectedVersion:body.expectedVersion,closingAt:body.closingAt,reason:body.reason,recruitmentService})}};}
   const stage=/^\/api\/admin\/careers\/applications\/([^/]+)\/stage$/.exec(path);
   if(method==="POST"&&stage){if(!obj(body)||!str(body.nextStage)||!Number.isSafeInteger(body.expectedVersion)||!str(body.reason))return fail(400,"INVALID_REQUEST","Stage, expectedVersion and reason are required.");return {status:200,body:{data:await recruitmentService.moveStage({actor,applicationId:decodeURIComponent(stage[1]),nextStage:body.nextStage,expectedVersion:body.expectedVersion,reason:body.reason})}};}
   const interview=/^\/api\/admin\/careers\/applications\/([^/]+)\/interviews$/.exec(path);
   if(method==="POST"&&interview){if(!obj(body)||!obj(body.interview))return fail(400,"INVALID_REQUEST","Interview details are required.");return {status:201,body:{data:await recruitmentService.scheduleInterview({actor,applicationId:decodeURIComponent(interview[1]),interview:body.interview})}};}
   const assessment=/^\/api\/admin\/careers\/applications\/([^/]+)\/assessments$/.exec(path);
   if(method==="POST"&&assessment){if(!obj(body)||!str(body.interviewId)||!Number.isFinite(body.score)||!Array.isArray(body.criteria)||!str(body.notes))return fail(400,"INVALID_REQUEST","Interview ID, score, criteria and notes are required.");return {status:201,body:{data:await recruitmentService.submitAssessment({actor,applicationId:decodeURIComponent(assessment[1]),interviewId:body.interviewId,score:body.score,criteria:body.criteria,notes:body.notes})}};}
   const offer=/^\/api\/admin\/careers\/applications\/([^/]+)\/offers$/.exec(path);
   if(method==="POST"&&offer){if(!obj(body)||!obj(body.offer)||!str(body.reason))return fail(400,"INVALID_REQUEST","Offer details and reason are required.");return {status:201,body:{data:await recruitmentService.createOffer({actor,applicationId:decodeURIComponent(offer[1]),offer:body.offer,reason:body.reason})}};}
   const approveOffer=/^\/api\/admin\/careers\/offers\/([^/]+)\/approve$/.exec(path);
   if(method==="POST"&&approveOffer){if(!obj(body)||!Number.isSafeInteger(body.expectedVersion)||!str(body.reason))return fail(400,"INVALID_REQUEST","Expected version and approval reason are required.");return {status:200,body:{data:await recruitmentService.approveOffer({actor,offerId:decodeURIComponent(approveOffer[1]),expectedVersion:body.expectedVersion,reason:body.reason})}};}
   const hire=/^\/api\/admin\/careers\/applications\/([^/]+)\/hire-handoff$/.exec(path);
   if(method==="POST"&&hire){if(!obj(body)||!str(body.offerId)||!str(body.reason))return fail(400,"INVALID_REQUEST","Accepted offer ID and handoff reason are required.");return {status:201,body:{data:await recruitmentService.approveHireHandoff({actor,applicationId:decodeURIComponent(hire[1]),offerId:body.offerId,reason:body.reason})}};}
   return fail(404,"NOT_FOUND","Careers administration endpoint was not found.");
  }catch(error){const map={AUTH_REQUIRED:401,FORBIDDEN:403,INVALID_REQUEST:400,INVALID_VACANCY_BRIEF:400,INVALID_DRAFT:400,INVALID_APPROVAL:400,INVALID_TRANSITION:400,INVALID_INTERVIEW:400,INVALID_ASSESSMENT:400,INVALID_OFFER:400,INVALID_STAGE_TRANSITION:409,STALE_DRAFT:409,DRAFT_NOT_APPROVABLE:409,DRAFT_INCOMPLETE:409,WORKFORCE_APPROVAL_REQUIRED:409,OFFER_ACCEPTANCE_REQUIRED:409};const status=map[error?.code]||500;return fail(status,status===500?"INTERNAL_ERROR":error.code,status===500?"The request could not be completed.":error.message||"The request could not be completed.");}
 }
 return Object.freeze({handle});
}
