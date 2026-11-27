const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(s,d)=>new Response(JSON.stringify(d),{status:s,headers:H});
const fail=(s,c,m)=>send(s,{error:{code:c,message:m}});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function body(req){if(!(req.body instanceof Uint8Array)||req.body.length>12000)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return obj(v)?v:null;}catch{return null;}}
export function createAcademyEnrollmentOperationsDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Academy enrolment operations require the shared database and trusted access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage Academy enrolments.");
  try{
   const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
   if(route.id==="academy-admin-enrollment-queue"&&!caps.includes("admin:academy:learners:read"))return fail(403,"FORBIDDEN","Academy learner and enrolment read permission is required.");
   if(route.id==="academy-admin-enrollment-quote"&&!caps.includes("admin:academy:courses:manage"))return fail(403,"FORBIDDEN","Academy course management permission is required to issue quotations.");
   if(route.id==="academy-admin-payment-review"&&!caps.includes("admin:academy:payments:verify"))return fail(403,"FORBIDDEN","Academy payment verification permission is required.");
   if(route.id==="academy-admin-enrollment-queue"&&req.method==="GET"){
    const q=await pool.query(`select e.id as "enrollmentId",e.learner_account_id as "learnerAccountId",e.status,e.enrolled_at as "enrolledAt",c.course_key as "courseKey",c.title,c.price_amount as "coursePrice",c.currency as "courseCurrency",e.quoted_amount as "quotedAmount",e.quoted_currency as "quotedCurrency",e.quote_notes as "quoteNotes",coalesce(e.quoted_amount,e.fee_amount,c.price_amount) as "amountDue",coalesce(e.quoted_currency,e.fee_currency,c.currency) as "currencyDue",p.id as "latestPaymentId",p.payment_method as "paymentMethod",p.amount as "submittedAmount",p.currency as "submittedCurrency",p.payment_reference as "paymentReference",p.payer_phone as "payerPhone",p.status as "paymentStatus",p.submitted_at as "paymentSubmittedAt",rf.id as "receiptFileId",rf.status as "receiptFileStatus" from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id left join lateral (select * from academy_private.payment_submissions ps where ps.enrollment_id=e.id and ps.submitted_at>=e.enrolled_at order by ps.submitted_at desc limit 1) p on true left join lateral (select fa.id,fa.status from academy_private.file_assets fa where fa.payment_submission_id=p.id and fa.purpose='payment_receipt' order by fa.created_at desc limit 1) rf on true where e.status in ('awaiting_quote','awaiting_payment') order by case when p.status='pending_review' then 0 when e.status='awaiting_quote' then 1 else 2 end,e.enrolled_at asc limit 300`);
    return send(200,{data:q.rows});
   }
   if(route.id==="academy-admin-enrollment-quote"&&req.method==="PATCH"){
    const m=/^\/api\/admin\/academy\/enrollments\/([0-9a-f-]{36})\/quote$/.exec(req.pathname||"");
    const b=body(req);if(!m||!UUID.test(m[1])||!b||!Number.isFinite(Number(b.amount))||Number(b.amount)<=0||typeof b.currency!=="string"||!/^[A-Z]{3}$/.test(b.currency)||!(b.notes===undefined||typeof b.notes==="string"&&b.notes.length<=1000))return fail(400,"INVALID_QUOTE","Provide a valid amount, ISO currency and optional quotation note.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const current=await client.query("select e.status,e.course_id,c.title from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.id=$1 for update of e",[m[1]]);
     if(!current.rowCount){await client.query("rollback");began=false;return fail(404,"ENROLMENT_NOT_FOUND","The Academy enrolment was not found.");}
     if(current.rows[0].status!=="awaiting_quote"){await client.query("rollback");began=false;return fail(409,"QUOTE_NOT_ALLOWED","A quotation can only be issued for an enrolment awaiting a quote.");}
     const q=await client.query(`update academy_private.enrollments set quoted_amount=$2,quoted_currency=$3,fee_amount=$2,fee_currency=$3,quote_notes=$4,quote_issued_at=now(),quote_issued_by_account_id=$5,status='awaiting_payment' where id=$1 returning id,status,quoted_amount as "quotedAmount",quoted_currency as "quotedCurrency",quote_notes as "quoteNotes",quote_issued_at as "quoteIssuedAt"`,[m[1],Number(b.amount),b.currency,b.notes?.trim()||null,actor]);
     await client.query("insert into academy_private.enrollment_events(enrollment_id,actor_account_id,event_type,from_status,to_status,note,metadata) values($1,$2,'quote_issued','awaiting_quote','awaiting_payment',$3,$4::jsonb)",[m[1],actor,b.notes?.trim()||"Course quotation issued.",JSON.stringify({amount:Number(b.amount),currency:b.currency})]);
     await client.query("commit");began=false;return send(200,{data:q.rows[0],message:"Quotation issued. The learner can now submit a payment reference for verification."});
    }catch(error){if(began)await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="academy-admin-payment-review"&&req.method==="PATCH"){
    const m=/^\/api\/admin\/academy\/payment-submissions\/([0-9a-f-]{36})$/.exec(req.pathname||"");
    const b=body(req);if(!m||!UUID.test(m[1])||!b||!["verify","reject"].includes(b.action)||!(b.note===undefined||typeof b.note==="string"&&b.note.length<=1000))return fail(400,"INVALID_PAYMENT_REVIEW","Choose verify or reject and provide an optional review note.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const q=await client.query(`select p.id,p.enrollment_id,p.learner_account_id,p.amount,p.currency,p.payment_reference,p.status as payment_status,e.status as enrollment_status,coalesce(e.quoted_amount,e.fee_amount,c.price_amount) as expected_amount,coalesce(e.quoted_currency,e.fee_currency,c.currency) as expected_currency,c.title from academy_private.payment_submissions p join academy_private.enrollments e on e.id=p.enrollment_id join academy_private.courses c on c.id=e.course_id where p.id=$1 for update of p,e`,[m[1]]);
     if(!q.rowCount){await client.query("rollback");began=false;return fail(404,"PAYMENT_SUBMISSION_NOT_FOUND","The payment submission was not found.");}
     const p=q.rows[0];if(p.payment_status!=="pending_review"){await client.query("rollback");began=false;return fail(409,"PAYMENT_ALREADY_REVIEWED","This payment submission has already been reviewed.");}
     if(p.enrollment_status!=="awaiting_payment"){await client.query("rollback");began=false;return fail(409,"ENROLMENT_NOT_PAYABLE","The enrolment is no longer awaiting payment.");}
     if(b.action==="verify"){
      if(p.expected_amount===null||Number(p.amount)!==Number(p.expected_amount)||String(p.currency).trim()!==String(p.expected_currency).trim()){await client.query("rollback");began=false;return fail(409,"PAYMENT_AMOUNT_MISMATCH","The submitted payment does not match the current course fee or quotation.");}
      await client.query("update academy_private.payment_submissions set status='verified',reviewed_at=now(),reviewed_by_account_id=$2,review_note=$3 where id=$1",[p.id,actor,b.note?.trim()||"Payment reference verified by Academy staff."]);
      await client.query("update academy_private.enrollments set status='active',payment_reference=$2,payment_verified_at=now(),payment_verified_by_account_id=$3,activated_at=now() where id=$1 and status='awaiting_payment'",[p.enrollment_id,p.payment_reference,actor]);
      await client.query("insert into academy_private.enrollment_events(enrollment_id,actor_account_id,event_type,from_status,to_status,note,metadata) values($1,$2,'payment_verified','awaiting_payment','active',$3,$4::jsonb)",[p.enrollment_id,actor,b.note?.trim()||"Payment reference verified and learning access activated.",JSON.stringify({paymentSubmissionId:p.id,paymentReference:p.payment_reference,amount:Number(p.amount),currency:String(p.currency).trim()})]);
      await client.query("commit");began=false;return send(200,{data:{paymentSubmissionId:p.id,enrollmentId:p.enrollment_id,status:"verified",enrollmentStatus:"active"},message:"Payment verified. The learner's Academy access is now active."});
     }
     await client.query("update academy_private.payment_submissions set status='rejected',reviewed_at=now(),reviewed_by_account_id=$2,review_note=$3 where id=$1",[p.id,actor,b.note?.trim()||"Payment reference could not be verified."]);
     await client.query("insert into academy_private.enrollment_events(enrollment_id,actor_account_id,event_type,from_status,to_status,note,metadata) values($1,$2,'payment_rejected','awaiting_payment','awaiting_payment',$3,$4::jsonb)",[p.enrollment_id,actor,b.note?.trim()||"Payment reference rejected; enrolment remains awaiting payment.",JSON.stringify({paymentSubmissionId:p.id,paymentReference:p.payment_reference})]);
     await client.query("commit");began=false;return send(200,{data:{paymentSubmissionId:p.id,enrollmentId:p.enrollment_id,status:"rejected",enrollmentStatus:"awaiting_payment"},message:"Payment reference rejected. The learner may submit a corrected reference."});
    }catch(error){if(began)await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   return fail(404,"ROUTE_NOT_FOUND","The requested Academy enrolment operation was not found.");
  }catch(error){const status=error.status||500;return fail(status,error.code||"ACADEMY_ENROLLMENT_OPERATIONS_FAILED",status===500?"Academy enrolment operations are temporarily unavailable.":error.message);}
 };
}
