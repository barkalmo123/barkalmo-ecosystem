const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:JSON_HEADERS});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
const PROFILE_KEYS=new Set(["personal","education","professional","experience","skills","certifications","languages","portfolio","hobbies"]);
const safeProfile=profile=>{const out={};for(const k of PROFILE_KEYS)if(profile?.[k]!==undefined)out[k]=profile[k];return out;};
const readiness=profile=>{const p=profile||{},personal=p.personal||{};return {readyForApplications:!!(str(personal.fullName||personal.name)&&str(personal.email)&&str(p.education)&&str(p.professional?.summary||p.professional)&&str(p.experience)&&str(p.skills)),missingRequired:[...(!str(personal.fullName||personal.name)?["Full name"]:[]),...(!str(personal.email)?["Email"]:[]),...(!str(p.education)?["Education"]:[]),...(!str(p.professional?.summary||p.professional)?["Professional summary"]:[]),...(!str(p.experience)?["Experience"]:[]),...(!str(p.skills)?["Skills"]:[])]};};
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const MATCH_WEIGHTS={education:25,experience:30,skills:25,professional:10,certifications:5,languages:5};
function assessCandidate(profile={},requirements={}){
 const criteria=obj(requirements)?requirements:{},components={},matchedEvidence=[],gaps=[];let weighted=0,total=0;
 for(const [category,weight] of Object.entries(MATCH_WEIGHTS)){
  const required=Array.isArray(criteria[category])?criteria[category].filter(str):[];
  if(!required.length)continue;
  const haystack=JSON.stringify(profile?.[category]??"").toLowerCase();let matched=0;
  for(const item of required){const found=haystack.includes(item.toLowerCase());if(found){matched++;matchedEvidence.push({category,criterion:item});}else gaps.push({category,criterion:item});}
  const score=Math.round(matched/required.length*100);components[category]={score,weight,matched,total:required.length};weighted+=score*weight;total+=weight;
 }
 const evidenceProfile={education:profile?.education,experience:profile?.experience,professional:profile?.professional,skills:profile?.skills,certifications:profile?.certifications,languages:profile?.languages,portfolio:profile?.portfolio};
 const profileText=JSON.stringify(evidenceProfile).toLowerCase();
 const categorized=Object.keys(MATCH_WEIGHTS).some(key=>Array.isArray(criteria[key])&&criteria[key].some(str));
 const generic=Array.isArray(criteria.items)?criteria.items.filter(str):Array.isArray(criteria.qualifications)?criteria.qualifications.filter(str):[];
 if(!categorized&&generic.length){let matched=0;for(const item of generic){if(profileText.includes(item.toLowerCase())){matched++;matchedEvidence.push({category:"general",criterion:item});}else gaps.push({category:"general",criterion:item});}const score=Math.round(matched/generic.length*100);components.general={score,weight:100,matched,total:generic.length};weighted=score;total=100;}
 const mandatory=Array.isArray(criteria.mandatory)?criteria.mandatory.filter(str):[];
 const missingMandatory=mandatory.filter(item=>!profileText.includes(item.toLowerCase()));
 return {percentage:total?Math.round(weighted/total):null,components,matchedEvidence,gaps,mandatoryCriteria:mandatory,missingMandatory,eligible:total>0&&missingMandatory.length===0&&Math.round(weighted/total)>=60,scoringNote:"Indicative evidence match only. It is not a hiring decision. Recruiters must verify evidence and apply consistent, job-related criteria."};
}

async function queueCareersNotification(client,{applicationId,eventKey,eventType,subject,textBody}){
 const recipient=await client.query(`select u.email,coalesce(cp.profile->'personal'->>'fullName',cp.profile->'personal'->>'name') as display_name
  from careers_private.applications a join identity_private.accounts u on u.id=a.applicant_id::text
  left join careers_private.candidate_profiles cp on cp.account_id=a.applicant_id
  where a.id=$1::uuid and u.status='active' and u.verified_at is not null limit 1`,[applicationId]);
 const email=recipient.rows?.[0]?.email;if(!str(email))return false;
 await client.query(`insert into careers_private.notification_outbox(event_key,application_id,event_type,recipient_email,recipient_name,subject,text_body)
  values($1,$2::uuid,$3,$4,$5,$6,$7) on conflict(event_key) do nothing`,
 [eventKey,applicationId,eventType,email,recipient.rows[0].display_name||null,subject,textBody.slice(0,5000)]);
 return true;
}
async function queueRecruiterNotification(client,{applicationId,eventKey,eventType,subject,textBody}){
 const recipients=await client.query(`select distinct a.id as account_id,a.email
  from identity_private.accounts a
  join access_private.role_assignments ra on ra.account_id=a.id and ra.revoked_at is null
  join access_private.role_capabilities rc on rc.role_id=ra.role_id
  where rc.capability_key in ('careers:recruitment:manage','admin:careers:manage')
   and a.status='active' and a.verified_at is not null and a.email is not null`);
 for(const recipient of recipients.rows||[]){
  await client.query(`insert into careers_private.notification_outbox(event_key,application_id,event_type,recipient_email,recipient_name,subject,text_body)
   values($1,$2::uuid,$3,$4,null,$5,$6) on conflict(event_key) do nothing`,
  [eventKey+":recruiter:"+recipient.account_id,applicationId,eventType,recipient.email,subject,textBody.slice(0,5000)]);
 }
 return (recipients.rows||[]).length>0;
}
export function createCentralCareersDispatcher({pool,cvService=null}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("Central Careers requires a transaction-capable Ecosystem database pool.");
 return async function dispatch(route,req){
  if(route?.id==="careers-public-vacancies"&&req.method==="GET"&&req.pathname==="/api/public/careers/vacancies"){
   try{const q=await pool.query("select id,title,department,employment_type,location,description,closing_at,is_featured as featured,featured_until as \"featuredUntil\" from careers_private.vacancies where status='published' and (closing_at is null or closing_at>now()) order by (is_featured and (featured_until is null or featured_until>now())) desc,created_at desc limit 100");return reply(200,{data:q.rows});}
   catch{return fail(503,"CAREERS_UNAVAILABLE","Open vacancies are temporarily unavailable.");}
  }
  if(route?.id==="careers-admin-api"){
   const adminId=req.identity?.subject;
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(adminId||""))return fail(401,"AUTH_REQUIRED","Verified recruiter identity is required.");
   let adminBody={};if(req.body?.length){try{adminBody=JSON.parse(new TextDecoder().decode(req.body));}catch{return fail(400,"INVALID_BODY","A valid JSON object is required.");}if(!obj(adminBody))return fail(400,"INVALID_BODY","A JSON object is required.");}
   try{
    if(req.method==="GET"&&req.pathname==="/api/admin/careers/applications"){
     const params=new URLSearchParams(req.search||"");for(const key of params.keys())if(!["vacancyId","stage"].includes(key)||params.getAll(key).length!==1)return fail(400,"INVALID_QUERY","Unsupported query parameter.");
     const q=await pool.query(`select a.id,a.vacancy_id,a.stage,a.version,a.submitted_at,a.profile_snapshot,v.requirements as vacancy_requirements,a.candidate_feedback,a.candidate_feedback_published_at,v.title as vacancy_title,coalesce(cp.profile->'personal'->>'fullName',cp.profile->'personal'->>'name') as candidate_name,cp.profile->'personal'->>'email' as candidate_email,coalesce((select json_agg(json_build_object('id',i.id,'startsAt',i.starts_at,'durationMinutes',i.duration_minutes,'type',i.interview_type,'locationOrLink',i.location_or_link,'candidateMessage',i.candidate_message,'status',i.status,'updatedAt',i.updated_at) order by i.starts_at) from careers_private.interviews i where i.application_id=a.id),'[]'::json) as interviews,coalesce((select json_agg(json_build_object('id',o.id,'salaryAmount',o.salary_amount,'currency',o.currency,'employmentType',o.employment_type,'startDate',o.start_date,'expiresAt',o.expires_at,'candidateMessage',o.candidate_message,'status',o.status,'respondedAt',o.responded_at) order by o.created_at desc) from careers_private.offers o where o.application_id=a.id),'[]'::json) as offers from careers_private.applications a join careers_private.vacancies v on v.id=a.vacancy_id left join careers_private.candidate_profiles cp on cp.account_id=a.applicant_id where ($1::uuid is null or a.vacancy_id=$1) and ($2::text is null or a.stage=$2) order by a.submitted_at desc limit 250`,[params.get("vacancyId")||null,params.get("stage")||null]);
     return reply(200,{data:q.rows.map(row=>({...row,candidateMatch:assessCandidate(row.profile_snapshot,row.vacancy_requirements)}))});
    }
    if(req.method==="GET"&&req.pathname==="/api/admin/careers/vacancies"){
     const q=await pool.query("select id,title,department,employment_type,location,description,requirements,status,closing_at,version,created_at from careers_private.vacancies order by created_at desc limit 200");
     return reply(200,{data:q.rows});
    }
    if(req.method==="POST"&&req.pathname==="/api/admin/careers/vacancies"){
     const b=adminBody;if(!str(b.title)||!str(b.department)||!str(b.description)||!obj(b.requirements||{}))return fail(400,"INVALID_VACANCY","Title, department, description and requirements are required.");
     const q=await pool.query("insert into careers_private.vacancies(title,department,employment_type,location,description,requirements,created_by) values($1,$2,$3,$4,$5,$6::jsonb,$7) returning id,title,status,version,created_at",[b.title.trim().slice(0,160),b.department.trim().slice(0,120),str(b.employmentType)?b.employmentType.trim().slice(0,60):null,str(b.location)?b.location.trim().slice(0,120):null,b.description.trim().slice(0,12000),JSON.stringify(b.requirements||{}),adminId]);
     return reply(201,{data:q.rows[0]});
    }
    const draft=/^\/api\/admin\/careers\/vacancies\/([0-9a-f-]{36})$/.exec(req.pathname);
    if(req.method==="PATCH"&&draft){
     const b=adminBody,allowed=new Set(["title","department","employmentType","location","description","requirements"]);
     if(!Number.isSafeInteger(b.expectedVersion)||!obj(b.patch)||Object.keys(b.patch).some(k=>!allowed.has(k)))return fail(400,"INVALID_VACANCY","A supported patch and expectedVersion are required.");
     const current=await pool.query("select status from careers_private.vacancies where id=$1",[draft[1]]);if(!current.rowCount||current.rows[0].status!=="draft")return fail(409,"VACANCY_NOT_EDITABLE","Only draft vacancies can be edited.");
     const p=b.patch,fields={title:"title",department:"department",employmentType:"employment_type",location:"location",description:"description",requirements:"requirements"};
     const sets=[],values=[draft[1],b.expectedVersion];for(const [k,v] of Object.entries(p)){if(k==="requirements"&&!obj(v))return fail(400,"INVALID_VACANCY","Requirements must be an object.");values.push(k==="requirements"?JSON.stringify(v):String(v).trim());sets.push(fields[k]+"=$"+values.length+(k==="requirements"?"::jsonb":""));}
     if(!sets.length)return fail(400,"INVALID_VACANCY","No supported fields were supplied.");
     sets.push("version=version+1","updated_at=now()");
     const q=await pool.query("update careers_private.vacancies set "+sets.join(",")+" where id=$1 and version=$2 and status='draft' returning id,title,status,version,updated_at",values);
     if(!q.rowCount)return fail(409,"STALE_VACANCY","The vacancy changed. Reload before saving.");return reply(200,{data:q.rows[0]});
    }
    const publish=/^\/api\/admin\/careers\/vacancies\/([0-9a-f-]{36})\/publish$/.exec(req.pathname);
    if(req.method==="POST"&&publish){
     const closingAt=adminBody.closingAt||null;if(closingAt&&(!Number.isFinite(Date.parse(closingAt))||Date.parse(closingAt)<=Date.now()))return fail(400,"INVALID_CLOSING_DATE","Closing date must be in the future.");
     const q=await pool.query("update careers_private.vacancies set status='published',closing_at=$2,version=version+1,updated_at=now() where id=$1 and status='draft' returning id,title,status,closing_at,version",[publish[1],closingAt]);
     if(!q.rowCount)return fail(409,"VACANCY_NOT_PUBLISHABLE","Only a draft vacancy can be published.");return reply(200,{data:q.rows[0]});
    }
    const featureRoute=/^\/api\/admin\/careers\/vacancies\/([0-9a-f-]{36})\/(feature|unfeature)$/.exec(req.pathname);
    if(req.method==="POST"&&featureRoute){
     const action=featureRoute[2],reason=adminBody.reason,until=adminBody.featuredUntil||null;
     if(!str(reason)||reason.trim().length<3||reason.trim().length>500)return fail(400,"FEATURE_REASON_REQUIRED","Provide an audit reason between 3 and 500 characters.");
     if(action==="feature"&&until&&(!Number.isFinite(Date.parse(until))||Date.parse(until)<=Date.now()))return fail(400,"INVALID_FEATURE_EXPIRY","Featured expiry must be a future date.");
     const client=await pool.connect();let began=false;
     try{
      await client.query("begin");began=true;
      const vacancy=await client.query("select id,status,is_featured,featured_until from careers_private.vacancies where id=$1 for update",[featureRoute[1]]);
      if(!vacancy.rowCount||vacancy.rows[0].status!=="published"){await client.query("rollback");began=false;return fail(409,"VACANCY_NOT_PUBLISHED","Only published vacancies can be featured.");}
      const pricing=await client.query("select pricing_mode,amount,currency,active from billing_private.service_pricing where service_key='careers.featured-vacancy'");
      const price=pricing.rows[0]||{pricing_mode:"unset",amount:null,currency:"KES",active:false};
      if(action==="feature"&&(!price.active||price.pricing_mode==="unset")){await client.query("rollback");began=false;return fail(409,"FEATURED_VACANCY_PRICING_NOT_CONFIGURED","Administrator must configure featured-vacancy pricing before this option can be used.");}
      if(action==="feature"&&price.pricing_mode!=="free"){await client.query("rollback");began=false;return fail(price.pricing_mode==="fixed"?402:409,price.pricing_mode==="fixed"?"FEATURED_VACANCY_PAYMENT_REQUIRED":"FEATURED_VACANCY_QUOTE_REQUIRED","Featured vacancy payment or quotation must be completed before promotion. Checkout is not connected yet.");}
      const saved=await client.query("update careers_private.vacancies set is_featured=$2,featured_until=$3,featured_by_account_id=$4,featured_updated_at=now(),version=version+1,updated_at=now() where id=$1 returning id,title,status,is_featured as featured,featured_until as \"featuredUntil\",version",[featureRoute[1],action==="feature",action==="feature"?until:null,adminId]);
      await client.query("insert into careers_private.vacancy_feature_events(vacancy_id,actor_account_id,action,pricing_mode,amount,currency,reason) values($1,$2,$3,$4,$5,$6,$7)",[featureRoute[1],adminId,action,price.pricing_mode,price.amount,price.currency,reason.trim()]);
      await client.query("commit");began=false;return reply(200,{data:saved.rows[0],message:action==="feature"?"Vacancy featured under the administrator-configured free pricing mode.":"Vacancy removed from featured placement."});
     }catch(error){if(began)await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
    }
    const interviewRoute=/^\/api\/admin\/careers\/applications\/([0-9a-f-]{36})\/interviews$/.exec(req.pathname);
    if(req.method==="POST"&&interviewRoute){
     const b=adminBody,starts=Date.parse(b.startsAt),duration=Number(b.durationMinutes),type=b.type;
     if(!Number.isFinite(starts)||starts<=Date.now()||!Number.isSafeInteger(duration)||duration<15||duration>240||!["video","phone","onsite"].includes(type)||!(b.locationOrLink===undefined||typeof b.locationOrLink==="string")||!(b.candidateMessage===undefined||typeof b.candidateMessage==="string")||(b.candidateMessage||"").length>2000||(b.locationOrLink||"").length>1000)return fail(400,"INVALID_INTERVIEW","Provide a future date, duration from 15 to 240 minutes, format and optional meeting details.");
     const client=await pool.connect();
     try{
      await client.query("begin");
      const app=await client.query("select id,stage from careers_private.applications where id=$1 for update",[interviewRoute[1]]);
      if(!app.rowCount){await client.query("rollback");return fail(404,"APPLICATION_NOT_FOUND","Application was not found.");}
      if(!["shortlisted","interview","assessment"].includes(app.rows[0].stage)){await client.query("rollback");return fail(409,"INTERVIEW_STAGE_REQUIRED","Move the application to shortlisted, interview or assessment before scheduling.");
      }
      const saved=await client.query("insert into careers_private.interviews(application_id,starts_at,duration_minutes,interview_type,location_or_link,candidate_message,created_by) values($1,$2,$3,$4,$5,$6,$7) returning id,starts_at,duration_minutes,interview_type,status,created_at",[interviewRoute[1],new Date(starts).toISOString(),duration,type,str(b.locationOrLink)?b.locationOrLink.trim().slice(0,1000):null,str(b.candidateMessage)?b.candidateMessage.trim().slice(0,2000):null,adminId]);
      await queueCareersNotification(client,{applicationId:interviewRoute[1],eventKey:"interview:"+saved.rows[0].id+":scheduled",eventType:"interview_scheduled",subject:"Your Barkalmo interview is scheduled",textBody:"Your interview is scheduled for "+new Date(starts).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})+". Format: "+type+". Duration: "+duration+" minutes."+(str(b.locationOrLink)?"\nMeeting details: "+b.locationOrLink.trim():"")+(str(b.candidateMessage)?"\nMessage: "+b.candidateMessage.trim():"")+"\nSign in to your Barkalmo candidate workspace for the latest details."});
      await client.query("commit");return reply(201,{data:saved.rows[0]});
     }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
    }
    const interviewLifecycle=/^\/api\/admin\/careers\/interviews\/([0-9a-f-]{36})$/.exec(req.pathname);
    if(req.method==="PATCH"&&interviewLifecycle){
     const b=adminBody,action=b.action,expected=Date.parse(b.expectedUpdatedAt);
     if(!["reschedule","cancel","complete"].includes(action)||!Number.isFinite(expected))return fail(400,"INVALID_INTERVIEW_UPDATE","An action and expectedUpdatedAt value are required.");
     const client=await pool.connect();
     try{
      await client.query("begin");
      const current=await client.query("select id,application_id,starts_at,duration_minutes,interview_type,location_or_link,candidate_message,status,updated_at from careers_private.interviews where id=$1 for update",[interviewLifecycle[1]]);
      if(!current.rowCount){await client.query("rollback");return fail(404,"INTERVIEW_NOT_FOUND","Interview was not found.");}
      const row=current.rows[0];
      if(new Date(row.updated_at).getTime()!==expected){await client.query("rollback");return fail(409,"STALE_INTERVIEW","This interview changed. Reload before updating it.");}
      if(row.status!=="scheduled"){await client.query("rollback");return fail(409,"INTERVIEW_CLOSED","Only scheduled interviews can be changed.");}
      let saved;
      if(action==="reschedule"){
       const starts=Date.parse(b.startsAt),duration=Number(b.durationMinutes),type=b.type||row.interview_type;
       if(!Number.isFinite(starts)||starts<=Date.now()||!Number.isSafeInteger(duration)||duration<15||duration>240||!["video","phone","onsite"].includes(type)||!(b.locationOrLink===undefined||typeof b.locationOrLink==="string")||(b.locationOrLink||"").length>1000){await client.query("rollback");return fail(400,"INVALID_INTERVIEW","Provide a future date, duration from 15 to 240 minutes and valid interview format.");}
       saved=await client.query("update careers_private.interviews set starts_at=$2,duration_minutes=$3,interview_type=$4,location_or_link=$5,updated_at=now() where id=$1 returning id,starts_at,duration_minutes,interview_type,status,location_or_link,updated_at",[row.id,new Date(starts).toISOString(),duration,type,b.locationOrLink===undefined?row.location_or_link:(str(b.locationOrLink)?b.locationOrLink.trim().slice(0,1000):null)]);
      }else{
       if(action==="complete"&&new Date(row.starts_at).getTime()>Date.now()){await client.query("rollback");return fail(409,"INTERVIEW_NOT_STARTED","A future interview cannot be marked completed.");}
       saved=await client.query("update careers_private.interviews set status=$2,updated_at=now() where id=$1 returning id,starts_at,duration_minutes,interview_type,status,location_or_link,updated_at",[row.id,action==="cancel"?"cancelled":"completed"]);
      }
      await client.query("insert into careers_private.interview_events(interview_id,event_type,previous_values,new_values,actor_id) values($1,$2,$3::jsonb,$4::jsonb,$5)",[row.id,action==="reschedule"?"rescheduled":action==="cancel"?"cancelled":"completed",JSON.stringify({startsAt:row.starts_at,durationMinutes:row.duration_minutes,type:row.interview_type,locationOrLink:row.location_or_link,status:row.status}),JSON.stringify(saved.rows[0]),adminId]);
      if(action==="reschedule"||action==="cancel")await queueCareersNotification(client,{applicationId:row.application_id,eventKey:"interview:"+row.id+":"+action+":"+new Date(saved.rows[0].updated_at).getTime(),eventType:action==="reschedule"?"interview_rescheduled":"interview_cancelled",subject:action==="reschedule"?"Your Barkalmo interview was rescheduled":"Your Barkalmo interview was cancelled",textBody:action==="reschedule"?"Your interview has been rescheduled to "+new Date(saved.rows[0].starts_at).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})+". Sign in to your candidate workspace for the updated details.":"Your interview has been cancelled. Sign in to your candidate workspace for further updates."});
      await client.query("commit");return reply(200,{data:saved.rows[0]});
     }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
    }
    const feedbackRoute=/^\/api\/admin\/careers\/applications\/([0-9a-f-]{36})\/feedback$/.exec(req.pathname);
    if((req.method==="POST"||req.method==="PATCH")&&feedbackRoute){
     const b=adminBody;
     if(typeof b.feedback!=="string"||b.feedback.length>2000||typeof b.publish!=="boolean")return fail(400,"INVALID_FEEDBACK","Feedback (maximum 2,000 characters) and a publish boolean are required.");
     const feedback=b.feedback.trim()||null;
     const q=await pool.query("update careers_private.applications set candidate_feedback=$2,candidate_feedback_published_at=case when $3 then now() else null end,updated_at=now(),version=version+1 where id=$1 returning id,candidate_feedback,candidate_feedback_published_at,version",[feedbackRoute[1],feedback,b.publish&&!!feedback]);
     if(!q.rowCount)return fail(404,"APPLICATION_NOT_FOUND","Application was not found.");
     return reply(200,{data:q.rows[0]});
    }

    if(req.method==="GET"&&req.pathname==="/api/admin/careers/assessments"){
     const q=await pool.query("select x.id,x.application_id,x.title,x.instructions,x.due_at,x.status,x.outcome,x.candidate_feedback,x.feedback_published_at,x.reviewer_note,x.created_at,coalesce(json_build_object('responseText',s.response_text,'submittedAt',s.submitted_at,'updatedAt',s.updated_at),'{}'::json) as submission,a.applicant_id,v.title as vacancy_title,coalesce(cp.profile->'personal'->>'fullName',cp.profile->'personal'->>'name') as candidate_name from careers_private.assessments x join careers_private.applications a on a.id=x.application_id join careers_private.vacancies v on v.id=a.vacancy_id left join careers_private.candidate_profiles cp on cp.account_id=a.applicant_id left join careers_private.assessment_submissions s on s.assessment_id=x.id order by x.created_at desc limit 250");
     return reply(200,{data:q.rows});
    }
    const assessmentCreate=/^\/api\/admin\/careers\/applications\/([0-9a-f-]{36})\/assessments$/.exec(req.pathname);
    if(req.method==="POST"&&assessmentCreate){
     const b=adminBody,due=Date.parse(b.dueAt);
     if(!str(b.title)||b.title.trim().length<3||!str(b.instructions)||b.instructions.length>8000||!Number.isFinite(due)||due<=Date.now())return fail(400,"INVALID_ASSESSMENT","Provide a title, instructions (maximum 8,000 characters) and a future deadline.");
     const client=await pool.connect();
     try{
      await client.query("begin");
      const app=await client.query("select id,stage from careers_private.applications where id=$1 for update",[assessmentCreate[1]]);
      if(!app.rowCount){await client.query("rollback");return fail(404,"APPLICATION_NOT_FOUND","Application was not found.");}
      if(!["shortlisted","interview","assessment"].includes(app.rows[0].stage)){await client.query("rollback");return fail(409,"ASSESSMENT_STAGE_REQUIRED","Move the application to shortlisted, interview or assessment before assigning an assessment.");}
      const saved=await client.query("insert into careers_private.assessments(application_id,title,instructions,due_at,created_by) values($1,$2,$3,$4,$5) returning id,application_id,title,instructions,due_at,status,created_at",[assessmentCreate[1],b.title.trim().slice(0,160),b.instructions.trim().slice(0,8000),new Date(due).toISOString(),adminId]);
      await queueCareersNotification(client,{applicationId:assessmentCreate[1],eventKey:"assessment:"+saved.rows[0].id+":assigned",eventType:"assessment_assigned",subject:"A Barkalmo assessment has been assigned to you",textBody:"Assessment: "+saved.rows[0].title+"\nDeadline: "+new Date(due).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})+"\nInstructions: "+saved.rows[0].instructions+"\nSign in to your Barkalmo candidate workspace to submit your response."});
      await client.query("commit");return reply(201,{data:saved.rows[0]});
     }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
    }
    const assessmentReview=/^\/api\/admin\/careers\/assessments\/([0-9a-f-]{36})\/review$/.exec(req.pathname);
    if(req.method==="PATCH"&&assessmentReview){
     const b=adminBody;
     if(!["passed","needs_revision","not_passed"].includes(b.outcome)||!(b.feedback===undefined||typeof b.feedback==="string")||!(b.reviewerNote===undefined||typeof b.reviewerNote==="string")||(b.feedback||"").length>2000||(b.reviewerNote||"").length>2000||typeof b.publish!=="boolean")return fail(400,"INVALID_ASSESSMENT_REVIEW","Choose a valid outcome and provide bounded feedback, reviewer note and publish decision.");
     const feedback=str(b.feedback)?b.feedback.trim():null;
     const q=await pool.query("update careers_private.assessments set status='reviewed',outcome=$2,candidate_feedback=$3,feedback_published_at=case when $4 and $3 is not null then now() else null end,reviewer_note=$5,updated_at=now() where id=$1 and status in ('submitted','reviewed') returning id,status,outcome,candidate_feedback,feedback_published_at,updated_at",[assessmentReview[1],b.outcome,feedback,b.publish,str(b.reviewerNote)?b.reviewerNote.trim():null]);
     if(!q.rowCount)return fail(409,"ASSESSMENT_NOT_REVIEWABLE","Assessment must have a candidate submission before it can be reviewed.");return reply(200,{data:q.rows[0]});
    }


    if(req.method==="GET"&&req.pathname==="/api/admin/careers/hire-handoffs"){
     const q=await pool.query("select h.id,h.application_id,h.offer_id,h.applicant_id,h.department_id,h.position_id,h.status,h.created_at,h.routed_at,v.title as vacancy_title,coalesce(cp.profile->'personal'->>'fullName',cp.profile->'personal'->>'name') as candidate_name from careers_private.hire_handoffs h join careers_private.applications a on a.id=h.application_id join careers_private.vacancies v on v.id=a.vacancy_id left join careers_private.candidate_profiles cp on cp.account_id=h.applicant_id order by h.created_at desc limit 200");
     return reply(200,{data:q.rows});
    }
    const offerCreate=/^\/api\/admin\/careers\/applications\/([0-9a-f-]{36})\/offer$/.exec(req.pathname);
    if(req.method==="POST"&&offerCreate){
     const b=adminBody,expires=Date.parse(b.expiresAt),amount=b.salaryAmount===undefined||b.salaryAmount===null||b.salaryAmount===""?null:Number(b.salaryAmount),currency=b.currency||"KES";
     if(!Number.isFinite(expires)||expires<=Date.now()||!(amount===null||(Number.isFinite(amount)&&amount>=0&&amount<=1000000000000))||!["KES","USD","EUR","GBP"].includes(currency)||!(b.employmentType===undefined||typeof b.employmentType==="string")||!(b.startDate===undefined||b.startDate===null||/^\d{4}-\d{2}-\d{2}$/.test(b.startDate))||!(b.candidateMessage===undefined||typeof b.candidateMessage==="string")||(b.candidateMessage||"").length>2000)return fail(400,"INVALID_OFFER","Provide a future expiry, valid salary/currency and bounded offer details.");
     const client=await pool.connect();
     try{
      await client.query("begin");
      const app=await client.query("select id,stage from careers_private.applications where id=$1 for update",[offerCreate[1]]);
      if(!app.rowCount){await client.query("rollback");return fail(404,"APPLICATION_NOT_FOUND","Application was not found.");}
      if(app.rows[0].stage!=="offer_pending"){await client.query("rollback");return fail(409,"OFFER_STAGE_REQUIRED","Move the application to offer pending before issuing an offer.");}
      const saved=await client.query("insert into careers_private.offers(application_id,salary_amount,currency,employment_type,start_date,expires_at,candidate_message,created_by) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,application_id,salary_amount,currency,employment_type,start_date,expires_at,candidate_message,status,created_at,updated_at",[offerCreate[1],amount,currency,str(b.employmentType)?b.employmentType.trim().slice(0,80):null,b.startDate||null,new Date(expires).toISOString(),str(b.candidateMessage)?b.candidateMessage.trim().slice(0,2000):null,adminId]);
      await client.query("update careers_private.applications set stage='offered',version=version+1,updated_at=now() where id=$1",[offerCreate[1]]);
      await client.query("insert into careers_private.application_stage_history(application_id,previous_stage,next_stage,actor_id,internal_note) values($1,'offer_pending','offered',$2,'Offer issued')",[offerCreate[1],adminId]);
      await queueCareersNotification(client,{applicationId:offerCreate[1],eventKey:"offer:"+saved.rows[0].id+":issued",eventType:"offer_issued",subject:"A Barkalmo employment offer is ready",textBody:"You have received an employment offer. It expires on "+new Date(expires).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})+". Sign in to your Barkalmo candidate workspace to review the terms and respond."});
      await client.query("commit");return reply(201,{data:saved.rows[0]});
     }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
    }
    const offerWithdraw=/^\/api\/admin\/careers\/offers\/([0-9a-f-]{36})\/withdraw$/.exec(req.pathname);
    if(req.method==="POST"&&offerWithdraw){
     const q=await pool.query("update careers_private.offers set status='withdrawn',updated_at=now() where id=$1 and status='sent' returning id,status,updated_at",[offerWithdraw[1]]);
     if(!q.rowCount)return fail(409,"OFFER_NOT_WITHDRAWABLE","Only a pending offer can be withdrawn.");return reply(200,{data:q.rows[0]});
    }
    const stageChange=/^\/api\/admin\/careers\/applications\/([0-9a-f-]{36})\/stage$/.exec(req.pathname);
    if(req.method==="PATCH"&&stageChange){
     const allowed=["submitted","screening","shortlisted","interview","assessment","reference_check","offer_pending","offered","hired","rejected"];
     const transitions={submitted:["screening","rejected"],screening:["shortlisted","rejected"],shortlisted:["interview","assessment","rejected"],interview:["assessment","reference_check","offer_pending","rejected"],assessment:["interview","reference_check","offer_pending","rejected"],reference_check:["offer_pending","rejected"],offer_pending:["offered","rejected"],offered:["hired","rejected"],hired:[],rejected:[],withdrawn:[]};
     const b=adminBody;
     if(!Number.isSafeInteger(b.expectedVersion)||!allowed.includes(b.stage)||!(b.note===undefined||typeof b.note==="string")||(b.note||"").length>2000)return fail(400,"INVALID_STAGE_CHANGE","A valid next stage, expectedVersion and optional note (maximum 2,000 characters) are required.");
     const client=await pool.connect();
     try{
      await client.query("begin");
      const current=await client.query("select id,stage,version from careers_private.applications where id=$1 for update",[stageChange[1]]);
      if(!current.rowCount){await client.query("rollback");return fail(404,"APPLICATION_NOT_FOUND","Application was not found.");}
      const row=current.rows[0];
      if(row.version!==b.expectedVersion){await client.query("rollback");return fail(409,"STALE_APPLICATION","This application changed. Reload before updating its stage.");}
      if(!transitions[row.stage]?.includes(b.stage)){await client.query("rollback");return fail(409,"INVALID_STAGE_TRANSITION","This application cannot move from "+row.stage+" to "+b.stage+".");}
      const updated=await client.query("update careers_private.applications set stage=$2,version=version+1,updated_at=now() where id=$1 and version=$3 returning id,stage,version,updated_at",[stageChange[1],b.stage,b.expectedVersion]);
      await client.query("insert into careers_private.application_stage_history(application_id,previous_stage,next_stage,actor_id,internal_note) values($1,$2,$3,$4,$5)",[stageChange[1],row.stage,b.stage,adminId,str(b.note)?b.note.trim().slice(0,2000):null]);
      await queueCareersNotification(client,{applicationId:stageChange[1],eventKey:"application:"+stageChange[1]+":stage:"+updated.rows[0].version,eventType:"application_stage_changed",subject:"Your Barkalmo application has been updated",textBody:"Your application has moved from "+row.stage.replaceAll("_"," ")+" to "+b.stage.replaceAll("_"," ")+". Sign in to your candidate workspace for the latest status."});
      await client.query("commit");
      return reply(200,{data:updated.rows[0]});
     }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
    }
    return fail(404,"NOT_FOUND","Careers administration endpoint was not found.");
   }catch{return fail(500,"CAREERS_UNAVAILABLE","Careers administration could not complete this request.");}
  }
  if(route?.id!=="careers-candidate-api")return fail(404,"NOT_FOUND","Careers route not found.");
  const accountId=req.identity?.subject;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId||""))return fail(401,"AUTH_REQUIRED","Verified account identity is required.");
  let body={};if(req.body?.length){try{body=JSON.parse(new TextDecoder().decode(req.body));}catch{return fail(400,"INVALID_BODY","A valid JSON object is required.");}if(!obj(body))return fail(400,"INVALID_BODY","A JSON object is required.");}
  const path=req.pathname,method=req.method;
  try{

   const assessmentSubmit=/^\/api\/careers\/assessments\/([0-9a-f-]{36})\/submission$/.exec(path);
   if(method==="POST"&&assessmentSubmit){
    if(!str(body.responseText)||body.responseText.trim().length>12000)return fail(400,"INVALID_ASSESSMENT_SUBMISSION","Provide a text response of up to 12,000 characters.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const assessment=await client.query("select x.id,x.due_at,x.status,a.applicant_id from careers_private.assessments x join careers_private.applications a on a.id=x.application_id where x.id=$1 for update of x",[assessmentSubmit[1]]);
     if(!assessment.rowCount||assessment.rows[0].applicant_id!==accountId){await client.query("rollback");return fail(404,"ASSESSMENT_NOT_FOUND","Assessment was not found for this account.");}
     const row=assessment.rows[0];
     if(row.status!=="assigned"||new Date(row.due_at).getTime()<Date.now()){await client.query("rollback");return fail(409,"ASSESSMENT_CLOSED","This assessment is no longer accepting submissions.");}
     const saved=await client.query("insert into careers_private.assessment_submissions(assessment_id,applicant_id,response_text) values($1,$2,$3) on conflict(assessment_id) do update set response_text=excluded.response_text,updated_at=now() returning id,submitted_at,updated_at",[row.id,accountId,body.responseText.trim()]);
     await client.query("update careers_private.assessments set status='submitted',updated_at=now() where id=$1",[row.id]);
     await client.query("commit");return reply(201,{data:saved.rows[0]});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
   }

   const offerResponse=/^\/api\/careers\/offers\/([0-9a-f-]{36})\/respond$/.exec(path);
   if(method==="POST"&&offerResponse){
    if(!["accepted","declined"].includes(body.response))return fail(400,"INVALID_OFFER_RESPONSE","Choose accepted or declined.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const current=await client.query("select o.id,o.status,o.expires_at,o.application_id,a.applicant_id from careers_private.offers o join careers_private.applications a on a.id=o.application_id where o.id=$1 for update of o",[offerResponse[1]]);
     if(!current.rowCount||current.rows[0].applicant_id!==accountId){await client.query("rollback");return fail(404,"OFFER_NOT_FOUND","Offer was not found for this account.");}
     const row=current.rows[0];
     if(row.status!=="sent"||new Date(row.expires_at).getTime()<=Date.now()){await client.query("rollback");return fail(409,"OFFER_CLOSED","This offer is no longer open for a response.");}
     const saved=await client.query("update careers_private.offers set status=$2,responded_at=now(),updated_at=now() where id=$1 returning id,status,responded_at",[row.id,body.response]);
     await queueCareersNotification(client,{applicationId:row.application_id,eventKey:"offer:"+row.id+":"+body.response,eventType:body.response==="accepted"?"offer_accepted":"offer_declined",subject:body.response==="accepted"?"You accepted your Barkalmo employment offer":"Your Barkalmo employment offer response was recorded",textBody:body.response==="accepted"?"Thank you. Your offer acceptance has been recorded. The HR team will now review and receive your hire handoff.":"Your decision to decline the employment offer has been recorded."});
     let handoff=null;
     if(body.response==="accepted"){
      const created=await client.query("insert into careers_private.hire_handoffs(application_id,offer_id,applicant_id,status) values($1,$2,$3,'awaiting_hr_routing') on conflict(offer_id) do update set updated_at=now() returning id,status",[current.rows[0].application_id,row.id,accountId]);
      handoff=created.rows[0]||null;
      await queueRecruiterNotification(client,{applicationId:current.rows[0].application_id,eventKey:"offer:"+row.id+":accepted",eventType:"offer_accepted",subject:"A Barkalmo employment offer was accepted",textBody:"A candidate has accepted an employment offer. Review the hire handoff in the recruiter workspace and coordinate routing to HR."});
     }
     await client.query("commit");return reply(200,{data:{...saved.rows[0],hireHandoff:handoff}});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
   }
   if(method==="GET"&&path==="/api/careers/me/profile"){
    const q=await pool.query("select profile,version,updated_at from careers_private.candidate_profiles where account_id=$1",[accountId]);
    const row=q.rows[0];return reply(200,{data:row?{profile:row.profile,version:row.version,updatedAt:row.updated_at}:{profile:{},version:0,updatedAt:null}});
   }
   if(method==="GET"&&path==="/api/careers/me/workspace"){
    const [p,a,v]=await Promise.all([
     pool.query("select profile,version,updated_at from careers_private.candidate_profiles where account_id=$1",[accountId]),
     pool.query("select a.id,a.stage,a.version,a.submitted_at,a.updated_at,v.title as vacancy_title,v.department,v.employment_type,case when a.candidate_feedback_published_at is not null then a.candidate_feedback else null end as candidate_feedback,coalesce((select json_agg(json_build_object('id',i.id,'startsAt',i.starts_at,'durationMinutes',i.duration_minutes,'type',i.interview_type,'locationOrLink',i.location_or_link,'candidateMessage',i.candidate_message,'status',i.status,'updatedAt',i.updated_at) order by i.starts_at) from careers_private.interviews i where i.application_id=a.id and i.status in ('scheduled','cancelled','completed') and i.starts_at>now()-interval '1 day'),'[]'::json) as interviews,coalesce((select json_agg(json_build_object('id',x.id,'title',x.title,'instructions',x.instructions,'dueAt',x.due_at,'status',x.status,'outcome',x.outcome,'candidateFeedback',case when x.feedback_published_at is not null then x.candidate_feedback else null end,'submission',case when s.id is not null then json_build_object('responseText',s.response_text,'submittedAt',s.submitted_at) else null end) order by x.created_at) from careers_private.assessments x left join careers_private.assessment_submissions s on s.assessment_id=x.id where x.application_id=a.id),'[]'::json) as assessments,coalesce((select json_agg(json_build_object('id',o.id,'salaryAmount',o.salary_amount,'currency',o.currency,'employmentType',o.employment_type,'startDate',o.start_date,'expiresAt',o.expires_at,'candidateMessage',o.candidate_message,'status',o.status,'respondedAt',o.responded_at) order by o.created_at desc) from careers_private.offers o where o.application_id=a.id),'[]'::json) as offers from careers_private.applications a join careers_private.vacancies v on v.id=a.vacancy_id where a.applicant_id=$1 order by a.submitted_at desc limit 100",[accountId]),
     pool.query("select id,title,department,employment_type,location,description,requirements,closing_at from careers_private.vacancies where status='published' and (closing_at is null or closing_at>now()) order by created_at desc limit 100")
    ]);
    const profile=p.rows[0]?.profile||{},r=readiness(profile);
    return reply(200,{data:{profile,profileVersion:p.rows[0]?.version||0,readiness:{...r,percentage:r.readyForApplications?100:Math.round((6-r.missingRequired.length)/6*100)},applications:a.rows.map(x=>({id:x.id,stage:x.stage,version:x.version,submittedAt:x.submitted_at,updatedAt:x.updated_at,title:x.vacancy_title,vacancyTitle:x.vacancy_title,department:x.department,candidateFeedback:x.candidate_feedback||null,interviews:x.interviews||[],assessments:x.assessments||[],offers:x.offers||[]})),openVacancies:v.rows,candidateName:profile.personal?.fullName||profile.personal?.name||null}});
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
     await queueCareersNotification(client,{applicationId:inserted.rows[0].id,eventKey:"application:"+inserted.rows[0].id+":submitted",eventType:"application_submitted",subject:"Your Barkalmo application was received",textBody:"Your application has been received and added to the recruitment pipeline. Sign in to your candidate workspace to follow its progress."});
     await queueRecruiterNotification(client,{applicationId:inserted.rows[0].id,eventKey:"application:"+inserted.rows[0].id+":submitted",eventType:"application_submitted",subject:"New Barkalmo Careers application",textBody:"A new application has been submitted. Open the recruiter workspace to review the candidate profile and job-related evidence."});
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
   
   if(method==="GET"&&path==="/api/careers/me/matches"){
    const [p,v]=await Promise.all([
     pool.query("select profile from careers_private.candidate_profiles where account_id=$1",[accountId]),
     pool.query("select id,title,department,employment_type,location,description,requirements,closing_at from careers_private.vacancies where status='published' and (closing_at is null or closing_at>now()) order by created_at desc limit 100")
    ]);
    const profile=p.rows[0]?.profile||{};
    return reply(200,{data:v.rows.map(vacancy=>({vacancyId:vacancy.id,title:vacancy.title,department:vacancy.department,employmentType:vacancy.employment_type,location:vacancy.location,closingAt:vacancy.closing_at,...assessCandidate(profile,vacancy.requirements)}))});
   }
   if(method==="GET"&&path==="/api/careers/me/cv"){
    if(!cvService)return fail(503,"CAREERS_CV_STORAGE_UNAVAILABLE","Private CV storage and scanning are not configured.");
    return reply(200,{data:await cvService.list({ownerId:accountId})});
   }
   if(method==="POST"&&path==="/api/careers/me/cv/upload-url"){
    if(!cvService)return fail(503,"CAREERS_CV_STORAGE_UNAVAILABLE","Private CV storage and scanning are not configured.");
    const data=await cvService.createUpload({ownerId:accountId,fileName:body.fileName,contentType:body.contentType,sizeBytes:body.sizeBytes});
    return reply(201,{data});
   }
   if(method==="POST"&&path==="/api/careers/me/cv/finalize"){
    if(!cvService)return fail(503,"CAREERS_CV_STORAGE_UNAVAILABLE","Private CV storage and scanning are not configured.");
    return reply(200,{data:await cvService.finalize({ownerId:accountId,fileId:body.fileId})});
   }
   if(method==="POST"&&path==="/api/careers/me/cv/import"){
    if(!cvService)return fail(503,"CAREERS_CV_STORAGE_UNAVAILABLE","Private CV storage and scanning are not configured.");
    return reply(202,{data:await cvService.extract({ownerId:accountId,fileId:body.fileId,consent:body.consent})});
   }
   if(method==="POST"&&path==="/api/careers/me/cv/confirm"){
    if(!cvService)return fail(503,"CAREERS_CV_STORAGE_UNAVAILABLE","Private CV storage and scanning are not configured.");
    return reply(200,{data:await cvService.confirm({ownerId:accountId,extractionId:body.extractionId,sections:body.sections,expectedVersion:body.expectedVersion})});
   }
   return fail(404,"NOT_FOUND","Careers endpoint was not found.");
  }catch(error){if(Number.isInteger(error?.status)&&error.status>=400&&error.status<600&&str(error.code))return fail(error.status,error.code,error.message||"Careers request could not be completed.");return fail(500,"CAREERS_UNAVAILABLE","Careers could not complete this request. Try again later.");}
 };
}
