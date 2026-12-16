import {generateAiArtifact} from "./ai-artifact-generator.js";
import {createAiProjectArchive} from "./ai-project-archive.js";
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const text=value=>typeof value==="string"&&value.trim().length>0;
const parse=request=>{try{return JSON.parse(new TextDecoder().decode(request.body||new Uint8Array()));}catch{return null;}};
export function createAiArtifactsDispatch({client,resolveProjectLimits,resolveFeatureLimits,metering}={}){
 if(!client||typeof client.uploadFile!=="function"||typeof client.executePython!=="function")throw new TypeError("Shared Barkalmo AI artifact client is required.");
 return async function dispatch(route,request){
  const userId=request.identity?.subject;
  if(!text(userId))return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(route?.id==="ai-artifacts"&&route.productId==="barkalmo-ai"&&(request.pathname==="/api/ai/files"||request.pathname==="/api/ai/files/download"||request.pathname==="/api/ai/files/content")){
    if(request.method==="GET"&&request.pathname==="/api/ai/files")return reply(200,{data:await client.listFiles({userId,limit:new URLSearchParams(request.search||"").get("limit")||50})});
    if(request.method==="GET"&&request.pathname==="/api/ai/files/content"){
     const storagePath=new URLSearchParams(request.search||"").get("storage_path");
     if(!text(storagePath))return reply(400,{error:{code:"INVALID_STORAGE_PATH",requestId:request.requestId}});
     if(typeof client.downloadFileStream!=="function")return reply(503,{error:{code:"STREAMING_DOWNLOAD_NOT_CONFIGURED",requestId:request.requestId}});
     const upstream=await client.downloadFileStream({userId,storagePath});
     return new Response(upstream.body,{status:200,headers:{"content-type":upstream.headers.get("content-type")||"application/octet-stream","content-disposition":upstream.headers.get("content-disposition")||"attachment","cache-control":"no-store","x-content-type-options":"nosniff"}});
    }
    if(request.method==="POST"&&request.pathname==="/api/ai/files/download"){const body=parse(request);if(!body||!text(body.storage_path))return reply(400,{error:{code:"INVALID_STORAGE_PATH",requestId:request.requestId}});const file=await client.downloadFile({userId,storagePath:body.storage_path});if(!text(file?.data))return reply(502,{error:{code:"INVALID_FILE_RESPONSE",requestId:request.requestId}});const bytes=Buffer.from(file.data,"base64");if(!bytes.length||bytes.length>15_000_000)return reply(413,{error:{code:"FILE_DOWNLOAD_LIMIT",requestId:request.requestId}});const downloadName=String(body.storage_path.split("/").pop()).replace(/[^A-Za-z0-9._-]/g,"_").slice(0,120)||"barkalmo-ai-file";return new Response(bytes,{status:200,headers:{"content-type":file.content_type||"application/octet-stream","content-disposition":"attachment; filename=\""+downloadName+"\"","cache-control":"no-store","x-content-type-options":"nosniff"}})}
    const body=parse(request);if(!body)return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});
    if(request.method==="POST"&&request.pathname==="/api/ai/files"){
     if(body.action==="create-upload-session"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(!text(body.filename)||!text(body.mime_type)||!Number.isSafeInteger(body.size_bytes)||body.size_bytes<1||body.size_bytes>100*1024*1024)return reply(413,{error:{code:"INVALID_FILE_UPLOAD",requestId:request.requestId}});
      return reply(201,{data:await client.createUploadSession({userId,filename:body.filename,mimeType:body.mime_type,sizeBytes:body.size_bytes})});
     }
     if(body.action==="upload-chunk"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(!text(body.upload_id)||!Number.isSafeInteger(body.index)||body.index<0||!text(body.data))return reply(400,{error:{code:"INVALID_UPLOAD_CHUNK",requestId:request.requestId}});
      return reply(200,{data:await client.uploadFileChunk({userId,uploadId:body.upload_id,index:body.index,data:body.data})});
     }
     if(body.action==="complete-upload-session"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(!text(body.upload_id))return reply(400,{error:{code:"INVALID_UPLOAD_SESSION",requestId:request.requestId}});
      return reply(201,{data:await client.completeUploadSession({userId,uploadId:body.upload_id})});
     }
     if(body.action==="abort-upload-session"){
      if(!text(body.upload_id))return reply(400,{error:{code:"INVALID_UPLOAD_SESSION",requestId:request.requestId}});
      return reply(200,{data:await client.abortUploadSession({userId,uploadId:body.upload_id})});
     }
     if(body.action==="generate-video"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",message:"Confirm that you want Barkalmo AI to generate and save this video.",requestId:request.requestId}});
      if(!text(body.prompt)||body.prompt.length>2500)return reply(400,{error:{code:"INVALID_VIDEO_GUIDANCE",requestId:request.requestId}});
      if(typeof client.submitVideo!=="function")return reply(503,{error:{code:"AI_VIDEO_GENERATION_NOT_CONFIGURED",requestId:request.requestId}});
      if(typeof resolveFeatureLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",requestId:request.requestId}});
      const entitlement=await resolveFeatureLimits({userId,feature:"ai.media.video",units:1,idempotencyKey:request.requestId});
      if(!entitlement?.allowed)return reply(403,{error:{code:entitlement?.reason||"AI_VIDEO_QUOTA_EXCEEDED",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
      try{const job=await client.submitVideo({userId,prompt:body.prompt,duration:body.duration??5,aspectRatio:body.aspect_ratio||"16:9"});
       if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId:userId,reservationId:entitlement.reservationId,outcomeId:job.request_id||request.requestId});
       return reply(202,{data:job});
      }catch(error){if(entitlement.reservationId&&metering?.release){try{await metering.release({accountId:userId,reservationId:entitlement.reservationId,reason:"video_generation_submit_failed"});}catch{}}throw error;}
     }
     if(body.action==="poll-video"){
      if(!body.consent||!text(body.job_token))return reply(400,{error:{code:"INVALID_VIDEO_JOB",requestId:request.requestId}});
      if(typeof client.getVideoJob!=="function")return reply(503,{error:{code:"AI_VIDEO_GENERATION_NOT_CONFIGURED",requestId:request.requestId}});
      const job=await client.getVideoJob({userId,jobToken:body.job_token});
      return reply(200,{data:job});
     }
     if(body.action==="generate-image"){
     if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",message:"Confirm that you want Barkalmo AI to generate and save this image.",requestId:request.requestId}});
     if(!text(body.prompt)||body.prompt.length>4000)return reply(400,{error:{code:"INVALID_IMAGE_GUIDANCE",requestId:request.requestId}});
     if(typeof client.generateImage!=="function")return reply(503,{error:{code:"AI_IMAGE_GENERATION_NOT_CONFIGURED",requestId:request.requestId}});
     if(typeof resolveFeatureLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",requestId:request.requestId}});
     const entitlement=await resolveFeatureLimits({userId,feature:"ai.media.image",units:1,idempotencyKey:request.requestId});
     if(!entitlement?.allowed)return reply(403,{error:{code:entitlement?.reason||"AI_IMAGE_QUOTA_EXCEEDED",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
     try{const generated=await client.generateImage({userId,prompt:body.prompt});
      const extension={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[generated.mime_type];
      const stored=await client.uploadFile({userId,filename:"barkalmo-ai-image-"+Date.now()+"."+extension,mimeType:generated.mime_type,data:generated.data});
      if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId:userId,reservationId:entitlement.reservationId,outcomeId:stored.file_id||stored.storage_path||stored.id||request.requestId});
      return reply(201,{data:{...stored,mime_type:generated.mime_type,size_bytes:generated.size_bytes,provider:generated.provider,model:generated.model}});
     }catch(error){if(entitlement.reservationId&&metering?.release){try{await metering.release({accountId:userId,reservationId:entitlement.reservationId,reason:"image_generation_failed"});}catch{}}throw error;}
    }
    if(body.action==="package-project"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(typeof resolveProjectLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",requestId:request.requestId}});
      const entitlement=await resolveProjectLimits({userId,projectType:body.project_type||"web-application",requestedFiles:Object.keys(body.files||{}).length,idempotencyKey:request.requestId,reserve:false});
      if(!entitlement||entitlement.allowed!==true)return reply(403,{error:{code:entitlement?.reason||"AI_PROJECT_EXPORT_NOT_ALLOWED",requestId:request.requestId}});
      const archive=createAiProjectArchive({name:body.name,projectType:body.project_type||"web-application",files:body.files,limits:entitlement.limits||{}});
      const stored=await client.uploadFile({userId,filename:archive.filename,mimeType:archive.mimeType,data:archive.data});
      return reply(201,{data:{...stored,filename:archive.filename,mime_type:archive.mimeType,size_bytes:archive.sizeBytes,source_bytes:archive.sourceBytes,file_count:archive.fileCount,project_manifest:archive.manifest}});
     }
     if(body.action==="generate-project-from-prompt"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(typeof client.generateProject!=="function")return reply(503,{error:{code:"AI_PROJECT_GENERATOR_NOT_CONFIGURED",requestId:request.requestId}});
      const projectType=body.project_type||"web-application";
      if(!["website","web-application","platform"].includes(projectType)||!text(body.prompt)||body.prompt.length>8000)return reply(400,{error:{code:"INVALID_PROJECT_GUIDANCE",requestId:request.requestId}});
      if(typeof resolveProjectLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",message:"Project generation is paused until trusted subscription entitlements are connected.",requestId:request.requestId}});
      const entitlement=await resolveProjectLimits({userId,projectType,requestedFiles:1,idempotencyKey:text(body.idempotency_key)?body.idempotency_key:request.requestId});
      if(!entitlement||entitlement.allowed!==true)return reply(403,{error:{code:entitlement?.reason||"AI_PROJECT_QUOTA_EXCEEDED",message:"Your current Barkalmo AI plan does not allow project generation.",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
      try{
       const generated=await client.generateProject({userId,prompt:body.prompt,projectType,maxFiles:entitlement.limits.maxFiles});
       let parsed;try{const raw=generated.text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"");parsed=JSON.parse(raw);}catch{throw Object.assign(new Error("The generated project was not valid JSON."),{code:"AI_PROJECT_OUTPUT_INVALID"});}
       if(!parsed||!parsed.files||typeof parsed.files!=="object"||Array.isArray(parsed.files))throw Object.assign(new Error("The generated project file map was invalid."),{code:"AI_PROJECT_OUTPUT_INVALID"});
       const archive=createAiProjectArchive({name:body.name,projectType,files:parsed.files,limits:entitlement.limits});
       const stored=await client.uploadFile({userId,filename:archive.filename,mimeType:archive.mimeType,data:archive.data});
       if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId:userId,reservationId:entitlement.reservationId,outcomeId:stored.file_id||stored.storage_path||archive.filename});
       return reply(201,{data:{...stored,filename:archive.filename,mime_type:archive.mimeType,size_bytes:archive.sizeBytes,source_bytes:archive.sourceBytes,file_count:archive.fileCount,project_manifest:archive.manifest,files:parsed.files,provider:generated.provider,model:generated.model,preview:{available:typeof parsed.files["index.html"]==="string",entry_point:"index.html",rendering:"sandboxed-iframe-srcdoc",requires_sandbox:"allow-scripts"}}});
      }catch(error){
       if(entitlement.reservationId&&metering?.release){try{await metering.release({accountId:userId,reservationId:entitlement.reservationId,reason:"project_generation_failed"});}catch{}}
       throw error;
      }
     }
     if(body.action==="generate-project"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(typeof resolveProjectLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",message:"Project generation is paused until trusted subscription entitlements are connected.",requestId:request.requestId}});
      const entitlement=await resolveProjectLimits({userId,projectType:body.project_type||"web-application",requestedFiles:Object.keys(body.files||{}).length,idempotencyKey:text(body.idempotency_key)?body.idempotency_key:request.requestId});
      if(!entitlement||entitlement.allowed!==true)return reply(403,{error:{code:entitlement?.reason||"AI_PROJECT_QUOTA_EXCEEDED",message:"Your current Barkalmo AI plan does not allow this project generation or its requested size.",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
      let archive,stored;
      try{
       archive=createAiProjectArchive({name:body.name,projectType:body.project_type||"web-application",files:body.files,limits:entitlement.limits||{}});
       stored=await client.uploadFile({userId,filename:archive.filename,mimeType:archive.mimeType,data:archive.data});
       if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId:userId,reservationId:entitlement.reservationId,outcomeId:stored.file_id||stored.storage_path||archive.filename});
      }catch(error){
       if(entitlement.reservationId&&metering?.release){try{await metering.release({accountId:userId,reservationId:entitlement.reservationId,reason:"project_generation_failed"});}catch{}}
       throw error;
      }
      const previewSource=typeof body.files?.["index.html"]==="string"?body.files["index.html"]:null;
      return reply(201,{data:{...stored,filename:archive.filename,mime_type:archive.mimeType,size_bytes:archive.sizeBytes,source_bytes:archive.sourceBytes,file_count:archive.fileCount,project_manifest:archive.manifest,preview:{available:Boolean(previewSource),entry_point:"index.html",rendering:"sandboxed-iframe-srcdoc",html:previewSource&&previewSource.length<=1_000_000?previewSource:null,requires_sandbox:"allow-scripts"}}});
     }
     if(body.action==="generate"){
      if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",requestId:request.requestId}});
      if(typeof resolveFeatureLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",requestId:request.requestId}});
      const entitlement=await resolveFeatureLimits({userId,feature:"ai.files.generate",units:1,idempotencyKey:request.requestId});
      if(!entitlement?.allowed)return reply(403,{error:{code:entitlement?.reason||"AI_FILE_GENERATION_QUOTA_EXCEEDED",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
      try{const artifact=generateAiArtifact(body);
       const stored=await client.uploadFile({userId,filename:artifact.filename,mimeType:artifact.mimeType,data:artifact.data});
       if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId:userId,reservationId:entitlement.reservationId,outcomeId:stored.file_id||stored.storage_path||stored.id||request.requestId});
       return reply(201,{data:{...stored,filename:artifact.filename,mime_type:artifact.mimeType,size_bytes:artifact.sizeBytes}});
      }catch(error){if(entitlement.reservationId&&metering?.release){try{await metering.release({accountId:userId,reservationId:entitlement.reservationId,reason:"artifact_generation_failed"});}catch{}}throw error;}
     }
     if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",message:"Confirm that you want to store this file in your private Barkalmo AI workspace.",requestId:request.requestId}});
     if(!text(body.filename)||!text(body.mime_type)||!text(body.data)||body.data.length>21_000_000)return reply(413,{error:{code:"INVALID_FILE_UPLOAD",requestId:request.requestId}});
     return reply(201,{data:await client.uploadFile({userId,filename:body.filename,mimeType:body.mime_type,data:body.data})});
    }
    if(request.method==="DELETE"){
     if(!text(body.storage_path))return reply(400,{error:{code:"INVALID_STORAGE_PATH",requestId:request.requestId}});
     return reply(200,{data:await client.deleteFile({userId,storagePath:body.storage_path})});
    }
   }
   if(route?.id==="ai-python"&&route.productId==="barkalmo-ai"&&request.pathname==="/api/ai/python/execute"&&request.method==="POST"){
    const body=parse(request);if(!body)return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});
    if(body.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",message:"Confirm that you want to run this code in the isolated Python execution service.",requestId:request.requestId}});
    if(!text(body.code)||body.code.length>20000)return reply(400,{error:{code:"INVALID_PYTHON_CODE",requestId:request.requestId}});
    if(typeof resolveFeatureLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",requestId:request.requestId}});
    const entitlement=await resolveFeatureLimits({userId,feature:"ai.python.execute",units:1,idempotencyKey:request.requestId});
    if(!entitlement?.allowed)return reply(403,{error:{code:entitlement?.reason||"AI_PYTHON_QUOTA_EXCEEDED",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
    try{const result=await client.executePython({userId,code:body.code,input:body.input||{}});
     if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId:userId,reservationId:entitlement.reservationId,outcomeId:result.execution_id||request.requestId});
     return reply(200,{data:result});
    }catch(error){if(entitlement.reservationId&&metering?.release){try{await metering.release({accountId:userId,reservationId:entitlement.reservationId,reason:"python_execution_failed"});}catch{}}throw error;}
   }
   return reply(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
  }catch(error){const code=error?.code;const status=code==="AI_NOT_CONFIGURED"||code==="PYTHON_SANDBOX_NOT_CONFIGURED"||code==="ARTIFACT_STORAGE_NOT_CONFIGURED"||code==="AI_FILE_STORAGE_NOT_CONFIGURED"?503:code==="AI_FILE_NOT_FOUND"||code==="FILE_NOT_FOUND"||code==="UPLOAD_SESSION_NOT_FOUND"?404:code==="UPLOAD_SESSION_EXPIRED"?410:code==="UPLOAD_CHUNK_MISSING"||code==="UPLOAD_CHUNK_INVALID"||code==="UPLOAD_SIZE_MISMATCH"?409:code==="FILE_TOO_LARGE"||code==="UPLOAD_CHUNK_TOO_LARGE"||error instanceof RangeError?413:code==="UNSUPPORTED_ARTIFACT_FORMAT"||error instanceof TypeError?400:502;return reply(status,{error:{code:code||"AI_ARTIFACT_OPERATION_FAILED",message:"Barkalmo AI file and execution services are temporarily unavailable.",requestId:request.requestId}});}
 };
}
