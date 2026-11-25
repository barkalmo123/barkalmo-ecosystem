const MAX_BODY_BYTES=64*1024;
const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const response=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:JSON_HEADERS});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
async function readBody(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)return {};let value;try{value=JSON.parse(new TextDecoder().decode(bytes));}catch{return null;}return obj(value)?value:null;}
function query(search){return new URLSearchParams(search||"");}
async function csrf(verify,method,path,headers){if(["GET","HEAD","OPTIONS"].includes(method))return true;if(typeof verify!=="function")return false;try{return await verify({method,path,headers,origin:headers.get("origin")})===true;}catch{return false;}}
const fail=(status,code,message,requestId)=>response(status,{error:{code,message,requestId}});
function safeError(error,requestId,admin=false){const map=admin?{FORBIDDEN:403,INVALID_REQUEST:400,INVALID_VACANCY_BRIEF:400,INVALID_DRAFT:400,INVALID_APPROVAL:400,INVALID_TRANSITION:400,INVALID_INTERVIEW:400,INVALID_ASSESSMENT:400,INVALID_OFFER:400,INVALID_STAGE_TRANSITION:409,STALE_DRAFT:409,DRAFT_NOT_APPROVABLE:409,DRAFT_INCOMPLETE:409,WORKFORCE_APPROVAL_REQUIRED:409,OFFER_ACCEPTANCE_REQUIRED:409}:{FORBIDDEN:403,PROFILE_INCOMPLETE:409,STALE_PROFILE:409,DUPLICATE_APPLICATION:409,VACANCY_CLOSED:409,CV_CONSENT_REQUIRED:400,CV_FILE_NOT_READY:409,EXTRACTION_NOT_AVAILABLE:409,INVALID_PROFILE:400,INVALID_PROFILE_SECTION:400,INVALID_APPLICATION:400,INVALID_CV:400,INVALID_EXTRACTION:400,INVALID_EXTRACTION_SECTION:400};const status=map[error?.code]||500;return fail(status,status===500?"INTERNAL_ERROR":error.code,status===500?"The Careers request could not be completed.":error.message||"The Careers request could not be completed.",requestId);}
export function createCareersGatewayDispatch({workspaceService,profileService,recruitmentService,applicationRepository,adminProfileService,adminRecruitmentService,verifyCsrf}={}){
 for(const [n,s] of Object.entries({workspaceService,profileService,recruitmentService,applicationRepository,adminProfileService,adminRecruitmentService}))if(!s)throw new TypeError(n+" is required.");
 return async function dispatch(route,req){
  if(route.productId!=="careers"||!["careers-candidate-api","careers-admin-api"].includes(route.id))return fail(404,"ROUTE_NOT_FOUND","Careers route not found.",req.requestId);
  const accountId=req.identity?.subject;if(!str(accountId))return fail(401,"AUTHENTICATION_REQUIRED","Verified identity is required.",req.requestId);
  const method=req.method,path=req.pathname,headers=req.headers||new Headers(),admin=route.id==="careers-admin-api";
  if(!await csrf(verifyCsrf,method,path,headers))return fail(403,"CSRF_REJECTED","Request origin or CSRF proof was not accepted.",req.requestId);
  if(req.body instanceof Uint8Array&&req.body.byteLength>MAX_BODY_BYTES)return fail(413,"BODY_TOO_LARGE","Request body exceeds the Careers limit.",req.requestId);
  const body=await readBody(req.body);if(body===null)return fail(400,"INVALID_BODY","A valid JSON object is required.",req.requestId);
  const actor=Object.freeze({accountId,issuer:req.identity.issuer});
  try{
   if(!admin){
    if(method==="GET"&&path==="/api/careers/me/workspace")return response(200,{data:await workspaceService.getWorkspace({actor})});
    if(method==="GET"&&path==="/api/careers/me/profile")return response(200,{data:await profileService.getMyProfile({actor})});
    if(method==="PATCH"&&path==="/api/careers/me/profile"){if(!Number.isSafeInteger(body.expectedVersion)||!obj(body.patch))return fail(400,"INVALID_REQUEST","Profile patch and expectedVersion are required.",req.requestId);return response(200,{data:await workspaceService.updateProfile({actor,patch:body.patch,expectedVersion:body.expectedVersion})});}
    if(method==="GET"&&path==="/api/careers/me/matches")return response(200,{data:await workspaceService.getMyMatches({actor})});
    if(method==="GET"&&path==="/api/careers/vacancies")return response(200,{data:await workspaceService.listOpenVacancies()});
    if(method==="POST"&&path==="/api/careers/applications"){if(!str(body.vacancyId)||!obj(body.answers??{}))return fail(400,"INVALID_REQUEST","vacancyId and answers object are required.",req.requestId);return response(201,{data:await workspaceService.apply({actor,vacancyId:body.vacancyId,answers:body.answers??{}})});}
    const withdrawal=/^\/api\/careers\/applications\/([A-Za-z0-9_-]{1,100})\/withdraw$/.exec(path);
    if(method==="POST"&&withdrawal){if(!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","expectedVersion is required.",req.requestId);return response(200,{data:await workspaceService.withdraw({actor,applicationId:withdrawal[1],expectedVersion:body.expectedVersion})});}
    if(method==="POST"&&path==="/api/careers/me/cv/import"){if(body.consent!==true||!["fileId","mediaType","filename"].every(k=>str(body[k])))return fail(400,"CV_CONSENT_REQUIRED","Private file reference, metadata and explicit consent are required.",req.requestId);return response(202,{data:await profileService.importCv({actor,fileId:body.fileId,mediaType:body.mediaType,filename:body.filename,consent:true})});}
    if(method==="POST"&&path==="/api/careers/me/cv/confirm"){if(!str(body.extractionId)||!obj(body.sections)||!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","Extraction ID, selected sections and expectedVersion are required.",req.requestId);return response(200,{data:await profileService.confirmCvExtraction({actor,extractionId:body.extractionId,sections:body.sections,expectedVersion:body.expectedVersion})});}
   }else{
    if(method==="GET"&&path==="/api/admin/careers/applications"){const q=query(req.search);for(const k of q.keys())if(!["vacancyId","stage"].includes(k)||q.getAll(k).length!==1)return fail(400,"INVALID_QUERY","Unsupported query parameter.",req.requestId);return response(200,{data:await adminRecruitmentService.listApplications({actor,vacancyId:q.get("vacancyId")||null,stage:q.get("stage")||null})});}
    if(method==="POST"&&path==="/api/admin/careers/vacancy-drafts"){if(!obj(body.position)||!str(body.position.title)||!str(body.position.departmentId)||!str(body.requisitionId)||!obj(body.context??{}))return fail(400,"INVALID_REQUEST","Approved position, requisitionId and context are required.",req.requestId);return response(201,{data:await adminProfileService.generateVacancyDraft({actor,position:body.position,requisitionId:body.requisitionId,context:body.context??{}})});}
    const draft=/^\/api\/admin\/careers\/vacancy-drafts\/([A-Za-z0-9_-]{1,100})$/.exec(path);
    if(method==="PATCH"&&draft){if(!obj(body.patch)||!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","Draft patch and expectedVersion are required.",req.requestId);return response(200,{data:await adminProfileService.updateVacancyDraft({actor,draftId:draft[1],patch:body.patch,expectedVersion:body.expectedVersion})});}
    const approveDraft=/^\/api\/admin\/careers\/vacancy-drafts\/([A-Za-z0-9_-]{1,100})\/approve$/.exec(path);
    if(method==="POST"&&approveDraft){if(!Number.isSafeInteger(body.expectedVersion)||!str(body.closingAt)||!str(body.reason))return fail(400,"INVALID_REQUEST","Expected version, closingAt and reason are required.",req.requestId);return response(200,{data:await adminProfileService.approveVacancyDraft({actor,draftId:approveDraft[1],expectedVersion:body.expectedVersion,closingAt:body.closingAt,reason:body.reason,recruitmentService:adminRecruitmentService})});}
    const stage=/^\/api\/admin\/careers\/applications\/([A-Za-z0-9_-]{1,100})\/stage$/.exec(path);
    if(method==="POST"&&stage){if(!str(body.nextStage)||!Number.isSafeInteger(body.expectedVersion)||!str(body.reason))return fail(400,"INVALID_REQUEST","Stage, expectedVersion and reason are required.",req.requestId);return response(200,{data:await adminRecruitmentService.moveStage({actor,applicationId:stage[1],nextStage:body.nextStage,expectedVersion:body.expectedVersion,reason:body.reason})});}
    const interview=/^\/api\/admin\/careers\/applications\/([A-Za-z0-9_-]{1,100})\/interviews$/.exec(path);
    if(method==="POST"&&interview){if(!obj(body.interview))return fail(400,"INVALID_REQUEST","Interview details are required.",req.requestId);return response(201,{data:await adminRecruitmentService.scheduleInterview({actor,applicationId:interview[1],interview:body.interview})});}
    const assessment=/^\/api\/admin\/careers\/applications\/([A-Za-z0-9_-]{1,100})\/assessments$/.exec(path);
    if(method==="POST"&&assessment){if(!str(body.interviewId)||!Number.isFinite(body.score)||!Array.isArray(body.criteria)||!str(body.notes))return fail(400,"INVALID_REQUEST","Assessment fields are required.",req.requestId);return response(201,{data:await adminRecruitmentService.submitAssessment({actor,applicationId:assessment[1],interviewId:body.interviewId,score:body.score,criteria:body.criteria,notes:body.notes})});}
    const offer=/^\/api\/admin\/careers\/applications\/([A-Za-z0-9_-]{1,100})\/offers$/.exec(path);
    if(method==="POST"&&offer){if(!obj(body.offer)||!str(body.reason))return fail(400,"INVALID_REQUEST","Offer details and reason are required.",req.requestId);return response(201,{data:await adminRecruitmentService.createOffer({actor,applicationId:offer[1],offer:body.offer,reason:body.reason})});}
    const approveOffer=/^\/api\/admin\/careers\/offers\/([A-Za-z0-9_-]{1,100})\/approve$/.exec(path);
    if(method==="POST"&&approveOffer){if(!Number.isSafeInteger(body.expectedVersion)||!str(body.reason))return fail(400,"INVALID_REQUEST","Expected version and reason are required.",req.requestId);return response(200,{data:await adminRecruitmentService.approveOffer({actor,offerId:approveOffer[1],expectedVersion:body.expectedVersion,reason:body.reason})});}
    const hire=/^\/api\/admin\/careers\/applications\/([A-Za-z0-9_-]{1,100})\/hire-handoff$/.exec(path);
    if(method==="POST"&&hire){if(!str(body.offerId)||!str(body.reason))return fail(400,"INVALID_REQUEST","Accepted offer ID and reason are required.",req.requestId);return response(201,{data:await adminRecruitmentService.approveHireHandoff({actor,applicationId:hire[1],offerId:body.offerId,reason:body.reason})});}
   }
   return fail(404,"ROUTE_NOT_FOUND","Careers endpoint was not found.",req.requestId);
  }catch(error){return safeError(error,req.requestId,admin);}
 };
}
