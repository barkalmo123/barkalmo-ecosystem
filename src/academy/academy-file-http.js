import {randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";

const BUCKET="academy-private",MAX_BYTES=8*1024*1024;
const MIME=new Set(["application/pdf","image/jpeg","image/png","video/mp4"]);
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const fail=(status,code,message)=>send(status,{error:{code,message}});
const text=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function body(req){if(!(req.body instanceof Uint8Array)||req.body.length>12000)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return v&&typeof v==="object"&&!Array.isArray(v)?v:null;}catch{return null;}}
function safeName(value){return value.trim().replace(/[^a-zA-Z0-9._-]/g,"_").replace(/^\.+/,"").slice(0,120)||"file";}

export function createAcademyFileDispatch({pool,resolveAccess,env=process.env,storageClient=null,scanner=null}={}){
 if(!pool||typeof pool.query!=="function"||typeof resolveAccess!=="function")throw new TypeError("Academy file storage requires the shared database and trusted access resolver.");
 const configured=Boolean(env.SUPABASE_URL&&env.SUPABASE_SERVICE_ROLE_KEY);
 const storage=storageClient||(configured?createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}):null);
 return async function dispatch(route,req){
  const actor=req.identity?.subject;if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage Academy files.");
  if(!storage)return fail(503,"ACADEMY_STORAGE_UNAVAILABLE","Private Academy storage is not configured on the API service.");
  try{
   const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
   const admin=caps.includes("admin:academy:courses:manage"),finance=caps.includes("admin:academy:payments:verify");
   if(route.id==="academy-file-upload-init"&&req.method==="POST"){
    const b=body(req);if(!b||!["lesson_material","payment_receipt"].includes(b.purpose)||!text(b.filename)||b.filename.length>180||!MIME.has(b.mimeType)||!Number.isInteger(b.sizeBytes)||b.sizeBytes<1||b.sizeBytes>MAX_BYTES)return fail(400,"INVALID_FILE","Provide a supported PDF, JPEG, PNG or MP4 file no larger than 8 MB.");
    let courseId=null,lessonId=null,enrollmentId=null,paymentSubmissionId=null;
    if(b.purpose==="lesson_material"){
     if(!UUID.test(b.lessonId||""))return fail(400,"INVALID_LESSON","A valid lesson is required.");
     const q=await pool.query("select c.id as course_id,c.tutor_account_id from academy_private.lessons l join academy_private.course_modules m on m.id=l.module_id join academy_private.courses c on c.id=m.course_id where l.id=$1",[b.lessonId]);
     if(!q.rowCount)return fail(404,"LESSON_NOT_FOUND","The lesson was not found.");
     if(!admin&&q.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","Only the assigned tutor or Academy administrator can upload lesson materials.");
     courseId=q.rows[0].course_id;lessonId=b.lessonId;
    }else{
     if(!UUID.test(b.paymentSubmissionId||""))return fail(400,"INVALID_PAYMENT_SUBMISSION","A valid payment submission is required.");
     const q=await pool.query("select ps.id,ps.enrollment_id,ps.status,e.learner_account_id from academy_private.payment_submissions ps join academy_private.enrollments e on e.id=ps.enrollment_id where ps.id=$1",[b.paymentSubmissionId]);
     if(!q.rowCount)return fail(404,"PAYMENT_SUBMISSION_NOT_FOUND","The payment submission was not found.");
     if(q.rows[0].learner_account_id!==actor)return fail(403,"NOT_PAYMENT_OWNER","Only the learner who submitted the payment can attach its receipt.");
     if(q.rows[0].status!=="pending_review")return fail(409,"RECEIPT_UPLOAD_CLOSED","A receipt can only be attached while the payment is awaiting review.");
     paymentSubmissionId=q.rows[0].id;enrollmentId=q.rows[0].enrollment_id;
    }
    const id=randomUUID(),path=(b.purpose==="lesson_material"?"lessons":"receipts")+"/"+id+"/"+safeName(b.filename);
    const saved=await pool.query("insert into academy_private.file_assets(id,purpose,owner_account_id,course_id,lesson_id,enrollment_id,payment_submission_id,object_path,original_filename,mime_type,size_bytes,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending') returning id",[id,b.purpose,actor,courseId,lessonId,enrollmentId,paymentSubmissionId,path,b.filename.trim(),b.mimeType,b.sizeBytes]);
    const signed=await storage.storage.from(BUCKET).createSignedUploadUrl(path,{upsert:false});
    if(signed.error){await pool.query("delete from academy_private.file_assets where id=$1",[id]);return fail(503,"UPLOAD_URL_FAILED","A secure upload URL could not be created.");}
    return send(201,{data:{fileId:saved.rows[0].id,bucket:BUCKET,path,signedUrl:signed.data.signedUrl,token:signed.data.token,expiresInSeconds:7200},message:"Upload the file to the returned signed URL, then finalize the upload."});
   }
   if(route.id==="academy-file-list"&&req.method==="GET"){
    const m=/^\/api\/academy\/lessons\/([0-9a-f-]{36})\/files$/.exec(req.pathname||"");
    if(!m||!UUID.test(m[1]))return fail(400,"INVALID_LESSON","A valid lesson is required.");
    const lessonRow=await pool.query("select c.id as course_id,c.tutor_account_id from academy_private.lessons l join academy_private.course_modules cm on cm.id=l.module_id join academy_private.courses c on c.id=cm.course_id where l.id=$1",[m[1]]);
    if(!lessonRow.rowCount)return fail(404,"LESSON_NOT_FOUND","The lesson was not found.");
    const lessonInfo=lessonRow.rows[0];let permitted=admin||lessonInfo.tutor_account_id===actor;
    if(!permitted){const enrol=await pool.query("select 1 from academy_private.enrollments where learner_account_id=$1 and course_id=$2 and status in ('active','completed')",[actor,lessonInfo.course_id]);permitted=enrol.rowCount>0;}
    if(!permitted)return fail(403,"FORBIDDEN","Only the assigned tutor or an enrolled learner can view lesson materials.");
    const q=await pool.query("select id,original_filename as \"filename\",mime_type as \"mimeType\",size_bytes as \"sizeBytes\",created_at as \"createdAt\" from academy_private.file_assets where lesson_id=$1 and purpose='lesson_material' and status='available' order by created_at desc",[m[1]]);
    return send(200,{data:q.rows});
   }
   const match=/^\/api\/academy\/files\/([0-9a-f-]{36})\/(finalize|download)$/.exec(req.pathname||"");
   if(!match||!UUID.test(match[1]))return fail(404,"FILE_ROUTE_NOT_FOUND","The Academy file route was not found.");
   const file=await pool.query("select * from academy_private.file_assets where id=$1",[match[1]]);
   if(!file.rowCount)return fail(404,"FILE_NOT_FOUND","The Academy file was not found.");
   const f=file.rows[0];
   if(match[2]==="finalize"&&req.method==="POST"){
    if(f.owner_account_id!==actor&&!admin)return fail(403,"FORBIDDEN","Only the uploader or an Academy administrator can finalize this upload.");
    if(f.status==="available")return send(200,{data:{fileId:f.id,status:f.status}});
    const downloaded=await storage.storage.from(BUCKET).download(f.object_path);
    if(downloaded.error||!downloaded.data)return fail(409,"UPLOAD_NOT_FOUND","The uploaded object is not available yet.");
    const bytes=new Uint8Array(await downloaded.data.arrayBuffer()),actualType=downloaded.data.type;
    const signatures={
     "application/pdf":bytes.length>=5&&String.fromCharCode(...bytes.slice(0,5))==="%PDF-",
     "image/jpeg":bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff,
     "image/png":bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),
     "video/mp4":bytes.length>=12&&String.fromCharCode(...bytes.slice(4,8))==="ftyp"
    };
    if(bytes.length!==Number(f.size_bytes)||actualType!==f.mime_type||!signatures[f.mime_type]){await storage.storage.from(BUCKET).remove([f.object_path]);await pool.query("update academy_private.file_assets set status='quarantined',updated_at=now() where id=$1",[f.id]);return fail(422,"FILE_VALIDATION_FAILED","The uploaded file failed size, MIME or file-signature validation and was quarantined.");}
    if(!scanner||typeof scanner.scan!=="function"){await storage.storage.from(BUCKET).remove([f.object_path]);await pool.query("update academy_private.file_assets set status='quarantined',updated_at=now() where id=$1",[f.id]);return fail(503,"FILE_SCANNER_UNAVAILABLE","Academy files cannot be released until malware scanning is configured.");}
    let verdict;try{verdict=await scanner.scan({bytes,contentType:f.mime_type,sizeBytes:bytes.length});}catch{await storage.storage.from(BUCKET).remove([f.object_path]);await pool.query("update academy_private.file_assets set status='quarantined',updated_at=now() where id=$1",[f.id]);return fail(503,"FILE_SCAN_FAILED","Malware scanning did not complete; the file was removed from private storage.");}
    if(verdict?.clean!==true){await storage.storage.from(BUCKET).remove([f.object_path]);await pool.query("update academy_private.file_assets set status='quarantined',updated_at=now() where id=$1",[f.id]);return fail(422,"FILE_MALWARE_REJECTED","The file did not pass malware scanning and was removed from private storage.");}
    await pool.query("update academy_private.file_assets set status='available',updated_at=now() where id=$1",[f.id]);
    return send(200,{data:{fileId:f.id,status:"available"}});
   }
   if(match[2]==="download"&&req.method==="GET"){
    if(f.status!=="available")return fail(409,"FILE_NOT_READY","This file is not available for download.");
    let permitted=f.owner_account_id===actor||admin||(f.purpose==="payment_receipt"&&finance);
    if(!permitted&&f.purpose==="lesson_material"){
     const q=await pool.query("select 1 from academy_private.enrollments e join academy_private.lessons l on l.id=$3 join academy_private.course_modules m on m.id=l.module_id where e.learner_account_id=$1 and e.course_id=$2 and e.status in ('active','completed') and l.published=true and m.published=true",[actor,f.course_id,f.lesson_id]);permitted=q.rowCount>0;
    }
    if(!permitted)return fail(403,"FORBIDDEN","You do not have access to this Academy file.");
    const signed=await storage.storage.from(BUCKET).createSignedUrl(f.object_path,300,{download:f.original_filename});
    if(signed.error)return fail(503,"DOWNLOAD_URL_FAILED","A temporary download link could not be created.");
    return send(200,{data:{url:signed.data.signedUrl,expiresInSeconds:300}});
   }
   return fail(405,"METHOD_NOT_ALLOWED","This method is not supported for the requested file action.");
  }catch{return fail(503,"ACADEMY_FILE_OPERATION_FAILED","The Academy file operation could not be completed.");}
 };
}
