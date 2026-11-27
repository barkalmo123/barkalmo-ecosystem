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
    const q=await pool.query(`select c.course_key as "courseKey",c.title,c.category,c.level,c.description,c.tutor_name as "facilitator",p.amount as "priceAmount",p.currency,p.pricing_mode as "pricingStatus",c.duration_weeks as "durationWeeks",c.delivery_modes as "deliveryModes",c.enrollment_open as "enrollmentOpen" from academy_private.courses c left join billing_private.service_pricing p on p.service_key='academy.course.'||c.course_key where c.published=true order by c.sort_order,c.title`);
    return reply(200,{data:q.rows});
   }
   if(route.id==="academy-enrollments"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to view your Academy enrolments.");
    const q=await pool.query(`select e.id,e.status,e.enrolled_at as "enrolledAt",e.activated_at as "activatedAt",e.completed_at as "completedAt",e.quoted_amount as "quotedAmount",e.quoted_currency as "quotedCurrency",e.quote_notes as "quoteNotes",e.payment_verified_at as "paymentVerifiedAt",c.course_key as "courseKey",c.title,c.category,c.level,e.fee_amount as "priceAmount",coalesce(e.fee_currency,c.currency) as currency,c.pricing_status as "pricingStatus" from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 order by e.enrolled_at desc limit 100`,[actor]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="academy-enrollments"&&req.method==="POST"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in before requesting Academy enrolment.");
    const b=parseBody(req.body);
    if(!b||!text(b.courseKey)||!/^[a-z0-9][a-z0-9-]{2,79}$/.test(b.courseKey))return fail(400,"INVALID_COURSE","Select a valid Academy course.");
    const q=await pool.query(`select c.id,c.published,c.enrollment_open,p.pricing_mode,p.amount,p.currency from academy_private.courses c left join billing_private.service_pricing p on p.service_key='academy.course.'||c.course_key where c.course_key=$1`,[b.courseKey]);
    if(!q.rowCount||!q.rows[0].published)return fail(404,"COURSE_NOT_FOUND","That Academy course is not available.");
    if(!q.rows[0].enrollment_open)return fail(409,"ENROLMENT_CLOSED","Requests for this course are not currently open.");
    if(!q.rows[0].pricing_mode||q.rows[0].pricing_mode==="unset")return fail(409,"PRICING_NOT_CONFIGURED","The Academy administrator has not configured this course fee yet.");
    const courseAmount=q.rows[0].pricing_mode==="fixed"?q.rows[0].amount:q.rows[0].pricing_mode==="free"?0:null;
    const status=q.rows[0].pricing_mode==="quote_required"?"awaiting_quote":"awaiting_payment";
    const saved=await pool.query(`insert into academy_private.enrollments as existing(learner_account_id,course_id,status,fee_amount,fee_currency) values($1,$2,$3,$4,$5) on conflict(learner_account_id,course_id) do update set status=case when existing.status in ('cancelled','refunded') then excluded.status else existing.status end,enrolled_at=case when existing.status in ('cancelled','refunded') then now() else existing.enrolled_at end,fee_amount=case when existing.status in ('cancelled','refunded') then excluded.fee_amount else existing.fee_amount end,fee_currency=case when existing.status in ('cancelled','refunded') then excluded.fee_currency else existing.fee_currency end,quoted_amount=case when existing.status in ('cancelled','refunded') then null else existing.quoted_amount end,quoted_currency=case when existing.status in ('cancelled','refunded') then null else existing.quoted_currency end,quote_notes=case when existing.status in ('cancelled','refunded') then null else existing.quote_notes end,quote_issued_at=case when existing.status in ('cancelled','refunded') then null else existing.quote_issued_at end,quote_issued_by_account_id=case when existing.status in ('cancelled','refunded') then null else existing.quote_issued_by_account_id end,payment_reference=case when existing.status in ('cancelled','refunded') then null else existing.payment_reference end,payment_verified_at=case when existing.status in ('cancelled','refunded') then null else existing.payment_verified_at end,payment_verified_by_account_id=case when existing.status in ('cancelled','refunded') then null else existing.payment_verified_by_account_id end,activated_at=case when existing.status in ('cancelled','refunded') then null else existing.activated_at end,completed_at=case when existing.status in ('cancelled','refunded') then null else existing.completed_at end returning id,status,enrolled_at as "enrolledAt"`,[actor,q.rows[0].id,status,courseAmount,q.rows[0].currency||"KES"]);
    return reply(201,{data:saved.rows[0],message:status==="awaiting_quote"?"Your course request is recorded. The Academy team must confirm the fee before payment.":"Your enrolment request is recorded. Learning access will open only after payment is verified."});
   }
   if(route.id==="academy-payment-submissions"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to view payment submissions.");
    const q=await pool.query(`select p.id,p.enrollment_id as "enrollmentId",p.payment_method as "paymentMethod",p.amount,p.currency,p.payment_reference as "paymentReference",p.payer_phone as "payerPhone",p.status,p.submitted_at as "submittedAt",p.reviewed_at as "reviewedAt",p.review_note as "reviewNote",c.title from academy_private.payment_submissions p join academy_private.enrollments e on e.id=p.enrollment_id join academy_private.courses c on c.id=e.course_id where p.learner_account_id=$1 order by p.submitted_at desc limit 100`,[actor]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="academy-payment-submissions"&&req.method==="POST"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in before submitting a payment reference.");
    const b=parseBody(req.body),method=b?.paymentMethod,reference=b?.paymentReference,amount=Number(b?.amount),currency=b?.currency;
    if(!b||!text(b.enrollmentId)||!/^[0-9a-f-]{36}$/i.test(b.enrollmentId)||!text(method)||method.trim().length<2||method.trim().length>40||!text(reference)||reference.trim().length<4||reference.trim().length>160||!Number.isFinite(amount)||amount<=0||typeof currency!=="string"||!/^[A-Z]{3}$/.test(currency))return fail(400,"INVALID_PAYMENT_SUBMISSION","Provide the enrolment, payment method, amount, currency and receipt reference.");
    if(b.payerPhone!==undefined&&b.payerPhone!==null&&(!text(b.payerPhone)||b.payerPhone.trim().length>30))return fail(400,"INVALID_PHONE","Payer phone must be 30 characters or fewer.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const enrol=await client.query(`select e.id,e.status,coalesce(e.quoted_amount,e.fee_amount,c.price_amount) as expected_amount,coalesce(e.quoted_currency,e.fee_currency,c.currency) as expected_currency from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.id=$1 and e.learner_account_id=$2 for update of e`,[b.enrollmentId,actor]);
     if(!enrol.rowCount){await client.query("rollback");return fail(404,"ENROLMENT_NOT_FOUND","Your Academy enrolment was not found.");}
     if(enrol.rows[0].status!=="awaiting_payment"){await client.query("rollback");return fail(409,"PAYMENT_NOT_DUE","This enrolment is not awaiting payment.");}
     if(enrol.rows[0].expected_amount===null){await client.query("rollback");return fail(409,"QUOTE_REQUIRED","The Academy must issue your course quotation before you submit payment.");}
     if(Number(enrol.rows[0].expected_amount)!==amount||String(enrol.rows[0].expected_currency).trim()!==currency){await client.query("rollback");return fail(409,"PAYMENT_AMOUNT_MISMATCH","The submitted amount and currency must match the current Academy fee or quotation.");}
     const saved=await client.query(`insert into academy_private.payment_submissions(enrollment_id,learner_account_id,payment_method,amount,currency,payment_reference,payer_phone) values($1,$2,$3,$4,$5,$6,$7) returning id,status,submitted_at as "submittedAt"`,[b.enrollmentId,actor,method.trim(),amount,currency,reference.trim(),text(b.payerPhone)?b.payerPhone.trim():null]);
     await client.query("insert into academy_private.enrollment_events(enrollment_id,actor_account_id,event_type,from_status,to_status,note,metadata) values($1,$2,'payment_submitted',$3,$3,$4,$5::jsonb)",[b.enrollmentId,actor,enrol.rows[0].status,"Learner submitted a payment reference for manual verification.",JSON.stringify({paymentSubmissionId:saved.rows[0].id,paymentMethod:method.trim(),amount,currency})]);
     await client.query("commit");return reply(201,{data:saved.rows[0],message:"Payment reference submitted. Course access remains locked until Academy staff verify the payment."});
    }catch(error){await client.query("rollback").catch(()=>{});if(error?.code==="23505")return fail(409,"PAYMENT_REFERENCE_ALREADY_USED","That payment reference has already been submitted.");throw error;}finally{client.release();}
   }
   if(route.id==="academy-course-content"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to access your learning content.");
    const match=/^\/api\/academy\/courses\/([a-z0-9][a-z0-9-]{2,79})\/content$/.exec(req.pathname||"");
    if(!match)return fail(404,"COURSE_NOT_FOUND","The Academy course was not found.");
    const enrolled=await pool.query(`select e.id,c.id as course_id,c.title from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2 and e.status in ('active','completed') and c.published=true`,[actor,match[1]]);
    if(!enrolled.rowCount)return fail(403,"LEARNING_ACCESS_PENDING","Verified payment and active enrolment are required before accessing lessons.");
    const modules=await pool.query(`select m.id,m.module_number as "moduleNumber",m.title,m.summary from academy_private.course_modules m where m.course_id=$1 and m.published=true order by m.module_number`,[enrolled.rows[0].course_id]);
    const lessons=await pool.query(`select l.id,l.module_id as "moduleId",l.lesson_number as "lessonNumber",l.title,l.content,l.estimated_minutes as "estimatedMinutes",coalesce((select json_agg(json_build_object('id',fa.id,'filename',fa.original_filename,'mimeType',fa.mime_type) order by fa.created_at) from academy_private.file_assets fa where fa.lesson_id=l.id and fa.purpose='lesson_material' and fa.status='available'),'[]'::json) as files from academy_private.lessons l join academy_private.course_modules m on m.id=l.module_id where m.course_id=$1 and l.published=true order by m.module_number,l.lesson_number`,[enrolled.rows[0].course_id]);
    return reply(200,{data:{course:{title:enrolled.rows[0].title},modules:modules.rows,lessons:lessons.rows}});
   }
   if(route.id==="academy-progress"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to view lesson progress.");
    const url=new URL("https://ecosystem.barkalmo.co.ke"+(req.pathname||"/api/academy/progress")+(req.search||""));
    const enrollmentId=url.searchParams.get("enrollmentId");
    if(!text(enrollmentId)||!/^[0-9a-f-]{36}$/i.test(enrollmentId))return fail(400,"INVALID_ENROLMENT","Provide your enrolment ID.");
    const q=await pool.query("select lp.lesson_id as \"lessonId\",lp.status,lp.started_at as \"startedAt\",lp.completed_at as \"completedAt\" from academy_private.lesson_progress lp join academy_private.enrollments e on e.id=lp.enrollment_id where e.id=$1 and e.learner_account_id=$2 and e.status in ('active','completed')",[enrollmentId,actor]);
    return reply(200,{data:q.rows});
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
