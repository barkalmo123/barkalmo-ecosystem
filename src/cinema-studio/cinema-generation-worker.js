import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
const text=v=>typeof v==="string"&&v.trim().length>0;
export const isTrustedCinemaMediaUrl=u=>{let x;try{x=new URL(u)}catch{return false}return x.protocol==="https:"&&(x.hostname==="fal.media"||x.hostname.endsWith(".fal.media")||x.hostname==="storage.googleapis.com")};
const providerHost=isTrustedCinemaMediaUrl;
async function readLimited(response,maxBytes) {
 const length=Number(response.headers.get("content-length")||0);
 if(length>maxBytes)throw Object.assign(new Error("Generated media exceeds the storage limit."),{code:"ASSET_TOO_LARGE"});
 if(!response.body){const b=new Uint8Array(await response.arrayBuffer());if(b.byteLength>maxBytes)throw Object.assign(new Error("Generated media exceeds the storage limit."),{code:"ASSET_TOO_LARGE"});return b;}
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw Object.assign(new Error("Generated media exceeds the storage limit."),{code:"ASSET_TOO_LARGE"});}chunks.push(value);}}finally{reader.releaseLock?.();}
 const out=new Uint8Array(total);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}return out;
}
function mediaFrom(result) {
 const candidate=result?.video?.url||result?.video_url||result?.videos?.[0]?.url||result?.images?.[0]?.url||result?.audio?.url||result?.audio_url;
 if(!text(candidate)||!providerHost(candidate))throw Object.assign(new Error("The provider did not return a supported media asset."),{code:"UNSUPPORTED_PROVIDER_OUTPUT"});
 const mime=result?.video?.content_type||result?.images?.[0]?.content_type||result?.audio?.content_type||"video/mp4";
 const types={"video/mp4":["mp4","video"],"video/webm":["webm","video"],"image/png":["png","image"],"image/jpeg":["jpg","image"],"image/webp":["webp","image"],"audio/mpeg":["mp3","audio"],"audio/mp4":["m4a","audio"]};
 if(!types[mime])throw Object.assign(new Error("The provider returned an unsupported media type."),{code:"UNSUPPORTED_PROVIDER_OUTPUT"});
 return {url:candidate,contentType:mime,extension:types[mime][0],mediaType:types[mime][1]};
}
function runFfmpeg(binary,args,timeoutMs=600000) {
 return new Promise((resolve,reject)=>{
  const child=spawn(binary,args,{stdio:["ignore","ignore","pipe"]});
  let stderr="",finished=false;
  const timer=setTimeout(()=>{if(!finished){child.kill("SIGKILL");reject(Object.assign(new Error("Final video assembly timed out."),{code:"ASSEMBLY_TIMEOUT"}));}},timeoutMs);
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk.toString()).slice(-6000);});
  child.on("error",error=>{finished=true;clearTimeout(timer);reject(Object.assign(new Error("FFmpeg could not be started."),{code:"FFMPEG_UNAVAILABLE",cause:error}));});
  child.on("close",code=>{if(finished)return;finished=true;clearTimeout(timer);if(code===0)resolve();else reject(Object.assign(new Error("FFmpeg could not assemble the scene clips."),{code:"ASSEMBLY_FAILED",detail:stderr}));});
 });
}
export function createCinemaGenerationWorker({pool,provider,imageProvider=null,referenceVideoProvider=null,imageReferenceProvider=null,storage,moderator,fetchImpl=fetch,maxBatch=3,maxMediaBytes=500*1024*1024}={}) {
 if(!pool||typeof pool.connect!=="function"||(!provider?.configured&&!imageProvider?.configured)||!storage?.configured||!moderator?.configured)throw new TypeError("Cinema generation worker requires a configured provider, private asset storage and output moderator.");
 async function ensureStorageQuota(ownerId,additionalBytes) {
  const plan=await pool.query("select p.storage_limit_bytes from public.cinema_plan_entitlements p left join public.cinema_account_entitlements a on a.account_id=$1 and a.status='active' and (a.ends_at is null or a.ends_at>now()) where p.plan_key=coalesce(a.plan_key,'free') and p.enabled=true limit 1",[ownerId]);
  if(!plan.rowCount)throw Object.assign(new Error("Cinema Studio plan is unavailable."),{code:"PLAN_CONFIGURATION_UNAVAILABLE"});
  const usage=await pool.query("select (select coalesce(sum(file_size_bytes),0) from public.cinema_assets where owner_id=$1)+(select coalesce(sum((metadata->>'sizeBytes')::bigint),0) from public.cinema_project_files where owner_id=$1) as used",[ownerId]);
  if(Number(usage.rows?.[0]?.used||0)+additionalBytes>Number(plan.rows[0].storage_limit_bytes))throw Object.assign(new Error("This production would exceed the account storage allowance."),{code:"STORAGE_QUOTA_EXCEEDED"});
 }
 async function claim() {
  const c=await pool.connect();try{await c.query("begin");
   const q=await c.query(`select j.id,j.project_id,j.owner_id,j.provider_job_id,j.provider_key,j.model_key,j.reserved_credits,j.metadata,j.status,p.guidance,p.settings
    from public.cinema_generation_jobs j join public.cinema_projects p on p.id=j.project_id and p.owner_id=j.owner_id
    where j.status in ('reserved','queued','running') and (j.metadata->>'workerLeaseUntil' is null or (j.metadata->>'workerLeaseUntil')::timestamptz<now()) order by j.created_at limit $1 for update of j skip locked`,[maxBatch]);
   for(const row of q.rows)await c.query("update public.cinema_generation_jobs set status='running',progress=greatest(progress,5),metadata=metadata||jsonb_build_object('workerLeaseUntil',now()+interval '5 minutes'),updated_at=now() where id=$1",[row.id]);
   await c.query("commit");return q.rows;
  }catch(e){await c.query("rollback").catch(()=>{});throw e}finally{c.release?.()}
 }
 async function settleFailure(job,error) {
  const c=await pool.connect();try{await c.query("begin");
   const locked=await c.query("select reserved_credits,status from public.cinema_generation_jobs where id=$1 for update",[job.id]);
   if(!locked.rowCount||["succeeded","failed","cancelled","refunded"].includes(locked.rows[0].status)){await c.query("rollback");return;}
   const credits=Number(locked.rows[0].reserved_credits||0);
   if(credits>0)await c.query("insert into public.cinema_credit_ledger(owner_id,job_id,entry_type,credits,metadata) values($1,$2,'release',$3,$4::jsonb)",[job.owner_id,job.id,credits,JSON.stringify({reason:"generation_failed"})]);
   await c.query("update public.cinema_generation_jobs set status='refunded',error_code=$2,updated_at=now() where id=$1",[job.id,typeof error?.code==="string"?error.code.slice(0,80):"GENERATION_FAILED"]);
   await c.query("update public.cinema_projects set status='failed',updated_at=now() where id=$1 and owner_id=$2",[job.project_id,job.owner_id]);
   await c.query("commit");
  }catch(e){await c.query("rollback").catch(()=>{});throw e}finally{c.release?.()}
 }
 async function assembleBatch({projectId,ownerId,batchKey}) {
  if(!text(batchKey))return false;
  const lock=await pool.connect(),lockKey=projectId+":"+batchKey;
  try{
   await lock.query("select pg_advisory_lock(hashtext($1))",[lockKey]);
   const existing=await pool.query("select id from public.cinema_assets where project_id=$1 and owner_id=$2 and metadata->>'batchKey'=$3 and metadata->>'isFinal'='true' limit 1",[projectId,ownerId,batchKey]);
   if(existing.rowCount){await pool.query("update public.cinema_projects set status='ready',updated_at=now() where id=$1 and owner_id=$2",[projectId,ownerId]);return true;}
   const project=await pool.query("select production_type from public.cinema_projects where id=$1 and owner_id=$2",[projectId,ownerId]);
   if(!project.rowCount)throw Object.assign(new Error("Production not found for assembly."),{code:"PROJECT_NOT_FOUND"});
   const counts=await pool.query("select count(*)::int as total,count(*) filter(where status='succeeded')::int as succeeded from public.cinema_generation_jobs where project_id=$1 and owner_id=$2 and metadata->>'batchKey'=$3",[projectId,ownerId,batchKey]);
   if(Number(counts.rows?.[0]?.succeeded||0)!==Number(counts.rows?.[0]?.total||0))return false;
   const assets=await pool.query("select a.storage_key,a.metadata,a.media_type,s.scene_number,s.duration_seconds from public.cinema_generation_jobs j join public.cinema_assets a on a.job_id=j.id and a.project_id=j.project_id and a.owner_id=j.owner_id join public.cinema_scenes s on s.id=j.scene_id and s.project_id=j.project_id and s.owner_id=j.owner_id where j.project_id=$1 and j.owner_id=$2 and j.metadata->>'batchKey'=$3 and j.status='succeeded' order by s.scene_number",[projectId,ownerId,batchKey]);
   if(assets.rowCount!==Number(counts.rows?.[0]?.total||0))throw Object.assign(new Error("One or more scene assets are missing."),{code:"SCENE_ASSET_MISSING"});
   if(["image","poster"].includes(project.rows[0].production_type)){await pool.query("update public.cinema_projects set status='ready',updated_at=now() where id=$1 and owner_id=$2",[projectId,ownerId]);return true;}
   if(assets.rows.some(row=>row.media_type!=="video"))throw Object.assign(new Error("All movie scenes must produce video clips before final assembly."),{code:"VIDEO_ASSEMBLY_REQUIRES_VIDEO"});
   let binary=process.env.BARKALMO_CINEMA_FFMPEG_PATH||null;
   if(!binary){const mod=await import("ffmpeg-static");binary=mod.default||mod;}
   if(!text(binary))throw Object.assign(new Error("FFmpeg is not available on this worker."),{code:"FFMPEG_UNAVAILABLE"});
   const directory=await mkdtemp(join(tmpdir(),"barkalmo-cinema-"));
   try{
    const files=[];let totalDuration=0;
    for(const [index,row] of assets.rows.entries()){
     const contentType=row.metadata?.contentType||"video/mp4";
     const signed=await storage.createReadUrl({storageKey:row.storage_key,contentType,fileName:"cinema-scene-"+(index+1)});
     const response=await fetchImpl(signed.url,{method:"GET",redirect:"error",signal:AbortSignal.timeout(120000)});
     if(!response.ok)throw Object.assign(new Error("A scene clip could not be downloaded for assembly."),{code:"SCENE_DOWNLOAD_FAILED"});
     const bytes=await readLimited(response,maxMediaBytes);
     const filename="scene-"+String(index+1).padStart(4,"0")+"."+(contentType==="video/webm"?"webm":"mp4");
     await writeFile(join(directory,filename),bytes);files.push(filename);totalDuration+=Number(row.duration_seconds||0);
    }
    const list=files.map(file=>"file '"+join(directory,file)+"'").join("\n")+"\n";
    const listPath=join(directory,"concat.txt"),outputPath=join(directory,"final.mp4");
    await writeFile(listPath,list,"utf8");
    await runFfmpeg(binary,["-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",listPath,"-c:v","libx264","-preset","veryfast","-crf","22","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-metadata","title=Barkalmo Cinema Studio","-metadata","comment=AI-generated media created with Barkalmo Cinema Studio","-metadata:s:v:0","handler_name=AI-generated video","-movflags","+faststart",outputPath]);
    const finalFile=await stat(outputPath),maxFinalBytes=Number(process.env.BARKALMO_CINEMA_MAX_FINAL_BYTES||4*1024*1024*1024);
    if(!Number.isSafeInteger(finalFile.size)||finalFile.size<=0||!Number.isFinite(maxFinalBytes)||finalFile.size>maxFinalBytes)throw Object.assign(new Error("Final production exceeds the configured export size limit."),{code:"FINAL_ASSET_TOO_LARGE"});
    await ensureStorageQuota(ownerId,finalFile.size);
    const assemblyId=randomUUID(),saved=storage.putAssembledFile?await storage.putAssembledFile({ownerId,projectId,assemblyId,filePath:outputPath}):await storage.putAssembled({ownerId,projectId,assemblyId,bytes:new Uint8Array(await import("node:fs/promises").then(fs=>fs.readFile(outputPath)))});
    await pool.query("insert into public.cinema_assets(project_id,job_id,owner_id,storage_key,media_type,duration_seconds,file_size_bytes,metadata) values($1,null,$2,$3,'video',$4,$5,$6::jsonb)",[projectId,ownerId,saved.storageKey,totalDuration,saved.sizeBytes,JSON.stringify({contentType:"video/mp4",isFinal:true,batchKey,sceneCount:files.length,syntheticDisclosure:"AI-generated media created with Barkalmo Cinema Studio"})]);
    await pool.query("update public.cinema_projects set status='ready',updated_at=now() where id=$1 and owner_id=$2",[projectId,ownerId]);
    return true;
   }finally{await rm(directory,{recursive:true,force:true}).catch(()=>{});}
  }finally{await lock.query("select pg_advisory_unlock(hashtext($1))",[lockKey]).catch(()=>{});lock.release?.();}
 }
 async function runJob(job) {
  try {
   const meta=job.metadata||{};
   const selectedProvider=job.provider_key==="fal-image-reference"?imageReferenceProvider:job.provider_key==="fal-image"?imageProvider:job.provider_key==="fal-video-reference"?referenceVideoProvider:provider;
   if(!selectedProvider?.configured)throw Object.assign(new Error("The selected generation model is not configured."),{code:"GENERATION_MODEL_NOT_CONFIGURED"});
   if(!job.provider_job_id) {
    const sceneId=meta.sceneId;
    let scenePrompt="";
    if(sceneId){const s=await pool.query("select prompt from public.cinema_scenes where id=$1 and project_id=$2 and owner_id=$3",[sceneId,job.project_id,job.owner_id]);if(!s.rowCount)throw Object.assign(new Error("Scene not found."),{code:"SCENE_NOT_FOUND"});scenePrompt=String(s.rows[0].prompt||"").trim();}
    const briefContext=String(job.guidance||"").trim().slice(0,1000),direction=job.settings||{};
    const directionContext=[
     "Character continuity: "+String(direction.cast||"").trim().slice(0,260),
     "Human rendering: "+String(direction.humanStyle||direction.realism||"photorealistic fictional characters").slice(0,100),
     "Location: "+[direction.location,direction.city,direction.country].filter(Boolean).join(", ").slice(0,130),
     "GPS: "+[direction.latitude,direction.longitude].filter(v=>v!==undefined&&v!==null&&v!=="").join(", ").slice(0,60),
     "Weather/time: "+[direction.weather,direction.timeOfDay].filter(Boolean).join(", ").slice(0,100),
     "Genre/language: "+[direction.genre,direction.language].filter(Boolean).join(", ").slice(0,80),
     "Camera: "+String(direction.camera||"").slice(0,100),
     "Audio: "+String(direction.audio||"").slice(0,80)
    ].filter(Boolean).join("; ").slice(0,800);
    const prompt=["Story context: "+briefContext,"Scene direction: "+scenePrompt.slice(0,2800),"Production direction: "+directionContext].filter(Boolean).join("\n\n").slice(0,5000);
    if(!text(prompt))throw Object.assign(new Error("The production brief and scene direction are empty."),{code:"EMPTY_GENERATION_PROMPT"});
    let referenceImageUrl=null;
    if(meta.referenceFileId){const file=await pool.query("select storage_key,mime_type from public.cinema_project_files where id=$1 and project_id=$2 and owner_id=$3 and file_role=$4 and scan_status=$5",[meta.referenceFileId,job.project_id,job.owner_id,"reference_image","clean"]);if(!file.rowCount)throw Object.assign(new Error("Reference image not found."),{code:"REFERENCE_IMAGE_NOT_FOUND"});referenceImageUrl=(await storage.createReadUrl({storageKey:file.rows[0].storage_key,contentType:file.rows[0].mime_type,fileName:"cinema-reference",expiresInSeconds:21600})).url;}
    const submitted=await selectedProvider.submit({prompt,durationSeconds:Number(meta.durationSeconds||job.settings?.durationSeconds||8),aspectRatio:job.settings?.aspectRatio||"16:9",referenceImageUrl,resolution:job.provider_key.startsWith("fal-image")?({"480p":"1K","720p":"1K","1080p":"2K","1440p":"4K","4k":"4K"}[String(job.settings?.resolution||"720p").toLowerCase()]||"1K"):(job.settings?.resolution||"720p"),audioUrl:direction.audioUrl||null,generateAudio:direction.generateAudio!==false});
    await pool.query("update public.cinema_generation_jobs set provider_job_id=$2,status='queued',progress=10,metadata=metadata||$3::jsonb||jsonb_build_object('workerLeaseUntil',null),updated_at=now() where id=$1",[job.id,submitted.requestId,JSON.stringify({statusUrl:submitted.statusUrl,responseUrl:submitted.responseUrl,cancelUrl:submitted.cancelUrl})]);
    return "queued";
   }
   const statusUrl=meta.statusUrl,responseUrl=meta.responseUrl;
   if(!text(statusUrl)||!text(responseUrl))throw Object.assign(new Error("Provider queue metadata is incomplete."),{code:"PROVIDER_METADATA_MISSING"});
   const status=await selectedProvider.status(statusUrl);
   if(["FAILED","ERROR","CANCELLED"].includes(status.status))throw Object.assign(new Error("The generation provider did not complete this scene."),{code:"PROVIDER_GENERATION_FAILED"});
   if(status.status!=="COMPLETED"){if(!["IN_QUEUE","IN_PROGRESS"].includes(status.status))throw Object.assign(new Error("The provider returned an unknown generation state."),{code:"PROVIDER_STATUS_INVALID"});await pool.query("update public.cinema_generation_jobs set status=$2,progress=$3,metadata=metadata||jsonb_build_object('workerLeaseUntil',null),updated_at=now() where id=$1",[job.id,status.status==="IN_QUEUE"?"queued":"running",status.status==="IN_QUEUE"?15:45]);return status.status.toLowerCase();}
   const result=await selectedProvider.result(responseUrl);
   if(result?.has_nsfw_concepts?.some(Boolean))throw Object.assign(new Error("The provider flagged the output for unsafe content."),{code:"OUTPUT_MODERATION_REJECTED"});
   const media=mediaFrom(result);
   const moderation=await moderator.check({mediaUrl:media.url,contentType:media.contentType});
   if(moderation?.verdict!=="safe")throw Object.assign(new Error("Generated media did not pass the output moderation gate."),{code:"OUTPUT_MODERATION_REJECTED"});
   const response=await fetchImpl(media.url,{method:"GET",redirect:"error",signal:AbortSignal.timeout(120000)});
   if(!response.ok)throw Object.assign(new Error("Generated media could not be downloaded."),{code:"ASSET_DOWNLOAD_FAILED"});
   const bytes=await readLimited(response,maxMediaBytes);
   await ensureStorageQuota(job.owner_id,bytes.byteLength);
   const saved=await storage.putGenerated({ownerId:job.owner_id,projectId:job.project_id,jobId:job.id,bytes,contentType:media.contentType,extension:media.extension});
   const c=await pool.connect();try{await c.query("begin");
    await c.query("insert into public.cinema_assets(project_id,job_id,owner_id,storage_key,media_type,file_size_bytes,metadata) values($1,$2,$3,$4,$5,$6,$7::jsonb)",[job.project_id,job.id,job.owner_id,saved.storageKey,media.mediaType,saved.sizeBytes,JSON.stringify({contentType:media.contentType,width:result?.width||null,height:result?.height||null,syntheticDisclosure:"AI-generated media created with Barkalmo Cinema Studio",moderation:{verdict:moderation.verdict,provider:moderation.provider||null,reference:moderation.reference||null}})]);
    await c.query("update public.cinema_generation_jobs set status='succeeded',progress=100,updated_at=now() where id=$1",[job.id]);
    await c.query("update public.cinema_projects set status='generating',updated_at=now() where id=$1 and owner_id=$2",[job.project_id,job.owner_id]);
    await c.query("commit");
    try{await assembleBatch({projectId:job.project_id,ownerId:job.owner_id,batchKey:meta.batchKey});}
    catch(error){await pool.query("update public.cinema_projects set status='failed',updated_at=now() where id=$1 and owner_id=$2",[job.project_id,job.owner_id]);throw error;}
    return "succeeded";
   }catch(e){await c.query("rollback").catch(()=>{});throw e}finally{c.release?.()}
  }catch(error){await settleFailure(job,error);return "failed";}
 }
 return Object.freeze({async runOnce(){
  const jobs=await claim(),results=[];
  for(const job of jobs)results.push(await runJob(job));
  // Recover completed scene batches whose FFmpeg assembly previously failed.
  // Scene jobs remain succeeded; retry assembly without re-running paid generation.
  const pending=await pool.query(`select j.project_id,j.owner_id,j.metadata->>'batchKey' as batch_key
   from public.cinema_generation_jobs j
   join public.cinema_projects p on p.id=j.project_id and p.owner_id=j.owner_id
   where j.status='succeeded' and nullif(j.metadata->>'batchKey','') is not null and p.production_type not in ('image','poster')
   group by j.project_id,j.owner_id,j.metadata->>'batchKey'
   having bool_and(j.status='succeeded')
    and not exists(select 1 from public.cinema_assets a where a.project_id=j.project_id and a.owner_id=j.owner_id and a.metadata->>'batchKey'=j.metadata->>'batchKey' and a.metadata->>'isFinal'='true')`);
  const assemblies=[];
  for(const batch of pending.rows){
   try{assemblies.push({projectId:batch.project_id,batchKey:batch.batch_key,status:await assembleBatch({projectId:batch.project_id,ownerId:batch.owner_id,batchKey:batch.batch_key})?"ready":"waiting"});}
   catch(error){assemblies.push({projectId:batch.project_id,batchKey:batch.batch_key,status:"retry_pending",code:typeof error?.code==="string"?error.code:"ASSEMBLY_FAILED"});}
  }
  return {claimed:jobs.length,results,assemblies};
 }});
}
