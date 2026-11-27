import {randomUUID} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const fail=(status,code,message)=>send(status,{error:{code,message}});
const isText=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const parse=req=>{if(!(req.body instanceof Uint8Array)||req.body.length>32768)return null;try{const x=JSON.parse(new TextDecoder().decode(req.body));return x&&typeof x==="object"&&!Array.isArray(x)?x:null}catch{return null}};
const iso=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT/.test(v)&&Number.isFinite(Date.parse(v));
export function createAcademyScheduleDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Academy scheduling requires database and trusted access.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  try{
   if(route.id==="academy-certificate-verify"&&req.method==="GET"){
    const m=/^\/api\/public\/academy\/certificates\/verify\/([A-Z0-9-]{8,80})$/.exec(req.pathname||"");if(!m)return fail(404,"CERTIFICATE_NOT_FOUND","Certificate not found.");
    const q=await pool.query(`select x.certificate_number as "certificateNumber",x.issued_at as "issuedAt",x.revoked_at as "revokedAt",c.title as "courseTitle",c.category,c.level,a.display_name as "learnerName" from academy_private.certificates x join academy_private.enrollments e on e.id=x.enrollment_id join academy_private.courses c on c.id=e.course_id left join identity_private.accounts a on a.id=e.learner_account_id::text where x.certificate_number=$1`,[m[1]]);
    if(!q.rowCount)return fail(404,"CERTIFICATE_NOT_FOUND","No certificate matches that number.");
    const x=q.rows[0];return send(200,{data:{...x,valid:!x.revokedAt}});
   }
   if(!isText(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to access Academy schedules and attendance.");
   const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
   const admin=caps.includes("admin:academy:courses:manage"),tutor=caps.includes("academy:tutor:workspace"),canManage=admin||tutor;
   if(route.id==="academy-admin-completion-candidates"&&req.method==="GET"){
    if(!admin||!caps.includes("admin:academy:learners:read"))return fail(403,"FORBIDDEN","Academy course-management and learner-read permissions are required.");
    const q=await pool.query(`select e.id as "enrollmentId",e.status,e.completed_at as "completedAt",e.enrolled_at as "enrolledAt",c.course_key as "courseKey",c.title,a.display_name as "learnerName",x.id as "certificateId",x.certificate_number as "certificateNumber",x.issued_at as "certificateIssuedAt",x.revoked_at as "certificateRevokedAt",ce.reason as "certificateRevocationReason",ce.created_at as "certificateRevocationRecordedAt",revoker.display_name as "certificateRevokedBy" from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id left join identity_private.accounts a on a.id=e.learner_account_id::text left join academy_private.certificates x on x.enrollment_id=e.id left join lateral (select reason,created_at,actor_account_id from academy_private.certificate_events where certificate_id=x.id and event_type='revoked' order by created_at desc limit 1) ce on true left join identity_private.accounts revoker on revoker.id=ce.actor_account_id::text where e.status in ('active','completed') order by e.completed_at desc nulls last,e.enrolled_at desc limit 300`);
    return send(200,{data:q.rows});
   }
   if(route.id==="academy-tutor-sessions"&&(req.method==="GET"||req.method==="POST")){
    if(!canManage)return fail(403,"FORBIDDEN","An Academy tutor or administrator account is required.");
    const m=/^\/api\/tutor\/academy\/course-sessions\/course\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    const c=await pool.query("select id,tutor_account_id from academy_private.courses where course_key=$1",[m[1]]);
    if(!c.rowCount)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    if(!admin&&c.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only schedule your assigned courses.");
    if(req.method==="GET"){const q=await pool.query(`select id,title,description,starts_at as "startsAt",ends_at as "endsAt",timezone,delivery_mode as "deliveryMode",meeting_url as "meetingUrl",location,facilitator_name as "facilitatorName",status from academy_private.course_sessions where course_id=$1 order by starts_at desc limit 200`,[c.rows[0].id]);return send(200,{data:q.rows})}
    const b=parse(req);if(!b||!isText(b.title)||b.title.trim().length>180||!(b.description===undefined||typeof b.description==="string"&&b.description.length<=4000)||!iso(b.startsAt)||!iso(b.endsAt)||Date.parse(b.endsAt)<=Date.parse(b.startsAt)||!["online","hybrid","in_person"].includes(b.deliveryMode)||!(b.timezone===undefined||isText(b.timezone)&&b.timezone.length<=80)||!(b.meetingUrl===undefined||b.meetingUrl===null||typeof b.meetingUrl==="string"&&b.meetingUrl.length<=1000&&/^https:\/\//i.test(b.meetingUrl))||!(b.location===undefined||b.location===null||typeof b.location==="string"&&b.location.length<=500)||!(b.facilitatorName===undefined||b.facilitatorName===null||typeof b.facilitatorName==="string"&&b.facilitatorName.length<=180))return fail(400,"INVALID_SESSION","Provide a title, valid start/end times, delivery mode and valid optional meeting details.");
    const q=await pool.query(`insert into academy_private.course_sessions(course_id,title,description,starts_at,ends_at,timezone,delivery_mode,meeting_url,location,facilitator_name,created_by_account_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id,title,description,starts_at as "startsAt",ends_at as "endsAt",timezone,delivery_mode as "deliveryMode",meeting_url as "meetingUrl",location,facilitator_name as "facilitatorName",status`,[c.rows[0].id,b.title.trim(),b.description?.trim()||"",b.startsAt,b.endsAt,b.timezone||"Africa/Nairobi",b.deliveryMode,b.meetingUrl||null,b.location||null,b.facilitatorName||null,actor]);
    return send(201,{data:q.rows[0],message:"Course session scheduled."});
   }
   if(route.id==="academy-tutor-session-update"&&req.method==="PATCH"){
    if(!canManage)return fail(403,"FORBIDDEN","An Academy tutor or administrator account is required.");
    const m=/^\/api\/tutor\/academy\/course-sessions\/item\/([0-9a-f-]{36})$/.exec(req.pathname||""),b=parse(req);if(!m||!UUID.test(m[1])||!b||!["scheduled","cancelled","completed"].includes(b.status))return fail(400,"INVALID_SESSION_UPDATE","Provide a valid session status.");
    const q=await pool.query(`update academy_private.course_sessions s set status=$2,updated_at=now() from academy_private.courses c where s.course_id=c.id and s.id=$1 and ($3::boolean or c.tutor_account_id=$4) returning s.id,s.status`,[m[1],b.status,admin,actor]);
    return q.rowCount?send(200,{data:q.rows[0]}):fail(404,"SESSION_NOT_FOUND","Session not found or not assigned to your account.");
   }
   if(route.id==="academy-learner-sessions"&&req.method==="GET"){
    const m=/^\/api\/academy\/course-sessions\/course\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    const e=await pool.query("select e.id,c.id as course_id from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2 and e.status in ('active','completed') and c.published=true",[actor,m[1]]);
    if(!e.rowCount)return fail(403,"LEARNING_ACCESS_PENDING","An active enrolment is required to view course sessions.");
    const q=await pool.query(`select id,title,description,starts_at as "startsAt",ends_at as "endsAt",timezone,delivery_mode as "deliveryMode",meeting_url as "meetingUrl",location,facilitator_name as "facilitatorName",status from academy_private.course_sessions where course_id=$1 and status<>'cancelled' order by starts_at asc limit 200`,[e.rows[0].course_id]);return send(200,{data:q.rows});
   }
   if(route.id==="academy-tutor-attendance"&&(req.method==="GET"||req.method==="POST")){
    if(!canManage)return fail(403,"FORBIDDEN","An Academy tutor or administrator account is required.");
    const m=/^\/api\/tutor\/academy\/course-sessions\/attendance\/([0-9a-f-]{36})$/.exec(req.pathname||"");if(!m||!UUID.test(m[1]))return fail(404,"SESSION_NOT_FOUND","Session not found.");
    const s=await pool.query("select s.id,s.status,c.id as course_id,c.tutor_account_id from academy_private.course_sessions s join academy_private.courses c on c.id=s.course_id where s.id=$1",[m[1]]);
    if(!s.rowCount)return fail(404,"SESSION_NOT_FOUND","Session not found.");
    if(!admin&&s.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only manage attendance for your assigned courses.");
    if(req.method==="POST"&&s.rows[0].status==="cancelled")return fail(409,"SESSION_CANCELLED","Attendance cannot be recorded for a cancelled session.");
    if(req.method==="GET"){
     const q=await pool.query(`select e.id as "enrollmentId",e.learner_account_id as "learnerAccountId",coalesce(a.status,'unmarked') as status,coalesce(a.notes,'') as notes,a.marked_at as "markedAt" from academy_private.enrollments e left join academy_private.session_attendance a on a.enrollment_id=e.id and a.session_id=$2 where e.course_id=$1 and e.status in ('active','completed') order by e.enrolled_at`,[s.rows[0].course_id,s.rows[0].id]);return send(200,{data:q.rows});
    }
    const b=parse(req);if(!b||!Array.isArray(b.records)||b.records.length>500||b.records.some(x=>!x||!UUID.test(x.enrollmentId)||!["present","absent","late","excused"].includes(x.status)||!(x.notes===undefined||typeof x.notes==="string"&&x.notes.length<=1000)))return fail(400,"INVALID_ATTENDANCE","Submit attendance records with valid enrolment IDs and attendance statuses.");
    const client=await pool.connect();try{await client.query("begin");for(const r of b.records){const e=await client.query("select id,learner_account_id from academy_private.enrollments where id=$1 and course_id=$2 and status in ('active','completed')",[r.enrollmentId,s.rows[0].course_id]);if(!e.rowCount)throw Object.assign(new Error("An enrolment does not belong to this course."),{code:"INVALID_ENROLMENT"});await client.query(`insert into academy_private.session_attendance(session_id,enrollment_id,learner_account_id,status,notes,marked_by_account_id) values($1,$2,$3,$4,$5,$6) on conflict(session_id,enrollment_id) do update set status=excluded.status,notes=excluded.notes,marked_by_account_id=excluded.marked_by_account_id,marked_at=now()`,[s.rows[0].id,e.rows[0].id,e.rows[0].learner_account_id,r.status,r.notes||"",actor]);}await client.query("commit");return send(200,{message:"Attendance saved.",count:b.records.length});}catch(e){await client.query("rollback");if(e.code==="INVALID_ENROLMENT")return fail(400,e.code,e.message);throw e}finally{client.release()}
   }
   if(route.id==="academy-learner-attendance"&&req.method==="GET"){
    const q=await pool.query(`select a.status,a.notes,a.marked_at as "markedAt",s.title as "sessionTitle",s.starts_at as "startsAt",s.timezone,c.title as "courseTitle" from academy_private.session_attendance a join academy_private.course_sessions s on s.id=a.session_id join academy_private.enrollments e on e.id=a.enrollment_id join academy_private.courses c on c.id=e.course_id where a.learner_account_id=$1 and e.learner_account_id=$1 order by s.starts_at desc limit 300`,[actor]);return send(200,{data:q.rows});
   }
   if(route.id==="academy-learner-completion"&&req.method==="POST"){
    const m=/^\/api\/academy\/completion\/course\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    const client=await pool.connect();try{
     await client.query("begin");
     const e=await client.query(`select e.id,e.status,c.id as course_id from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2 and e.status in ('active','completed') and c.published=true for update of e`,[actor,m[1]]);
     if(!e.rowCount){await client.query("rollback");return fail(403,"LEARNING_ACCESS_PENDING","An active enrolment is required.");}
     const enrollment=e.rows[0];
     const lessons=await client.query(`select count(*)::int as total,count(*) filter(where p.status='completed')::int as completed from academy_private.lessons l join academy_private.course_modules m on m.id=l.module_id left join academy_private.lesson_progress p on p.lesson_id=l.id and p.enrollment_id=$1 where m.course_id=$2 and m.published=true and l.published=true`,[enrollment.id,enrollment.course_id]);
     const assessments=await client.query(`select count(*)::int as total,count(*) filter(where exists(select 1 from academy_private.assessment_attempts a where a.assessment_id=x.id and a.enrollment_id=$1 and a.passed=true))::int as passed from academy_private.assessments x where x.course_id=$2 and x.published=true`,[enrollment.id,enrollment.course_id]);
     const lt=lessons.rows[0],at=assessments.rows[0],ready=lt.total>0&&lt.total===lt.completed&&at.total===at.passed;
     if(!ready){await client.query("rollback");return send(200,{data:{eligible:false,lessons:{completed:lt.completed,total:lt.total},assessments:{passed:at.passed,total:at.total}},message:"Complete all published lessons and pass every published assessment to qualify for a certificate."});}
     const existing=await client.query(`select certificate_number as "certificateNumber",issued_at as "issuedAt",revoked_at as "revokedAt" from academy_private.certificates where enrollment_id=$1 for update`,[enrollment.id]);
     if(existing.rowCount){
      if(existing.rows[0].revokedAt){await client.query("rollback");return fail(409,"CERTIFICATE_REVOKED","This certificate has been revoked. Contact Academy administration; learner completion cannot restore it.");}
      await client.query("commit");return send(200,{data:{eligible:true,...existing.rows[0],verificationPath:"/academy-certificate.html?number="+encodeURIComponent(existing.rows[0].certificateNumber)},message:"Your course completion is already certified."});
     }
     await client.query("update academy_private.enrollments set status='completed',completed_at=coalesce(completed_at,now()) where id=$1",[enrollment.id]);
     const number="BKA-"+new Date().getUTCFullYear()+"-"+randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
     const cert=await client.query(`insert into academy_private.certificates(enrollment_id,certificate_number) values($1,$2) on conflict(enrollment_id) do nothing returning certificate_number as "certificateNumber",issued_at as "issuedAt",revoked_at as "revokedAt"`,[enrollment.id,number]);
     if(!cert.rowCount){const prior=await client.query(`select certificate_number as "certificateNumber",issued_at as "issuedAt",revoked_at as "revokedAt" from academy_private.certificates where enrollment_id=$1 for update`,[enrollment.id]);if(!prior.rowCount||prior.rows[0].revokedAt){await client.query("rollback");return fail(409,"CERTIFICATE_STATE_CHANGED","The certificate state changed; contact Academy administration.");}await client.query("commit");return send(200,{data:{eligible:true,...prior.rows[0],verificationPath:"/academy-certificate.html?number="+encodeURIComponent(prior.rows[0].certificateNumber)},message:"Your course completion is already certified."});}
     await client.query("insert into academy_private.enrollment_events(enrollment_id,actor_account_id,event_type,from_status,to_status,note,metadata) values($1,$2,'course_completed',$3,'completed',$4,$5::jsonb)",[enrollment.id,actor,enrollment.status,"Learner met published lesson and assessment completion requirements.",JSON.stringify({certificateNumber:cert.rows[0].certificateNumber})]);
     await client.query("commit");return send(200,{data:{eligible:true,...cert.rows[0],verificationPath:"/academy-certificate.html?number="+encodeURIComponent(cert.rows[0].certificateNumber)},message:"Congratulations. Your Academy certificate has been issued."});
    }catch(e){await client.query("rollback");throw e}finally{client.release()}
   }
   if(route.id==="academy-admin-certificate-revoke"&&req.method==="POST"){
    if(!admin||!caps.includes("admin:academy:learners:read"))return fail(403,"FORBIDDEN","Academy course-management and learner-read permissions are required to revoke certificates.");
    const m=/^\/api\/admin\/academy\/certificates\/([0-9a-f-]{36})\/revoke$/.exec(req.pathname||""),b=parse(req);
    if(!m||!UUID.test(m[1])||!b||!isText(b.reason)||b.reason.trim().length<8||b.reason.length>1000)return fail(400,"INVALID_REVOCATION","Provide a certificate ID and an audit reason of at least eight characters.");
    const client=await pool.connect();try{
     await client.query("begin");
     const cert=await client.query("select id,enrollment_id,certificate_number,revoked_at from academy_private.certificates where id=$1 for update",[m[1]]);
     if(!cert.rowCount){await client.query("rollback");return fail(404,"CERTIFICATE_NOT_FOUND","Certificate not found.");}
     if(cert.rows[0].revoked_at){await client.query("rollback");return fail(409,"CERTIFICATE_ALREADY_REVOKED","This certificate has already been revoked.");}
     await client.query("update academy_private.certificates set revoked_at=now() where id=$1",[m[1]]);
     await client.query("insert into academy_private.certificate_events(certificate_id,enrollment_id,actor_account_id,event_type,reason) values($1,$2,$3,'revoked',$4)",[m[1],cert.rows[0].enrollment_id,actor,b.reason.trim()]);
     await client.query("commit");
     return send(200,{data:{certificateNumber:cert.rows[0].certificate_number,revoked:true},message:"Certificate revoked and the action recorded in the Academy audit trail."});
    }catch(e){await client.query("rollback");throw e}finally{client.release()}
   }
   if(route.id==="academy-admin-completion-override"&&req.method==="POST"){
    if(!admin)return fail(403,"FORBIDDEN","Academy administrator permission is required.");
    const m=/^\/api\/admin\/academy\/enrollments\/([0-9a-f-]{36})\/completion-override$/.exec(req.pathname||""),b=parse(req);if(!m||!UUID.test(m[1])||!b||!isText(b.note)||b.note.trim().length<8||b.note.length>1000)return fail(400,"INVALID_OVERRIDE","Provide an enrolment and an audit note of at least eight characters.");
    const client=await pool.connect();try{
     await client.query("begin");
     const e=await client.query("select id,status from academy_private.enrollments where id=$1 for update",[m[1]]);
     if(!e.rowCount){await client.query("rollback");return fail(404,"ENROLMENT_NOT_FOUND","Enrolment not found.");}
     if(!["active","completed"].includes(e.rows[0].status)){await client.query("rollback");return fail(409,"ENROLMENT_NOT_ELIGIBLE","Only active enrolments can receive a completion override.");}
     const existing=await client.query(`select certificate_number as "certificateNumber",issued_at as "issuedAt",revoked_at as "revokedAt" from academy_private.certificates where enrollment_id=$1 for update`,[m[1]]);
     if(existing.rowCount){
      if(existing.rows[0].revokedAt){await client.query("rollback");return fail(409,"CERTIFICATE_REVOKED","A revoked certificate cannot be restored through a completion override.");}
      await client.query("commit");return send(200,{data:existing.rows[0],message:"A valid certificate already exists; no replacement was issued."});
     }
     await client.query("update academy_private.enrollments set status='completed',completed_at=coalesce(completed_at,now()) where id=$1",[m[1]]);
     const number="BKA-"+new Date().getUTCFullYear()+"-"+randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
     const cert=await client.query(`insert into academy_private.certificates(enrollment_id,certificate_number) values($1,$2) on conflict(enrollment_id) do nothing returning certificate_number as "certificateNumber",issued_at as "issuedAt"`,[m[1],number]);
     if(!cert.rowCount){await client.query("rollback");return fail(409,"CERTIFICATE_STATE_CHANGED","A certificate was issued concurrently; reload the enrolment.");}
     await client.query("insert into academy_private.enrollment_events(enrollment_id,actor_account_id,event_type,from_status,to_status,note,metadata) values($1,$2,'completion_override',$3,'completed',$4,$5::jsonb)",[m[1],actor,e.rows[0].status,b.note.trim(),JSON.stringify({certificateNumber:cert.rows[0].certificateNumber})]);
     await client.query("commit");return send(200,{data:cert.rows[0],message:"Completion override recorded and certificate issued."});
    }catch(e){await client.query("rollback");throw e}finally{client.release()}
   }
   return fail(404,"ACADEMY_ROUTE_NOT_FOUND","Academy schedule route not found.");
  }catch(e){console.error("Academy schedule operation failed",{route:route?.id,code:e.code});return fail(500,"ACADEMY_OPERATION_FAILED","The Academy operation could not be completed.");}
 };
}
