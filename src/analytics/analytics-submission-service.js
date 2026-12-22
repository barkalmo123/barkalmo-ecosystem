import {randomUUID,createHash} from "node:crypto";
import {evaluateEcosystemAnalyticsAccess} from "./analytics-access.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MODULE=/^[a-z0-9][a-z0-9-]{1,79}$/;
const MAX_BYTES=8*1024*1024;
const TYPES=Object.freeze({csv:"text/csv",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",json:"application/json",pdf:"application/pdf"});
const safeName=value=>{if(typeof value!=="string")fail("INVALID_FILE","A file name is required.");const name=value.normalize("NFKC").trim().replace(/[^A-Za-z0-9._-]/g,"_").replace(/^\.+/,"").slice(0,120);if(!name||name==="."||name==="..")fail("INVALID_FILE","The file name is invalid.");return name;};
const dateOnly=value=>{if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const parsed=new Date(value+"T00:00:00Z");return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;};
const mimeFor=name=>TYPES[name.split(".").pop().toLowerCase()]||null;
function validateFileBytes(bytes,mimeType){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>MAX_BYTES)fail("INVALID_FILE","Files must be between 1 byte and 8 MiB.");
 if(mimeType==="application/pdf"&&!(bytes.length>=5&&String.fromCharCode(...bytes.slice(0,5))==="%PDF-"))fail("FILE_SIGNATURE_INVALID","The PDF signature is invalid.");
 if(mimeType==="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"&&!(bytes.length>=4&&bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===0x03&&bytes[3]===0x04))fail("FILE_SIGNATURE_INVALID","The XLSX archive signature is invalid.");
 if(mimeType==="text/csv"||mimeType==="application/json"){
  if(bytes.includes(0))fail("FILE_SIGNATURE_INVALID","The text file contains binary data.");
  const decoded=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if(mimeType==="application/json"){let parsed;try{parsed=JSON.parse(decoded);}catch{fail("FILE_CONTENT_INVALID","The JSON file is malformed.");}if(parsed===null||typeof parsed!=="object")fail("FILE_CONTENT_INVALID","The JSON file must contain an object or array.");}
  if(mimeType==="text/csv"&&!decoded.trim())fail("FILE_CONTENT_INVALID","The CSV file is empty.");
 }
}
function rowShape(row){return {id:row.id,moduleId:row.module_id,departmentId:row.department_id,periodStart:row.period_start,periodEnd:row.period_end,title:row.title,description:row.description,fileName:row.original_file_name,mimeType:row.mime_type,sizeBytes:Number(row.size_bytes),sha256:row.sha256,status:row.status,scannerVerdict:row.scanner_verdict,reviewNotes:row.review_notes,reviewedAt:row.reviewed_at,version:row.version,createdAt:row.created_at,updatedAt:row.updated_at};}
export function createAnalyticsSubmissionService({pool,storage,scanner,resolveActor,fetchImpl=fetch,idFactory=randomUUID,clock=()=>new Date()}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveActor!=="function")throw new TypeError("Analytics submissions require the shared PostgreSQL pool and trusted actor resolver.");
 async function actorFor(accountId,action,moduleId,departmentId){
  if(typeof accountId!=="string"||!accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
  if(!MODULE.test(moduleId))fail("INVALID_MODULE","A valid analytics module is required.");
  const actor=await resolveActor({accountId});
  evaluateEcosystemAnalyticsAccess({actor,action,moduleId,departmentId});
  if(!actor.isSuperAdmin&&(!departmentId||(!actor.scope.departmentIds.includes("*")&&!actor.scope.departmentIds.includes(departmentId))))fail("DEPARTMENT_SCOPE_DENIED","This submission must belong to one of your assigned departments.");
  return actor;
 }
 async function tx(work){const client=await pool.connect();try{await client.query("BEGIN");const result=await work(client);await client.query("COMMIT");return result;}catch(error){await client.query("ROLLBACK").catch(()=>{});throw error;}finally{client.release?.();}}
 async function event(client,{submissionId,actorAccountId,eventType,details={}}){await client.query("insert into analytics_private.analysis_submission_events(id,submission_id,actor_account_id,event_type,details) values($1,$2,$3,$4,$5::jsonb)",[idFactory(),submissionId,actorAccountId,eventType,JSON.stringify(details)]);}
 async function getRow(id){if(!UUID.test(id||""))fail("INVALID_SUBMISSION","Submission ID is invalid.");const q=await pool.query("select * from analytics_private.analysis_submissions where id=$1",[id]);if(!q.rowCount)fail("SUBMISSION_NOT_FOUND","The analysis submission was not found.");return q.rows[0];}
 function requireStorage(){if(!storage||typeof storage.createUploadUrl!=="function"||typeof storage.headObject!=="function"||typeof storage.createReadUrl!=="function"||typeof storage.createDownloadUrl!=="function"||typeof storage.deleteObject!=="function")fail("STORAGE_UNAVAILABLE","Private analytics submission storage is not configured.");}
 return Object.freeze({
  async initUpload({accountId,submission={}}={}){
   if(!submission||typeof submission!=="object"||Array.isArray(submission)||Object.keys(submission).some(key=>!["moduleId","departmentId","periodStart","periodEnd","title","description","fileName","mimeType","sizeBytes"].includes(key)))fail("INVALID_SUBMISSION","Submission metadata is invalid.");
   if(submission.departmentId!==undefined&&submission.departmentId!==null&&(typeof submission.departmentId!=="string"||submission.departmentId.trim().length>128))fail("INVALID_SUBMISSION","Department scope is invalid.");
   const moduleId=submission.moduleId,departmentId=submission.departmentId??null,actor=await actorFor(accountId,"upload",moduleId,departmentId);
   requireStorage();
   const title=typeof submission.title==="string"?submission.title.trim():"",description=typeof submission.description==="string"?submission.description.trim():"";
   if(title.length<3||title.length>160||description.length>2000)fail("INVALID_SUBMISSION","Submission title or description is invalid.");
   if(!dateOnly(submission.periodStart)||!dateOnly(submission.periodEnd)||submission.periodEnd<submission.periodStart)fail("INVALID_PERIOD","A valid report period is required.");
   const fileName=safeName(submission.fileName),mimeType=mimeFor(fileName),sizeBytes=submission.sizeBytes;
   if(!mimeType||mimeType!==submission.mimeType||!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>MAX_BYTES)fail("INVALID_FILE","Upload a CSV, XLSX, JSON or PDF file no larger than 8 MiB.");
   const id=idFactory(),storageKey="analytics-submissions/"+moduleId+"/"+id;
   const signed=await storage.createUploadUrl({objectKey:storageKey,contentType:mimeType,maxBytes:sizeBytes,expiresInSeconds:300});
   await tx(async client=>{
    await client.query("insert into analytics_private.analysis_submissions(id,uploader_account_id,module_id,department_id,period_start,period_end,title,description,original_file_name,mime_type,size_bytes,storage_key,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'pending_upload')",[id,accountId,moduleId,departmentId,submission.periodStart,submission.periodEnd,title,description,fileName,mimeType,sizeBytes,storageKey]);
    await event(client,{submissionId:id,actorAccountId:accountId,eventType:"upload_initialized",details:{moduleId,departmentId,periodStart:submission.periodStart,periodEnd:submission.periodEnd,mimeType,sizeBytes}});
   });
   return {id,uploadUrl:signed.url,expiresAt:signed.expiresAt,status:"pending_upload"};
  },
  async finalizeUpload({accountId,submissionId}={}){
   const row=await getRow(submissionId);
   if(row.uploader_account_id!==accountId)fail("FORBIDDEN","Only the original uploader can finalize this submission.");
   await actorFor(accountId,"upload",row.module_id,row.department_id);
   if(row.status==="pending_review"||row.status==="approved"||row.status==="rejected")return rowShape(row);
   if(row.status!=="pending_upload")fail("SUBMISSION_NOT_PENDING","This submission cannot be finalized.");
   requireStorage();if(!scanner||typeof scanner.scan!=="function")fail("SCANNER_UNAVAILABLE","The malware scanner is not configured.");
   let bytes,verdict,checksum;
   try{
    let head;try{head=await storage.headObject({objectKey:row.storage_key});}catch{fail("UPLOAD_NOT_FOUND","The uploaded file is not available in private storage yet.");}
    if(head.contentLength!==Number(row.size_bytes)||head.contentType!==row.mime_type)fail("FILE_VALIDATION_FAILED","Uploaded file size or MIME type did not match the declared file.");
    const signed=await storage.createReadUrl({objectKey:row.storage_key,fileName:"analytics-submission",contentType:row.mime_type,expiresInSeconds:300});
    const response=await fetchImpl(signed.url,{method:"GET",signal:AbortSignal.timeout(25000)});
    if(!response.ok)fail("UPLOAD_NOT_FOUND","The uploaded file could not be retrieved from private storage.");
    bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.byteLength!==Number(row.size_bytes))fail("FILE_VALIDATION_FAILED","The uploaded file size did not match the declared size.");
    validateFileBytes(bytes,row.mime_type);
    checksum=createHash("sha256").update(bytes).digest("hex");
    verdict=await scanner.scan({bytes,contentType:row.mime_type,sizeBytes:bytes.byteLength});
    if(verdict?.clean!==true)fail("FILE_MALWARE_REJECTED",verdict?.reason||"The file did not pass malware scanning.");
   }catch(error){
    if(error?.code==="UPLOAD_NOT_FOUND")throw error;
    await storage.deleteObject({objectKey:row.storage_key}).catch(()=>{});
    const reasonText=String(error?.message||"").toLowerCase();
    const scannerFailure=error?.code==="FILE_MALWARE_REJECTED"?(reasonText.includes("suspicious")?"suspicious":"malicious"):"failed";
    await tx(async client=>{
     await client.query("update analytics_private.analysis_submissions set status='quarantined',scanner_verdict=$2,scanner_checked_at=$3,version=version+1,updated_at=$3 where id=$1 and status='pending_upload'",[row.id,scannerFailure,clock()]);
     await event(client,{submissionId:row.id,actorAccountId:accountId,eventType:"scan_rejected",details:{reason:error?.code||"SCAN_FAILED"}});
    });
    throw error;
   }
   const updated=await tx(async client=>{
    const q=await client.query("update analytics_private.analysis_submissions set status='pending_review',scanner_verdict='clean',scanner_checked_at=$2,sha256=$3,version=version+1,updated_at=$2 where id=$1 and status='pending_upload' returning *",[row.id,clock(),checksum]);
    if(!q.rowCount)fail("SUBMISSION_STATE_CONFLICT","Submission state changed while scanning.");
    await event(client,{submissionId:row.id,actorAccountId:accountId,eventType:"scan_clean",details:{sha256:checksum,scanner:"bouncer"}});
    return q.rows[0];
   });
   return rowShape(updated);
  },
  async listSubmissions({accountId,moduleId=null,status=null}={}){
   const actor=await resolveActor({accountId});
   evaluateEcosystemAnalyticsAccess({actor,action:"read"});
   if(!actor.isSuperAdmin&&(!actor.scope.departmentIds||actor.scope.departmentIds.length===0))fail("DEPARTMENT_SCOPE_DENIED","A trusted department assignment is required to view analysis submissions.");
   const modules=actor.isSuperAdmin?null:actor.scope.moduleIds;
   if(moduleId){if(!MODULE.test(moduleId)||(!actor.isSuperAdmin&&!modules.includes(moduleId)))fail("MODULE_SCOPE_DENIED","Requested module is outside your assigned scope.");}
   if(status&&!["pending_upload","pending_review","approved","rejected","quarantined","withdrawn"].includes(status))fail("INVALID_QUERY","Submission status is invalid.");
   const canReview=actor.isSuperAdmin||actor.capabilities.includes("analytics:analysis:review");
   const sql="select * from analytics_private.analysis_submissions where ($1::boolean or module_id=any($2::text[])) and ($3::text is null or module_id=$3) and ($4::text is null or status=$4) and ($5::boolean or uploader_account_id=$6) and ($7::boolean or $8::text[] @> array['*']::text[] or department_id=any($8::text[])) order by created_at desc limit 200";
   const q=await pool.query(sql,[actor.isSuperAdmin,modules||[],moduleId,status,canReview,accountId,actor.isSuperAdmin,actor.scope.departmentIds||[]]);
   return {submissions:(q.rows||[]).map(rowShape),canReview,canUpload:(actor.isSuperAdmin||actor.capabilities.includes("analytics:analysis:upload"))&&Boolean(storage&&scanner)&&(actor.isSuperAdmin||!actor.scope.departmentIds.includes("*")),moduleIds:modules,departmentIds:actor.isSuperAdmin||actor.scope.departmentIds.includes("*")?null:actor.scope.departmentIds};
  },
  async downloadSubmission({accountId,submissionId}={}){
   const row=await getRow(submissionId);
   const action=row.uploader_account_id===accountId?"upload":"review";
   const actor=await actorFor(accountId,action,row.module_id,row.department_id);
   if(row.status==="quarantined"||row.status==="pending_upload"||row.status==="withdrawn")fail("FILE_NOT_AVAILABLE","This submission is not available for download.");
   requireStorage();
   const signed=await storage.createDownloadUrl({objectKey:row.storage_key,fileName:row.original_file_name,contentType:row.mime_type,inline:false,expiresInSeconds:120});
   await tx(client=>event(client,{submissionId:row.id,actorAccountId:accountId,eventType:"downloaded",details:{status:row.status}}));
   return {url:signed.url,expiresAt:signed.expiresAt};
  },
  async reviewSubmission({accountId,submissionId,decision,notes,version}={}){
   const row=await getRow(submissionId);
   const actor=await actorFor(accountId,"review",row.module_id,row.department_id);
   if(row.uploader_account_id===accountId)fail("SELF_REVIEW_BLOCKED","The uploader cannot review or approve their own submission.");
   if(row.status!=="pending_review")fail("SUBMISSION_NOT_PENDING","Only clean submissions awaiting review can be reviewed.");
   if(!["approve","reject"].includes(decision))fail("INVALID_REVIEW","Choose approve or reject.");
   if(typeof notes!=="string"||notes.trim().length<5||notes.trim().length>2000)fail("INVALID_REVIEW","Provide a review note between 5 and 2,000 characters.");
   if(!Number.isInteger(version)||version!==row.version)fail("SUBMISSION_STATE_CONFLICT","Refresh the submission before reviewing it.");
   const status=decision==="approve"?"approved":"rejected",eventType=decision==="approve"?"review_approved":"review_rejected";
   const updated=await tx(async client=>{
    const q=await client.query("update analytics_private.analysis_submissions set status=$2,reviewer_account_id=$3,reviewed_at=$4,review_notes=$5,version=version+1,updated_at=$4 where id=$1 and status='pending_review' and version=$6 and uploader_account_id<>$3 returning *",[row.id,status,accountId,clock(),notes.trim(),version]);
    if(!q.rowCount)fail("SUBMISSION_STATE_CONFLICT","Submission was already reviewed or changed.");
    await event(client,{submissionId:row.id,actorAccountId:accountId,eventType,details:{decision,notes:notes.trim(),version:updatedVersion(q.rows[0].version)}});
    return q.rows[0];
   });
   return rowShape(updated);
  }
 });
}
function updatedVersion(value){return Number(value);}
