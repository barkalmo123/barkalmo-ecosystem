import {randomUUID} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const fail=(status,code,message)=>send(status,{error:{code,message}});
const isText=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parse(req){if(!(req.body instanceof Uint8Array)||req.body.length>65536)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return v&&typeof v==="object"&&!Array.isArray(v)?v:null}catch{return null}}
function validQuestions(q){return Array.isArray(q)&&q.length>0&&q.length<=100&&q.every(x=>x&&typeof x==="object"&&isText(x.id)&&x.id.length<=80&&isText(x.prompt)&&x.prompt.length<=1200&&Array.isArray(x.options)&&x.options.length>=2&&x.options.length<=8&&x.options.every(o=>o&&isText(o.id)&&isText(o.text))&&new Set(x.options.map(o=>o.id)).size===x.options.length&&x.options.some(o=>o.id===x.correctOptionId)&&Number.isFinite(Number(x.points??1))&&Number(x.points??1)>0&&Number(x.points??1)<=100)}
function learnerQuestions(q){return q.map(({id,prompt,options,points})=>({id,prompt,options,points}))}
export function createAcademyAssessmentDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof resolveAccess!=="function")throw new TypeError("Academy assessment service requires database and trusted access.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;if(!isText(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to use Academy assessments.");
  try{
   const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
   const admin=caps.includes("admin:academy:courses:manage"),tutor=caps.includes("academy:tutor:workspace");
   if(route.id==="academy-tutor-question-bank"&&["GET","POST","PATCH","DELETE"].includes(req.method)){
    if(!admin&&!tutor)return fail(403,"FORBIDDEN","An assigned Academy tutor account is required.");
    const m=/^\/api\/tutor\/academy\/question-bank\/course\/([a-z0-9][a-z0-9-]{2,79})(?:\/([0-9a-f-]{36}))?$/.exec(req.pathname||"");
    if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    const course=await pool.query("select id,tutor_account_id from academy_private.courses where course_key=$1",[m[1]]);
    if(!course.rowCount)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    if(!admin&&course.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only manage the question bank for your assigned courses.");
    if(req.method==="GET"){
     const q=await pool.query('select id,prompt,options,correct_option_id as "correctOptionId",points,tags,created_at as "createdAt" from academy_private.assessment_question_bank where course_id=$1 order by created_at desc limit 300',[course.rows[0].id]);
     return send(200,{data:q.rows});
    }
    if(req.method==="POST"){
     const b=parse(req),question=b?.question,tags=Array.isArray(b?.tags)?b.tags:[];
     if(!question||!validQuestions([question])||tags.length>10||!tags.every(t=>isText(t)&&t.trim().length<=40))return fail(400,"INVALID_QUESTION","Provide one valid question and up to 10 short tags.");
     const q=await pool.query('insert into academy_private.assessment_question_bank(course_id,created_by_account_id,prompt,options,correct_option_id,points,tags) values($1,$2,$3,$4::jsonb,$5,$6,$7) returning id,prompt,options,correct_option_id as "correctOptionId",points,tags,created_at as "createdAt"',[course.rows[0].id,actor,question.prompt.trim(),JSON.stringify(question.options),question.correctOptionId,Number(question.points??1),tags.map(t=>t.trim().toLowerCase())]);
     return send(201,{data:q.rows[0],message:"Question saved to this course's private question bank."});
    }
    if(!m[2]||!UUID.test(m[2]))return fail(400,"QUESTION_ID_REQUIRED","Provide a valid question-bank item ID.");
    if(req.method==="PATCH"){
     const b=parse(req),question=b?.question,tags=Array.isArray(b?.tags)?b.tags:[];
     if(!question||!validQuestions([question])||tags.length>10||!tags.every(t=>isText(t)&&t.trim().length<=40))return fail(400,"INVALID_QUESTION","Provide one valid question and up to 10 short tags.");
     const q=await pool.query('update academy_private.assessment_question_bank set prompt=$3,options=$4::jsonb,correct_option_id=$5,points=$6,tags=$7,updated_at=now() where id=$1 and course_id=$2 and ($8::boolean or created_by_account_id=$9) returning id,prompt,options,correct_option_id as "correctOptionId",points,tags,created_at as "createdAt"',[m[2],course.rows[0].id,question.prompt.trim(),JSON.stringify(question.options),question.correctOptionId,Number(question.points??1),tags.map(t=>t.trim().toLowerCase()),admin,actor]);
     return q.rowCount?send(200,{data:q.rows[0],message:"Question-bank item updated."}):fail(404,"QUESTION_NOT_FOUND","Question not found or you do not have permission to edit it.");
    }
    const q=await pool.query("delete from academy_private.assessment_question_bank where id=$1 and course_id=$2 and ($3::boolean or created_by_account_id=$4) returning id",[m[2],course.rows[0].id,admin,actor]);
    return q.rowCount?send(200,{data:{id:q.rows[0].id},message:"Question removed from the course question bank."}):fail(404,"QUESTION_NOT_FOUND","Question not found or you do not have permission to remove it.");
   }
   if(route.id==="academy-tutor-assessments"&&(req.method==="GET"||req.method==="POST")){
    if(!admin&&!tutor)return fail(403,"FORBIDDEN","An assigned Academy tutor account is required.");
    const m=/^\/api\/tutor\/academy\/assessments\/course\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    const course=await pool.query("select id,tutor_account_id from academy_private.courses where course_key=$1",[m[1]]);
    if(!course.rowCount)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    if(!admin&&course.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only manage assessments for your assigned courses.");
    if(req.method==="GET"){const q=await pool.query("select a.id,a.assessment_key as \"assessmentKey\",a.title,a.instructions,a.questions,a.lesson_id as \"lessonId\",l.title as \"lessonTitle\",a.duration_minutes as \"durationMinutes\",a.ai_use_policy as \"aiUsePolicy\",a.integrity_mode as \"integrityMode\",a.pass_mark as \"passMark\",a.attempts_allowed as \"attemptsAllowed\",a.published,exists(select 1 from academy_private.assessment_attempts x where x.assessment_id=a.id) as \"hasAttempts\",a.created_at as \"createdAt\" from academy_private.assessments a left join academy_private.lessons l on l.id=a.lesson_id where a.course_id=$1 order by a.created_at desc",[course.rows[0].id]);return send(200,{data:q.rows})}
    const b=parse(req);if(!b||!isText(b.title)||b.title.trim().length>180||!(b.instructions===undefined||typeof b.instructions==="string"&&b.instructions.length<=4000)||!validQuestions(b.questions)||!(b.passMark===undefined||Number.isFinite(Number(b.passMark))&&Number(b.passMark)>=0&&Number(b.passMark)<=100)||!(b.attemptsAllowed===undefined||Number.isInteger(b.attemptsAllowed)&&b.attemptsAllowed>=1&&b.attemptsAllowed<=20)||!(b.durationMinutes===undefined||b.durationMinutes===null||Number.isInteger(b.durationMinutes)&&b.durationMinutes>=1&&b.durationMinutes<=360)||!(b.lessonId===undefined||b.lessonId===null||UUID.test(b.lessonId))||!(b.aiUsePolicy===undefined||["allowed_with_disclosure","prohibited","permitted_for_brainstorming","not_applicable"].includes(b.aiUsePolicy))||!(b.integrityMode===undefined||["standard","open_book","supervised","originality_review"].includes(b.integrityMode)))return fail(400,"INVALID_ASSESSMENT","Provide a title, instructions, 1–100 valid multiple-choice questions, pass mark and attempt limit.");
    if(b.lessonId){const lesson=await pool.query("select l.id from academy_private.lessons l join academy_private.course_modules cm on cm.id=l.module_id where l.id=$1 and cm.course_id=$2",[b.lessonId,course.rows[0].id]);if(!lesson.rowCount)return fail(400,"LESSON_NOT_IN_COURSE","Choose a lesson from this course.");}
    const key=m[1]+"-"+randomUUID();
    const q=await pool.query("insert into academy_private.assessments(course_id,assessment_key,title,instructions,questions,pass_mark,attempts_allowed,created_by_account_id,lesson_id,duration_minutes,ai_use_policy,integrity_mode) values($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12) returning id,assessment_key as \"assessmentKey\",title,pass_mark as \"passMark\",attempts_allowed as \"attemptsAllowed\",published,lesson_id as \"lessonId\",duration_minutes as \"durationMinutes\",ai_use_policy as \"aiUsePolicy\",integrity_mode as \"integrityMode\"",[course.rows[0].id,key,b.title.trim(),b.instructions?.trim()||"",JSON.stringify(b.questions),Number(b.passMark??50),b.attemptsAllowed??2,actor,b.lessonId||null,b.durationMinutes??null,b.aiUsePolicy||"allowed_with_disclosure",b.integrityMode||"standard"]);
    return send(201,{data:q.rows[0],message:"Assessment saved as a draft. Publish it when reviewed."});
   }
   if(route.id==="academy-tutor-assessment-publish"&&req.method==="PATCH"){
    if(!admin&&!tutor)return fail(403,"FORBIDDEN","An assigned Academy tutor or Academy administrator account is required.");
    if((req.pathname||"").endsWith("/edit")){
     const m=/^\/api\/tutor\/academy\/assessments\/([0-9a-f-]{36})\/edit$/.exec(req.pathname||""),b=parse(req);
     if(!m||!UUID.test(m[1])||!b||!isText(b.title)||b.title.trim().length>180||!(b.instructions===undefined||typeof b.instructions==="string"&&b.instructions.length<=4000)||!validQuestions(b.questions)||!(b.passMark===undefined||Number.isFinite(Number(b.passMark))&&Number(b.passMark)>=0&&Number(b.passMark)<=100)||!(b.attemptsAllowed===undefined||Number.isInteger(b.attemptsAllowed)&&b.attemptsAllowed>=1&&b.attemptsAllowed<=20)||!(b.durationMinutes===undefined||b.durationMinutes===null||Number.isInteger(b.durationMinutes)&&b.durationMinutes>=1&&b.durationMinutes<=360)||!(b.lessonId===undefined||b.lessonId===null||UUID.test(b.lessonId))||!(b.aiUsePolicy===undefined||["allowed_with_disclosure","prohibited","permitted_for_brainstorming","not_applicable"].includes(b.aiUsePolicy))||!(b.integrityMode===undefined||["standard","open_book","supervised","originality_review"].includes(b.integrityMode)))return fail(400,"INVALID_ASSESSMENT_UPDATE","Provide complete valid assessment details and questions.");
     const current=await pool.query("select a.id,a.course_id,a.published,c.tutor_account_id from academy_private.assessments a join academy_private.courses c on c.id=a.course_id where a.id=$1",[m[1]]);
     if(!current.rowCount)return fail(404,"ASSESSMENT_NOT_FOUND","Assessment not found.");
     if(!admin&&current.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only edit assessments for your assigned courses.");
     if(current.rows[0].published)return fail(409,"UNPUBLISH_FIRST","Unpublish this assessment before editing it.");
     const attempts=await pool.query("select 1 from academy_private.assessment_attempts where assessment_id=$1 limit 1",[m[1]]);
     if(attempts.rowCount)return fail(409,"ASSESSMENT_HAS_ATTEMPTS","This assessment already has learner attempts. Create a new assessment to preserve historical questions and results.");
     if(b.lessonId){const lesson=await pool.query("select l.id from academy_private.lessons l join academy_private.course_modules cm on cm.id=l.module_id where l.id=$1 and cm.course_id=$2",[b.lessonId,current.rows[0].course_id]);if(!lesson.rowCount)return fail(400,"LESSON_NOT_IN_COURSE","Choose a lesson from this course.");}
     const updated=await pool.query("update academy_private.assessments set title=$2,instructions=$3,questions=$4::jsonb,pass_mark=$5,attempts_allowed=$6,lesson_id=$7,duration_minutes=$8,ai_use_policy=$9,integrity_mode=$10,updated_at=now() where id=$1 and published=false returning id,title,pass_mark as \"passMark\",attempts_allowed as \"attemptsAllowed\",published,lesson_id as \"lessonId\",duration_minutes as \"durationMinutes\",ai_use_policy as \"aiUsePolicy\",integrity_mode as \"integrityMode\"",[m[1],b.title.trim(),b.instructions?.trim()||"",JSON.stringify(b.questions),Number(b.passMark??50),b.attemptsAllowed??2,b.lessonId||null,b.durationMinutes??null,b.aiUsePolicy||"allowed_with_disclosure",b.integrityMode||"standard"]);
     return updated.rowCount?send(200,{data:updated.rows[0],message:"Assessment draft updated. Existing attempts and results were not changed."}):fail(409,"ASSESSMENT_NOT_EDITABLE","This assessment changed while you were editing it.");
    }
    const m=/^\/api\/tutor\/academy\/assessments\/([0-9a-f-]{36})$/.exec(req.pathname||""),b=parse(req);if(!m||!UUID.test(m[1])||!b||typeof b.published!=="boolean")return fail(400,"INVALID_ASSESSMENT_UPDATE","Provide an assessment and publication state.");
    const q=await pool.query("update academy_private.assessments a set published=$2,updated_at=now() from academy_private.courses c where a.course_id=c.id and a.id=$1 and ($3::boolean or c.tutor_account_id=$4) returning a.id,a.title,a.published",[m[1],b.published,admin,actor]);
    return q.rowCount?send(200,{data:q.rows[0]}):fail(404,"ASSESSMENT_NOT_FOUND","Assessment not found or not assigned to your account.");
   }
   if(route.id==="academy-tutor-assessment-reviews"&&(req.method==="GET"||req.method==="PATCH")){
    if(!admin&&!tutor)return fail(403,"FORBIDDEN","An assigned Academy tutor account is required.");
    if(req.method==="GET"){
     const m=/^\/api\/tutor\/academy\/assessment-reviews\/(history\/)?course\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");const history=!!m[1];
     const c=await pool.query("select id,tutor_account_id from academy_private.courses where course_key=$1",[m[2]]);
     if(!c.rowCount)return fail(404,"COURSE_NOT_FOUND","Course not found.");
     if(!admin&&c.rows[0].tutor_account_id!==actor)return fail(403,"COURSE_NOT_ASSIGNED","You can only review attempts for your assigned courses.");
     const reviewFilter=history?"x.integrity_review_status in ('reviewed','flagged')":"(x.integrity_review_status in ('pending','flagged') or (x.integrity_review_status='not_required' and (a.integrity_mode='originality_review' or x.ai_use_declaration='ai_used_not_permitted')))";
     const q=await pool.query(`select x.id as "attemptId",a.title as "assessmentTitle",e.learner_account_id as "learnerAccountId",x.score,x.passed,x.submitted_at as "submittedAt",x.ai_use_declaration as "aiUseDeclaration",x.integrity_review_status as "reviewStatus",x.integrity_review_note as "reviewNote",a.ai_use_policy as "aiUsePolicy",a.integrity_mode as "integrityMode",l.title as "lessonTitle" from academy_private.assessment_attempts x join academy_private.assessments a on a.id=x.assessment_id join academy_private.enrollments e on e.id=x.enrollment_id left join academy_private.lessons l on l.id=a.lesson_id where a.course_id=$1 and x.status='submitted' and ${reviewFilter} order by x.submitted_at desc limit 200`,[c.rows[0].id]);
     return send(200,{data:q.rows});
    }
    const m=/^\/api\/tutor\/academy\/assessment-reviews\/attempt\/([0-9a-f-]{36})$/.exec(req.pathname||""),b=parse(req);
    if(!m||!UUID.test(m[1])||!b||!["reviewed","flagged"].includes(b.reviewStatus)||!isText(b.reviewNote)||b.reviewNote.trim().length<10||b.reviewNote.trim().length>2000)return fail(400,"INVALID_REVIEW","Choose reviewed or flagged and provide a concise evidence-based note (10–2,000 characters).");
    const q=await pool.query("update academy_private.assessment_attempts x set integrity_review_status=$2,integrity_review_note=$3 from academy_private.assessments a,academy_private.courses c where x.assessment_id=a.id and a.course_id=c.id and x.id=$1 and x.status='submitted' and ($4::boolean or c.tutor_account_id=$5) returning x.id as \"attemptId\",x.integrity_review_status as \"reviewStatus\",x.integrity_review_note as \"reviewNote\"",[m[1],b.reviewStatus,b.reviewNote.trim(),admin,actor]);
    return q.rowCount?send(200,{data:q.rows[0],message:"Tutor review saved. This record does not automatically change the learner's grade."}):fail(404,"ATTEMPT_NOT_FOUND","Submitted attempt not found or not assigned to your account.");
   }
   if(route.id==="academy-learner-assessments"&&req.method==="GET"){
    const m=/^\/api\/academy\/assessments\/course\/([a-z0-9][a-z0-9-]{2,79})$/.exec(req.pathname||"");if(!m)return fail(404,"COURSE_NOT_FOUND","Course not found.");
    const e=await pool.query("select e.id,c.id as course_id from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2 and e.status in ('active','completed') and c.published=true",[actor,m[1]]);
    if(!e.rowCount)return fail(403,"LEARNING_ACCESS_PENDING","An active enrolment is required.");
    const q=await pool.query(`select a.id,a.title,a.instructions,a.lesson_id as "lessonId",a.duration_minutes as "durationMinutes",a.ai_use_policy as "aiUsePolicy",a.integrity_mode as "integrityMode",a.pass_mark as "passMark",a.attempts_allowed as "attemptsAllowed",jsonb_agg(jsonb_build_object('id',q.value->>'id','prompt',q.value->>'prompt','options',q.value->'options','points',coalesce((q.value->>'points')::numeric,1)) order by q.ordinality) as questions,(select count(*) from academy_private.assessment_attempts x where x.assessment_id=a.id and x.enrollment_id=$2 and (x.status<>'active' or x.deadline_at<=now())) as "attemptsUsed",(select jsonb_build_object('attemptId',x.id,'startedAt',x.started_at,'deadlineAt',x.deadline_at) from academy_private.assessment_attempts x where x.assessment_id=a.id and x.enrollment_id=$2 and x.status='active' and (x.deadline_at is null or x.deadline_at>now()) order by x.started_at desc limit 1) as "activeAttempt",(select coalesce(jsonb_agg(jsonb_build_object('score',x.score,'passed',x.passed,'submittedAt',x.submitted_at,'status',case when x.status='active' and x.deadline_at<=now() then 'expired' else x.status end) order by x.submitted_at desc),'[]'::jsonb) from academy_private.assessment_attempts x where x.assessment_id=a.id and x.enrollment_id=$2 and (x.status<>'active' or x.deadline_at<=now())) as "attemptHistory" from academy_private.assessments a cross join lateral jsonb_array_elements(a.questions) with ordinality q(value,ordinality) where a.course_id=$1 and a.published=true group by a.id order by a.created_at`,[e.rows[0].course_id,e.rows[0].id]);
    return send(200,{data:q.rows});
   }
   if(route.id==="academy-learner-assessment-attempt"&&req.method==="POST"&&(req.pathname||"").endsWith("/attempts/abandon")){
    const m=/^\/api\/academy\/assessments\/([0-9a-f-]{36})\/attempts\/abandon$/.exec(req.pathname||""),b=parse(req);
    if(!m||!UUID.test(m[1])||!b||!UUID.test(b.attemptId||""))return fail(400,"INVALID_ATTEMPT","Provide the active attempt ID to abandon.");
    const q=await pool.query("update academy_private.assessment_attempts x set status='abandoned' from academy_private.assessments a,academy_private.enrollments e where x.assessment_id=a.id and x.enrollment_id=e.id and x.id=$1 and a.id=$2 and e.learner_account_id=$3 and x.learner_account_id=$3 and x.status='active' returning x.id",[b.attemptId,m[1],actor]);
    return q.rowCount?send(200,{message:"Assessment attempt abandoned. It counts towards the allowed attempts."}):fail(409,"ATTEMPT_NOT_ACTIVE","The attempt is no longer active or does not belong to your account.");
   }
   if(route.id==="academy-learner-assessment-attempt"&&req.method==="POST"&&(req.pathname||"").endsWith("/attempts/start")){
    const m=/^\/api\/academy\/assessments\/([0-9a-f-]{36})\/attempts\/start$/.exec(req.pathname||"");if(!m||!UUID.test(m[1]))return fail(400,"INVALID_ASSESSMENT","Select a valid assessment.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const a=await client.query("select a.id,a.attempts_allowed,a.duration_minutes,e.id as enrollment_id from academy_private.assessments a join academy_private.courses c on c.id=a.course_id join academy_private.enrollments e on e.course_id=c.id where a.id=$1 and a.published=true and c.published=true and e.learner_account_id=$2 and e.status in ('active','completed') order by e.enrolled_at desc limit 1 for update of a",[m[1],actor]);
     if(!a.rowCount){await client.query("rollback");began=false;return fail(403,"ASSESSMENT_ACCESS_DENIED","An active enrolment and published assessment are required.");}
     const row=a.rows[0],active=await client.query("select id,started_at as \"startedAt\",deadline_at as \"deadlineAt\" from academy_private.assessment_attempts where assessment_id=$1 and enrollment_id=$2 and status='active' and (deadline_at is null or deadline_at>now()) order by started_at desc limit 1 for update",[row.id,row.enrollment_id]);
     if(active.rowCount){await client.query("commit");began=false;return send(200,{data:active.rows[0],message:"Your existing attempt is still active."});}
     await client.query("update academy_private.assessment_attempts set status='expired' where assessment_id=$1 and enrollment_id=$2 and status='active' and deadline_at<=now()",[row.id,row.enrollment_id]);
     const count=await client.query("select count(*)::int as used from academy_private.assessment_attempts where assessment_id=$1 and enrollment_id=$2",[row.id,row.enrollment_id]);
     if(count.rows[0].used>=row.attempts_allowed){await client.query("rollback");began=false;return fail(409,"ATTEMPTS_EXHAUSTED","You have used all attempts for this assessment.");}
     const saved=await client.query("insert into academy_private.assessment_attempts(assessment_id,enrollment_id,learner_account_id,answers,status,started_at,deadline_at) values($1,$2,$3,'{}'::jsonb,'active',now(),case when $4::integer is null then null else now()+make_interval(mins=>$4) end) returning id as \"attemptId\",started_at as \"startedAt\",deadline_at as \"deadlineAt\"",[row.id,row.enrollment_id,actor,row.duration_minutes]);
     await client.query("commit");began=false;return send(201,{data:saved.rows[0],message:"Assessment started. The server deadline is authoritative."});
    }catch(error){if(began)await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="academy-learner-assessment-attempt"&&req.method==="POST"){
    const m=/^\/api\/academy\/assessments\/([0-9a-f-]{36})\/attempts$/.exec(req.pathname||""),b=parse(req);if(!m||!UUID.test(m[1])||!b||!UUID.test(b.attemptId||"")||!b.answers||typeof b.answers!=="object"||Array.isArray(b.answers)||!["no_ai_used","ai_used_disclosed","ai_used_not_permitted","not_applicable"].includes(b.aiUseDeclaration))return fail(400,"INVALID_ATTEMPT","Start the assessment and submit its attempt ID with your answers.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const assessment=await client.query("select a.id,a.questions,a.pass_mark,a.attempts_allowed,a.integrity_mode,a.ai_use_policy,e.id as enrollment_id from academy_private.assessments a join academy_private.courses c on c.id=a.course_id join academy_private.enrollments e on e.course_id=c.id where a.id=$1 and a.published=true and e.learner_account_id=$2 and e.status in ('active','completed') and c.published=true order by e.enrolled_at desc limit 1 for update of a",[m[1],actor]);
     if(!assessment.rowCount){await client.query("rollback");began=false;return fail(403,"ASSESSMENT_ACCESS_DENIED","An active enrolment and published assessment are required.");}
     const a=assessment.rows[0],attempt=await client.query("select id,deadline_at,status,(deadline_at is not null and deadline_at<=now()) as expired from academy_private.assessment_attempts where id=$1 and assessment_id=$2 and enrollment_id=$3 and learner_account_id=$4 for update",[b.attemptId,a.id,a.enrollment_id,actor]);
     if(!attempt.rowCount||attempt.rows[0].status!=="active"){await client.query("rollback");began=false;return fail(409,"ATTEMPT_NOT_ACTIVE","Start an assessment attempt before submitting.");}
     if(attempt.rows[0].expired){await client.query("update academy_private.assessment_attempts set status='expired' where id=$1",[b.attemptId]);await client.query("commit");began=false;return fail(409,"ATTEMPT_EXPIRED","The assessment time has expired. The attempt has been closed.");}
     const questions=a.questions;if(!validQuestions(questions)){await client.query("rollback");began=false;return fail(503,"ASSESSMENT_INVALID","This assessment is not configured correctly.");}
     const allowed=new Set(questions.map(q=>q.id));if(Object.keys(b.answers).some(k=>!allowed.has(k))){await client.query("rollback");began=false;return fail(400,"INVALID_ANSWER","Answers contain an unknown question.");}
     for(const q of questions){if(b.answers[q.id]!==undefined&&!q.options.some(o=>o.id===b.answers[q.id])){await client.query("rollback");began=false;return fail(400,"INVALID_ANSWER","An answer does not match an available option.");}}
     let earned=0,total=0;for(const q of questions){const points=Number(q.points??1);total+=points;if(b.answers[q.id]===q.correctOptionId)earned+=points}
     const score=Math.round(earned/total*10000)/100,passed=score>=Number(a.pass_mark);
     const saved=await client.query("update academy_private.assessment_attempts set answers=$2::jsonb,score=$3,passed=$4,ai_use_declaration=$5,integrity_review_status=case when $5='ai_used_not_permitted' or ($7='prohibited' and $5<>'no_ai_used') or $6='originality_review' then 'pending' else integrity_review_status end,status='submitted',submitted_at=now() where id=$1 returning id,score,passed,submitted_at,integrity_review_status as \"integrityReviewStatus\"",[b.attemptId,JSON.stringify(b.answers),score,passed,b.aiUseDeclaration,a.integrity_mode,a.ai_use_policy]);
     await client.query("commit");began=false;
     return send(201,{data:saved.rows[0],message:passed?"Assessment passed.":"Assessment submitted. Review your result and remaining attempts."});
    }catch(error){if(began)await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   return fail(404,"ROUTE_NOT_FOUND","Academy assessment route not found.");
  }catch{return fail(503,"ACADEMY_ASSESSMENT_UNAVAILABLE","Academy assessments are temporarily unavailable.");}
 };
}
