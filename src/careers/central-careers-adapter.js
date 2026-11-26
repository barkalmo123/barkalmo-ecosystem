const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:JSON_HEADERS});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
const PROFILE_KEYS=new Set(["personal","education","professional","experience","skills","certifications","languages","portfolio","hobbies"]);
const safeProfile=profile=>{const out={};for(const k of PROFILE_KEYS)if(profile?.[k]!==undefined)out[k]=profile[k];return out;};
const readiness=profile=>{const p=profile||{},personal=p.personal||{};return {readyForApplications:!!(str(personal.fullName||personal.name)&&str(personal.email)&&str(p.education)&&str(p.professional?.summary||p.professional)&&str(p.experience)&&str(p.skills)),missingRequired:[...(!str(personal.fullName||personal.name)?["Full name"]:[]),...(!str(personal.email)?["Email"]:[]),...(!str(p.education)?["Education"]:[]),...(!str(p.professional?.summary||p.professional)?["Professional summary"]:[]),...(!str(p.experience)?["Experience"]:[]),...(!str(p.skills)?["Skills"]:[])]};};
const fail=(status,code,message)=>reply(status,{error:{code,message}});
export function createCentralCareersDispatcher({pool}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("Central Careers requires a transaction-capable Ecosystem database pool.");
 return async function dispatch(route,req){
  if(route?.id==="careers-public-vacancies"&&req.method==="GET"&&req.pathname==="/api/public/careers/vacancies"){
   try{const q=await pool.query("select id,title,department,employment_type,location,description,closing_at from careers_private.vacancies where status='published' and (closing_at is null or closing_at>now()) order by created_at desc limit 100");return reply(200,{data:q.rows});}
   catch{return fail(503,"CAREERS_UNAVAILABLE","Open vacancies are temporarily unavailable.");}
  }
  if(route?.id!=="careers-candidate-api")return fail(404,"NOT_FOUND","Careers route not found.");
  const accountId=req.identity?.subject;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId||""))return fail(401,"AUTH_REQUIRED","Verified account identity is required.");
  let body={};if(req.body?.length){try{body=JSON.parse(new TextDecoder().decode(req.body));}catch{return fail(400,"INVALID_BODY","A valid JSON object is required.");}if(!obj(body))return fail(400,"INVALID_BODY","A JSON object is required.");}
  const path=req.pathname,method=req.method;
  try{
   if(method==="GET"&&path==="/api/careers/me/profile"){
    const q=await pool.query("select profile,version,updated_at from careers_private.candidate_profiles where account_id=$1",[accountId]);
    const row=q.rows[0];return reply(200,{data:row?{profile:row.profile,version:row.version,updatedAt:row.updated_at}:{profile:{},version:0,updatedAt:null}});
   }
   if(method==="GET"&&path==="/api/careers/me/workspace"){
    const [p,a,v]=await Promise.all([
     pool.query("select profile,version,updated_at from careers_private.candidate_profiles where account_id=$1",[accountId]),
     pool.query("select a.id,a.stage,a.version,a.submitted_at,a.updated_at,v.title as vacancy_title,v.department,v.employment_type from careers_private.applications a join careers_private.vacancies v on v.id=a.vacancy_id where a.applicant_id=$1 order by a.submitted_at desc limit 100",[accountId]),
     pool.query("select id,title,department,employment_type,location,description,requirements,closing_at from careers_private.vacancies where status='published' and (closing_at is null or closing_at>now()) order by created_at desc limit 100")
    ]);
    const profile=p.rows[0]?.profile||{},r=readiness(profile);
    return reply(200,{data:{profile,profileVersion:p.rows[0]?.version||0,readiness:{...r,percentage:r.readyForApplications?100:Math.round((6-r.missingRequired.length)/6*100)},applications:a.rows.map(x=>({id:x.id,stage:x.stage,version:x.version,submittedAt:x.submitted_at,updatedAt:x.updated_at,title:x.vacancy_title,vacancyTitle:x.vacancy_title,department:x.department})),openVacancies:v.rows,candidateName:profile.personal?.fullName||profile.personal?.name||null}});
   }
   if(method==="GET"&&path==="/api/careers/vacancies"){
    const q=await pool.query("select id,title,department,employment_type,location,description,requirements,closing_at from careers_private.vacancies where status='published' and (closing_at is null or closing_at>now()) order by created_at desc limit 100");
    return reply(200,{data:q.rows});
   }
   if(method==="PATCH"&&path==="/api/careers/me/profile"){
    if(!Number.isSafeInteger(body.expectedVersion)||!obj(body.patch)||Object.keys(body.patch).some(k=>!PROFILE_KEYS.has(k)))return fail(400,"INVALID_PROFILE","A valid profile patch and expectedVersion are required.");
    const current=await pool.query("select profile,version from careers_private.candidate_profiles where account_id=$1",[accountId]);
    const row=current.rows[0],version=row?.version||0;if(version!==body.expectedVersion)return fail(409,"STALE_PROFILE","Your profile changed. Reload before saving.");
    const next={...(row?.profile||{}),...body.patch};
    const saved=await pool.query(`insert into careers_private.candidate_profiles(account_id,profile,version) values($1,$2::jsonb,1)
      on conflict(account_id) do update set profile=excluded.profile,version=careers_private.candidate_profiles.version+1,updated_at=now()
      returning profile,version,updated_at`,[accountId,JSON.stringify(safeProfile(next))]);
    return reply(200,{data:{profile:saved.rows[0].profile,version:saved.rows[0].version,updatedAt:saved.rows[0].updated_at}});
   }
   if(method==="POST"&&path==="/api/careers/applications"){
    if(!str(body.vacancyId)||!obj(body.answers||{}))return fail(400,"INVALID_APPLICATION","A vacancy and answers object are required.");
    const client=await pool.connect();try{await client.query("begin");
     const profile=await client.query("select profile from careers_private.candidate_profiles where account_id=$1 for update",[accountId]);
     const p=profile.rows[0]?.profile||{},ready=readiness(p);if(!ready.readyForApplications){await client.query("rollback");return fail(409,"PROFILE_INCOMPLETE","Complete required profile sections before applying.");}
     const vacancy=await client.query("select id from careers_private.vacancies where id=$1 and status='published' and (closing_at is null or closing_at>now()) for share",[body.vacancyId]);
     if(!vacancy.rowCount){await client.query("rollback");return fail(409,"VACANCY_CLOSED","This vacancy is no longer accepting applications.");}
     const inserted=await client.query("insert into careers_private.applications(vacancy_id,applicant_id,profile_snapshot,answers) values($1,$2,$3::jsonb,$4::jsonb) on conflict(vacancy_id,applicant_id) do nothing returning id,stage,version,submitted_at",[body.vacancyId,accountId,JSON.stringify(p),JSON.stringify(body.answers)]);
     if(!inserted.rowCount){await client.query("rollback");return fail(409,"DUPLICATE_APPLICATION","You have already applied for this vacancy.");}
     await client.query("commit");return reply(201,{data:inserted.rows[0]});
    }catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release?.();}
   }
   const withdrawal=/^\/api\/careers\/applications\/([0-9a-f-]{36})\/withdraw$/.exec(path);
   if(method==="POST"&&withdrawal){
    if(!Number.isSafeInteger(body.expectedVersion))return fail(400,"INVALID_REQUEST","expectedVersion is required.");
    const q=await pool.query("update careers_private.applications set stage='withdrawn',version=version+1,updated_at=now() where id=$1 and applicant_id=$2 and version=$3 and stage not in ('hired','rejected','withdrawn') returning id,stage,version",[withdrawal[1],accountId,body.expectedVersion]);
    if(!q.rowCount)return fail(409,"STALE_APPLICATION","Application could not be withdrawn; refresh and check its status.");
    return reply(200,{data:q.rows[0]});
   }
   if(method==="GET"&&path==="/api/careers/me/matches")return reply(200,{data:[]});
   if(method==="POST"&&path==="/api/careers/me/cv/import")return fail(503,"CV_UPLOAD_NOT_READY","Secure private CV upload and malware scanning are not yet connected. Do not upload a CV here yet.");
   if(method==="POST"&&path==="/api/careers/me/cv/confirm")return fail(503,"CV_CONFIRM_NOT_READY","CV extraction is not yet configured.");
   return fail(404,"NOT_FOUND","Careers endpoint was not found.");
  }catch(error){return fail(500,"CAREERS_UNAVAILABLE","Careers could not complete this request. Try again later.");}
 };
}
