const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function parseBody(bytes){if(!(bytes instanceof Uint8Array))return null;try{const v=JSON.parse(new TextDecoder().decode(bytes));return isObject(v)?v:null;}catch{return null;}}
const text=v=>typeof v==="string"&&v.trim().length>0;
export function createAcademyDispatch({pool}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("Academy requires the shared ecosystem database pool.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  try{
   if(route.id==="academy-public-catalogue"&&req.method==="GET"){
    const q=await pool.query(`select course_key as "courseKey",title,category,level,description,tutor_name as "facilitator",price_amount as "priceAmount",currency,pricing_status as "pricingStatus",duration_weeks as "durationWeeks",delivery_modes as "deliveryModes",enrollment_open as "enrollmentOpen" from academy_private.courses where published=true order by sort_order,title`);
    return reply(200,{data:q.rows});
   }
   if(route.id==="academy-enrollments"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to view your Academy enrolments.");
    const q=await pool.query(`select e.id,e.status,e.enrolled_at as "enrolledAt",e.activated_at as "activatedAt",e.completed_at as "completedAt",c.course_key as "courseKey",c.title,c.category,c.level,c.price_amount as "priceAmount",c.currency,c.pricing_status as "pricingStatus" from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 order by e.enrolled_at desc limit 100`,[actor]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="academy-enrollments"&&req.method==="POST"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in before requesting Academy enrolment.");
    const b=parseBody(req.body);
    if(!b||!text(b.courseKey)||!/^[a-z0-9][a-z0-9-]{2,79}$/.test(b.courseKey))return fail(400,"INVALID_COURSE","Select a valid Academy course.");
    const q=await pool.query(`select id,price_amount,published,enrollment_open from academy_private.courses where course_key=$1`,[b.courseKey]);
    if(!q.rowCount||!q.rows[0].published)return fail(404,"COURSE_NOT_FOUND","That Academy course is not available.");
    if(!q.rows[0].enrollment_open)return fail(409,"ENROLMENT_CLOSED","Requests for this course are not currently open.");
    const status=q.rows[0].price_amount===null?"awaiting_quote":"awaiting_payment";
    const saved=await pool.query(`insert into academy_private.enrollments as existing(learner_account_id,course_id,status) values($1,$2,$3) on conflict(learner_account_id,course_id) do update set status=case when existing.status in ('cancelled','refunded') then excluded.status else existing.status end returning id,status,enrolled_at as "enrolledAt"`,[actor,q.rows[0].id,status]);
    return reply(201,{data:saved.rows[0],message:status==="awaiting_quote"?"Your course request is recorded. The Academy team must confirm the fee before payment.":"Your enrolment request is recorded. Learning access will open only after payment is verified."});
   }
   if(route.id==="academy-course-content"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to access your learning content.");
    const match=/^\/api\/academy\/courses\/([a-z0-9][a-z0-9-]{2,79})\/content$/.exec(req.pathname||"");
    if(!match)return fail(404,"COURSE_NOT_FOUND","The Academy course was not found.");
    const enrolled=await pool.query(`select e.id,c.id as course_id,c.title from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2 and e.status in ('active','completed') and c.published=true`,[actor,match[1]]);
    if(!enrolled.rowCount)return fail(403,"LEARNING_ACCESS_PENDING","Verified payment and active enrolment are required before accessing lessons.");
    const modules=await pool.query(`select m.id,m.module_number as "moduleNumber",m.title,m.summary from academy_private.course_modules m where m.course_id=$1 order by m.module_number`,[enrolled.rows[0].course_id]);
    const lessons=await pool.query(`select l.id,l.module_id as "moduleId",l.lesson_number as "lessonNumber",l.title,l.content,l.estimated_minutes as "estimatedMinutes" from academy_private.lessons l join academy_private.course_modules m on m.id=l.module_id where m.course_id=$1 and l.published=true order by m.module_number,l.lesson_number`,[enrolled.rows[0].course_id]);
    return reply(200,{data:{course:{title:enrolled.rows[0].title},modules:modules.rows,lessons:lessons.rows}});
   }
   if(route.id==="academy-progress"&&req.method==="POST"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to save lesson progress.");
    const b=parseBody(req.body),lessonId=b?.lessonId,status=b?.status;
    if(!text(lessonId)||!/^[0-9a-f-]{36}$/i.test(lessonId)||!["in_progress","completed"].includes(status))return fail(400,"INVALID_PROGRESS","Provide a valid lesson and progress status.");
    const q=await pool.query(`insert into academy_private.lesson_progress as existing(enrollment_id,lesson_id,status,started_at,completed_at,updated_at)
      select e.id,l.id,$3,now(),case when $3='completed' then now() else null end,now()
      from academy_private.enrollments e join academy_private.course_modules m on m.course_id=e.course_id join academy_private.lessons l on l.module_id=m.id
      where e.learner_account_id=$1 and e.status='active' and l.id=$2 and l.published=true
      on conflict(enrollment_id,lesson_id) do update set status=case when existing.status='completed' then 'completed' else excluded.status end,completed_at=case when excluded.status='completed' then now() else existing.completed_at end,updated_at=now()
      returning status,started_at as "startedAt",completed_at as "completedAt"`,[actor,lessonId,status]);
    if(!q.rowCount)return fail(403,"LEARNING_ACCESS_PENDING","An active enrolment is required to update lesson progress.");
    return reply(200,{data:q.rows[0]});
   }
   return fail(404,"ROUTE_NOT_FOUND","The requested Academy operation was not found.");
  }catch{return fail(503,"ACADEMY_UNAVAILABLE","Academy is temporarily unavailable.");}
 };
}
