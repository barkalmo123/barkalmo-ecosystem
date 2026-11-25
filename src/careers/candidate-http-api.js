/**
 * Framework-neutral HTTP boundary for the Careers candidate workspace.
 * Mount this handler in the selected server only after wiring trusted identity,
 * CSRF/origin protection and database-backed Careers adapters.
 */
const fail=(status,code,message)=>({status,body:{error:{code,message}}});
const isObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const text=value=>typeof value==="string"&&value.trim().length>0;
const SAFE_METHODS=new Set(["GET","HEAD","OPTIONS"]);
const MAX_BODY_BYTES=64*1024;
function bodySize(value){try{return new TextEncoder().encode(JSON.stringify(value??{})).length;}catch{return Infinity;}}
export function createCandidateHttpApi({authenticate,verifyCsrf,workspaceService,profileService,recruitmentService,applicationRepository}={}){
 for(const [name,fn] of Object.entries({authenticate,verifyCsrf}))if(typeof fn!=="function")throw new TypeError(name+" callback is required.");
 for(const [name,service] of Object.entries({workspaceService,profileService,recruitmentService,applicationRepository}))if(!service)throw new TypeError(name+" is required.");
 const methods={
  getWorkspace:typeof workspaceService.getWorkspace==="function",
  updateProfile:typeof workspaceService.updateProfile==="function",
  matches:typeof workspaceService.getMyMatches==="function",
  vacancies:typeof workspaceService.listOpenVacancies==="function",
  apply:typeof workspaceService.apply==="function",
  withdraw:typeof workspaceService.withdraw==="function",
  importCv:typeof profileService.importCv==="function",
  confirmCv:typeof profileService.confirmCvExtraction==="function"
 };
 if(Object.values(methods).some(v=>!v))throw new TypeError("Candidate services do not implement the required workspace operations.");
 async function handle(request){
  const method=String(request?.method||"GET").toUpperCase();
  const path=String(request?.path||"/");
  const headers=request?.headers||{};
  if(!SAFE_METHODS.has(method)){
   let csrf=false;try{csrf=await verifyCsrf({method,path,headers,origin:headers.origin||headers.Origin||null});}catch{}
   if(csrf!==true)return fail(403,"CSRF_REJECTED","Request origin or CSRF proof was not accepted.");
  }
  const raw=headers.authorization||headers.Authorization||"";
  const match=/^Bearer\s+(.+)$/i.exec(raw);
  if(!match)return fail(401,"AUTH_REQUIRED","A valid access token is required.");
  let identity=null;try{identity=await authenticate(match[1],{audience:"barkalmo-api"});}catch{}
  if(!identity||!text(identity.subject))return fail(401,"AUTH_REQUIRED","The access token could not be verified.");
  const actor=Object.freeze({accountId:identity.subject,issuer:identity.issuer});
  const body=request?.body??{};
  if(bodySize(body)>MAX_BODY_BYTES)return fail(413,"BODY_TOO_LARGE","Request body exceeds the permitted size.");
  try{
   if(method==="GET"&&path==="/api/careers/me/workspace")return {status:200,body:{data:await workspaceService.getWorkspace({actor})}};
   if(method==="GET"&&path==="/api/careers/me/profile")return {status:200,body:{data:await profileService.getMyProfile({actor})}};
   if(method==="PATCH"&&path==="/api/careers/me/profile"){
    if(!isObject(body)||!Number.isSafeInteger(body.expectedVersion)||!isObject(body.patch))return fail(400,"INVALID_REQUEST","Profile patch and expectedVersion are required.");
    return {status:200,body:{data:await workspaceService.updateProfile({actor,patch:body.patch,expectedVersion:body.expectedVersion})}};
   }
   if(method==="GET"&&path==="/api/careers/me/matches")return {status:200,body:{data:await workspaceService.getMyMatches({actor})}};
   if(method==="GET"&&path==="/api/careers/vacancies")return {status:200,body:{data:await workspaceService.listOpenVacancies()}};
   if(method==="POST"&&path==="/api/careers/applications"){
    if(!isObject(body)||!text(body.vacancyId)||!isObject(body.answers??{}))return fail(400,"INVALID_REQUEST","vacancyId and answers object are required.");
    return {status:201,body:{data:await workspaceService.apply({actor,vacancyId:body.vacancyId,answers:body.answers??{}})}};
   }
   const withdraw=/^\/api\/careers\/applications\/([^/]+)\/withdraw$/.exec(path);
   if(method==="POST"&&withdraw){
    if(!isObject(body)||!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","expectedVersion is required.");
    return {status:200,body:{data:await workspaceService.withdraw({actor,applicationId:decodeURIComponent(withdraw[1]),expectedVersion:body.expectedVersion})}};
   }
   if(method==="POST"&&path==="/api/careers/me/cv/import"){
    if(!isObject(body)||body.consent!==true||!["fileId","mediaType","filename"].every(k=>text(body[k])))return fail(400,"CV_CONSENT_REQUIRED","Private file reference, metadata and explicit consent are required.");
    return {status:202,body:{data:await profileService.importCv({actor,fileId:body.fileId,mediaType:body.mediaType,filename:body.filename,consent:true})}};
   }
   if(method==="POST"&&path==="/api/careers/me/cv/confirm"){
    if(!isObject(body)||!text(body.extractionId)||!isObject(body.sections)||!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","Extraction ID, selected sections and expectedVersion are required.");
    return {status:200,body:{data:await profileService.confirmCvExtraction({actor,extractionId:body.extractionId,sections:body.sections,expectedVersion:body.expectedVersion})}};
   }
   return fail(404,"NOT_FOUND","Careers endpoint was not found.");
  }catch(error){
   const known=new Map([["AUTH_REQUIRED",401],["FORBIDDEN",403],["PROFILE_INCOMPLETE",409],["STALE_PROFILE",409],["DUPLICATE_APPLICATION",409],["VACANCY_CLOSED",409],["CV_CONSENT_REQUIRED",400],["CV_FILE_NOT_READY",409],["EXTRACTION_NOT_AVAILABLE",409],["INVALID_PROFILE",400],["INVALID_PROFILE_SECTION",400],["INVALID_APPLICATION",400],["INVALID_CV",400],["INVALID_EXTRACTION",400],["INVALID_EXTRACTION_SECTION",400]]);
   const status=known.get(error?.code)||500;
   return fail(status,status===500?"INTERNAL_ERROR":error.code,status===500?"The request could not be completed.":error.message||"The request could not be completed.");
  }
 }
 return Object.freeze({handle});
}
