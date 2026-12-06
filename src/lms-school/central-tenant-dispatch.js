import {dispatchLessonAttendance} from "./lesson-attendance-dispatch.js";
import {randomUUID,createHmac,timingSafeEqual} from "node:crypto";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACCOUNT_ID=/^[A-Za-z0-9._:-]{3,128}$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text=value=>typeof value==="string"?value.trim():"";
const hasSensitiveField=value=>!!value&&typeof value==="object"&&Object.entries(value).some(([key,child])=>/secret|credential|password|token|api[_-]?key|consumer[_-]?key|passkey/i.test(key)||hasSensitiveField(child));
const slugify=value=>value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"school";
export function createLmsSchoolTenantDispatch({pool,idFactory=randomUUID,resolveAccess,credentialVault,env=process.env,fetchImpl=globalThis.fetch}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 const settleSchoolPayment=async({schoolId,paymentId,providerReference=null,providerMetadata={},actorId=null})=>{
  const client=await pool.connect();
  try{
   await client.query("begin");
   const settled=await client.query("select lms_school_private.confirm_school_payment($1,$2,$3,$4::jsonb) as result",[schoolId,paymentId,providerReference,JSON.stringify(providerMetadata)]);
   const result=settled.rows?.[0]?.result||{};
   if(!result.already_confirmed)await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.payment.confirmed','school_payment_record',$3,$4::jsonb)",[schoolId,actorId,paymentId,JSON.stringify({provider:providerMetadata.provider||"manual",provider_reference:providerReference||null})]);
   await client.query("commit");return result;
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
 };
 const getPaystackSecret=method=>{
  if(!credentialVault)throw new Error("School payment credential vault is unavailable.");
  const raw=credentialVault.open({schoolId:method.school_id,paymentMethodId:method.id,ciphertext:method.credentials_ciphertext,iv:method.credentials_iv,tag:method.credentials_tag,keyVersion:method.credentials_key_version});
  const credentials=JSON.parse(raw);
  if(String(credentials.provider||"").toLowerCase()!=="paystack"||typeof credentials.secret_key!=="string"||!/^sk_(test|live)_/.test(credentials.secret_key))throw new Error("This school payment method has no valid Paystack secret key.");
  return credentials.secret_key;
 };
 const verifyPaystack=async({secret,reference})=>{
  const response=await fetchImpl("https://api.paystack.co/transaction/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+secret},signal:AbortSignal.timeout(15000)});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||payload.status!==true||payload.data?.status!=="success")throw new Error("Paystack has not verified a successful transaction.");
  return payload.data;
 };
 const getApprovalReadiness=async(executor,schoolId)=>{
  const result=await executor.query(`select s.id,s.status,s.name,s.legal_name,s.registration_number,s.school_type,s.county,s.town,s.address,s.phone,s.email,s.owner_email,s.ecosystem_account_id,s.management_agreement_reference,s.management_agreement_reviewed_by,s.management_agreement_reviewed_at,
   (length(trim(coalesce(s.name,'')))>=2 and length(trim(coalesce(s.email,'')))>=6 and s.school_type in ('primary','secondary','mixed','tertiary','international','other') and (length(trim(coalesce(s.legal_name,'')))>=2 or length(trim(coalesce(s.registration_number,'')))>=2) and length(trim(coalesce(s.county,'')))>=2 and length(trim(coalesce(s.town,'')))>=2 and length(trim(coalesce(s.address,'')))>=4 and length(trim(coalesce(s.phone,'')))>=7) as identity_ready,
   (s.ecosystem_account_id is not null and exists(select 1 from identity_private.accounts a where a.id=s.ecosystem_account_id and a.status='active') and exists(select 1 from lms_school_private.school_memberships m where m.school_id=s.id and m.user_id=s.ecosystem_account_id and m.role='owner' and m.status='active')) as owner_ready,
   (select count(*)::int from lms_school_private.school_memberships m where m.school_id=s.id and m.status='active' and m.role in ('school_admin','principal','registrar')) as authorised_admin_count,
   (select count(*)::int from lms_school_private.school_academic_years y where y.school_id=s.id) as academic_year_count,
   (select count(*)::int from lms_school_private.school_terms t join lms_school_private.school_academic_years y on y.id=t.academic_year_id and y.school_id=t.school_id where t.school_id=s.id) as term_count,
   (select count(*)::int from lms_school_private.school_classes c where c.school_id=s.id and c.active=true) as class_count,
   (select count(*)::int from lms_school_private.school_subjects u where u.school_id=s.id and u.active=true) as subject_count,
   (s.management_agreement_reference is not null and length(trim(s.management_agreement_reference))>=4 and s.management_agreement_reviewed_by is not null and s.management_agreement_reviewed_at is not null) as agreement_ready,
   exists(select 1 from billing_private.lms_school_account_subscriptions sub where sub.account_id=s.ecosystem_account_id and (sub.status='active' and (sub.current_period_end is null or sub.current_period_end>now()) or sub.status='grace' and sub.grace_ends_at>now() and (sub.current_period_end is null or sub.current_period_end>now()))) as entitlement_ready
   from lms_school_private.schools s where s.id=$1 limit 1`,[schoolId]);
  const row=result.rows?.[0];if(!row)return null;
  const checks={
   school_identity:{ready:row.identity_ready===true,label:"School identity and registration details"},
   ownership_and_admins:{ready:row.owner_ready===true&&Number(row.authorised_admin_count)>0,label:"Linked owner and at least one authorised school administrator"},
   academic_setup:{ready:Number(row.academic_year_count)>0&&Number(row.term_count)>0&&Number(row.class_count)>0&&Number(row.subject_count)>0,label:"Academic year, term, class and subject setup"},
   management_agreement:{ready:row.agreement_ready===true,label:"Signed management agreement reference reviewed by Super Admin"},
   entitlement:{ready:row.entitlement_ready===true,label:"Active subscription or approved complimentary entitlement"},
   superadmin_activation:{ready:row.status==="active",label:"Separate final Super Admin activation decision"}
  };
  const readyToActivate=Object.entries(checks).filter(([key])=>key!=="superadmin_activation").every(([,value])=>value.ready);
  return {...row,authorised_admin_count:Number(row.authorised_admin_count),academic_year_count:Number(row.academic_year_count),term_count:Number(row.term_count),class_count:Number(row.class_count),subject_count:Number(row.subject_count),checks,ready_to_activate:readyToActivate&&row.status==="pending"};
 };
 return async function dispatch(route,req){
  const rawBody=req.body instanceof Uint8Array?req.body:null;
  if(route.id==="lms-school-payment-webhook"){
   const match=/^\/api\/webhooks\/lms-schools\/paystack\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/i.exec(req.pathname||"");
   if(req.method!=="POST"||!match||!rawBody)return fail(400,"INVALID_PAYMENT_WEBHOOK","A signed school payment webhook is required.");
   try{
    const [,schoolId,methodId]=match;
    const methodResult=await pool.query("select * from lms_school_private.school_payment_methods where school_id=$1 and id=$2",[schoolId,methodId]);
    const method=methodResult.rows?.[0];if(!method||method.method_code!=="online_provider")return fail(404,"PAYMENT_METHOD_NOT_FOUND","The enabled school payment method was not found.");
    const secret=getPaystackSecret(method);
    const signature=req.headers?.get?.("x-paystack-signature")||req.headers?.["x-paystack-signature"]||"";
    const expected=createHmac("sha512",secret).update(rawBody).digest();
    let supplied;try{supplied=Buffer.from(String(signature),"hex");}catch{supplied=Buffer.alloc(0);}
    if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return fail(401,"INVALID_PROVIDER_SIGNATURE","The payment provider signature is invalid.");
    const event=JSON.parse(new TextDecoder().decode(rawBody));
    if(event.event!=="charge.success")return reply(200,{ok:true,ignored:true});
    const providerData=event.data||{},reference=text(providerData.reference),metadata=providerData.metadata||{};
    if(!reference||String(metadata.school_id)!==schoolId||!UUID.test(String(metadata.payment_id||"")))return fail(400,"INVALID_PROVIDER_EVENT","The provider event does not identify this school's payment.");
    const verified=await verifyPaystack({secret,reference});
    if(verified.currency!=="KES"||!Number.isSafeInteger(verified.amount)||String(verified.metadata?.school_id)!==schoolId||String(verified.metadata?.payment_id)!==String(metadata.payment_id)||verified.reference!==reference)return fail(400,"PAYMENT_VERIFICATION_MISMATCH","Provider verification did not match the school payment.");
    const payment=await pool.query("select id,amount,currency,status from lms_school_private.school_payment_records where school_id=$1 and payment_method_id=$2 and id=$3 and provider_reference=$4",[schoolId,methodId,metadata.payment_id,reference]);
    const row=payment.rows?.[0];
    if(!row||row.status!=="pending"||row.currency!==verified.currency||Math.round(Number(row.amount)*100)!==verified.amount)return fail(400,"PAYMENT_AMOUNT_MISMATCH","The verified payment does not match the pending school invoice.");
    const result=await settleSchoolPayment({schoolId,paymentId:row.id,providerReference:reference,providerMetadata:{provider:"paystack",channel:verified.channel||null,webhook:true}});
    return reply(200,{ok:true,settlement:result});
   }catch(error){console.error("LMS school Paystack webhook rejected",{code:error?.code||"PAYMENT_WEBHOOK_FAILURE"});return fail(400,"PAYMENT_WEBHOOK_REJECTED","The school payment webhook could not be verified.");}
  }
  if(route.id!=="lms-school-tenant-api")return fail(404,"NOT_FOUND","The LMS school route was not found.");
  if(rawBody){
   try{req.body=rawBody.byteLength?JSON.parse(new TextDecoder().decode(rawBody)):{};}
   catch{return fail(400,"INVALID_JSON_BODY","The request body must contain valid JSON.");}
  }else if(typeof req.body==="string"){
   try{req.body=req.body?JSON.parse(req.body):{};}catch{return fail(400,"INVALID_JSON_BODY","The request body must contain valid JSON.");}
  }
  if(req.search)req.query=Object.fromEntries(new URLSearchParams(req.search));
  const accountId=text(req.identity?.subject);
  if(!ACCOUNT_ID.test(accountId))return fail(401,"AUTHENTICATION_REQUIRED","Sign in with your Barkalmo account to access LMS School.");
  const path=req.pathname||"";
  let lessonAttendanceResponse;
  try{lessonAttendanceResponse=await dispatchLessonAttendance({pool,req,accountId,path});}
  catch(error){console.error("LMS lesson/attendance dispatch failed",{code:error?.code||"LMS_LESSON_ATTENDANCE_FAILURE"});return fail(500,"LMS_SCHOOL_REQUEST_FAILED","The LMS School request could not be completed.");}
  if(lessonAttendanceResponse)return lessonAttendanceResponse;
  const isAdminDirectory=path==="/api/lms/schools/admin",profileMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/profile$/i.exec(path),adminMembershipMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/administrators$/i.exec(path),approvalMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/approval$/i.exec(path),invoiceMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/invoices$/i.exec(path),paymentMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/payments(?:\/([0-9a-f-]{36})\/receipt)?$/i.exec(path),paymentActionMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/payments\/(initialize|verify)$/i.exec(path),peopleMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/(students|staff)$/i.exec(path),attendanceMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/attendance$/i.exec(path),assessmentMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/(assessments|results)$/i.exec(path),feeMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/fee-structures$/i.exec(path),academicMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/(academic-years|terms|classes|subjects)$/i.exec(path),match=/^\/api\/lms\/schools(?:\/([0-9a-f-]{36}))?(?:\/(payment-methods)(?:\/([0-9a-f-]{36}))?|\/(activation))?$/.exec(path);
  if(!match&&!isAdminDirectory&&!profileMatch&&!adminMembershipMatch&&!approvalMatch&&!academicMatch&&!feeMatch&&!peopleMatch&&!attendanceMatch&&!invoiceMatch&&!paymentMatch&&!paymentActionMatch&&!assessmentMatch)return fail(404,"NOT_FOUND","The LMS school route was not found.");
  const schoolId=match?.[1]||null, isPaymentMethods=Boolean(match?.[2]), paymentMethodId=match?.[3]||null, isActivation=Boolean(match?.[4]);
  try{
   if(attendanceMatch){
    if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Attendance supports GET and POST.");
    const tenantId=attendanceMatch[1];
    if(!UUID.test(tenantId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","Attendance becomes available after Barkalmo activates the school.");
    const writers=["owner","school_admin","principal","teacher"];
    if(req.method==="POST"&&!writers.includes(membership.role))return fail(403,"SCHOOL_ATTENDANCE_REQUIRED","Your school role cannot mark attendance.");
    if(req.method==="GET"){
     const date=text(req.query?.date||req.urlSearchParams?.get?.("date"));
     if(date&&!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))return fail(400,"INVALID_ATTENDANCE_DATE","Date must use YYYY-MM-DD format.");
     const result=await pool.query("select a.id,a.student_id,a.class_id,a.attendance_date,a.status,a.notes,a.marked_by,a.created_at,s.admission_number,s.first_name,s.last_name from lms_school_private.school_attendance a join lms_school_private.school_students s on s.id=a.student_id and s.school_id=a.school_id where a.school_id=$1 and ($2::date is null or a.attendance_date=$2::date) order by a.attendance_date desc,s.last_name,s.first_name limit 2000",[tenantId,date||null]);
     return reply(200,{attendance:result.rows});
    }
    const b=req.body||{},studentId=text(b.student_id),attendanceDate=text(b.attendance_date),status=text(b.status).toLowerCase(),notes=text(b.notes);
    if(!UUID.test(studentId)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(attendanceDate)||!Number.isFinite(Date.parse(attendanceDate+"T00:00:00Z"))||new Date(attendanceDate+"T00:00:00Z").toISOString().slice(0,10)!==attendanceDate||!["present","absent","late","excused"].includes(status)||notes.length>500)return fail(400,"INVALID_ATTENDANCE_RECORD","Provide a valid student, date, status and notes (maximum 500 characters).");
    const student=await pool.query("select id,class_id,status from lms_school_private.school_students where id=$1 and school_id=$2",[studentId,tenantId]);
    if(!student.rows?.[0]||student.rows[0].status!=="active")return fail(400,"STUDENT_NOT_ACTIVE_IN_SCHOOL","The student must be active and belong to this school.");
    const classId=student.rows[0].class_id;
    const client=await pool.connect();let saved;
    try{
     await client.query("begin");
     const result=await client.query("insert into lms_school_private.school_attendance(school_id,student_id,class_id,attendance_date,status,notes,marked_by) values($1,$2,$3,$4,$5,$6,$7) on conflict(school_id,student_id,attendance_date) do update set class_id=excluded.class_id,status=excluded.status,notes=excluded.notes,marked_by=excluded.marked_by returning id,student_id,class_id,attendance_date,status,notes,marked_by,created_at",[tenantId,studentId,classId,attendanceDate,status,notes||null,accountId]);
     saved=result.rows?.[0];
     await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.attendance.marked','school_attendance',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({student_id:studentId,attendance_date:attendanceDate,status})]);
     await client.query("commit");
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
    return reply(200,{ok:true,attendance:saved});
   }
   if(isAdminDirectory){
    if(req.method!=="GET")return fail(405,"METHOD_NOT_ALLOWED","The Super Admin school directory is read-only.");
    if(typeof resolveAccess!=="function")return fail(503,"LMS_ADMIN_AUTH_UNAVAILABLE","Central administrator authorization is unavailable.");
    const access=await resolveAccess({accountId});
    const roles=Array.isArray(access?.roles)?access.roles.map(role=>role?.key):[];
    if(!roles.includes("super-admin")||!access?.capabilities?.includes("admin:dashboard:read"))return fail(403,"SUPER_ADMIN_REQUIRED","Only an authorized Super Admin can view all school registrations.");
    const result=await pool.query("select id,slug,name,legal_name,registration_number,school_type,curriculum,county,town,address,phone,email,website,owner_email,ecosystem_account_id,status,management_agreement_reference,management_agreement_reviewed_by,management_agreement_reviewed_at,activated_by,activated_at,created_at,updated_at from lms_school_private.schools order by case status when 'pending' then 0 when 'active' then 1 when 'suspended' then 2 else 3 end,created_at desc limit 500");
    const schools=await Promise.all(result.rows.map(async school=>({...school,readiness:await getApprovalReadiness(pool,school.id)})));
    return reply(200,{schools});
   }
   if(profileMatch){
    const tenantId=profileMatch[1];
    if(!UUID.test(tenantId)||!["GET","PATCH"].includes(req.method))return fail(405,"SCHOOL_PROFILE_METHOD_NOT_ALLOWED","School profile supports GET and PATCH.");
    const access=await pool.query("select s.id,s.slug,s.name,s.legal_name,s.registration_number,s.school_type,s.curriculum,s.county,s.town,s.address,s.phone,s.email,s.website,s.owner_email,s.status as school_status,m.role,m.status as membership_status from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.role!=="owner")return fail(403,"SCHOOL_OWNER_REQUIRED","Only the registered school owner can edit institution identity details.");
    if(req.method==="GET")return reply(200,{school:{...membership,status:membership.school_status},readiness:await getApprovalReadiness(pool,tenantId)});
    if(membership.school_status!=="pending")return fail(409,"SCHOOL_PROFILE_LOCKED","Institution identity details are locked after activation; contact Barkalmo Super Admin for an audited correction.");
    const b=req.body||{},name=text(b.name),legalName=text(b.legal_name),registrationNumber=text(b.registration_number),schoolType=text(b.school_type),curriculum=text(b.curriculum)||"Kenya CBC",county=text(b.county),town=text(b.town),address=text(b.address),phone=text(b.phone),email=text(b.email).toLowerCase(),website=text(b.website);
    if(name.length<2||name.length>180||legalName.length>180||registrationNumber.length>100||(!legalName&&!registrationNumber)||!["primary","secondary","mixed","tertiary","international","other"].includes(schoolType)||curriculum.length>120||county.length<2||county.length>100||town.length<2||town.length>100||address.length<4||address.length>500||phone.length<7||phone.length>40||!EMAIL.test(email)||email.length>254||website.length>255||website&&!/^https?:\/\//i.test(website))return fail(400,"INVALID_SCHOOL_PROFILE","Provide a valid institution name, legal name or registration number, institution type, county, town, address, phone and contact email.");
    const saved=await pool.query("update lms_school_private.schools set name=$2,legal_name=$3,registration_number=$4,school_type=$5,curriculum=$6,county=$7,town=$8,address=$9,phone=$10,email=$11,website=$12,updated_at=now() where id=$1 and status='pending' returning id,slug,name,legal_name,registration_number,school_type,curriculum,county,town,address,phone,email,website,owner_email,status,updated_at",[tenantId,name,legalName||null,registrationNumber||null,schoolType,curriculum,county,town,address,phone,email,website||null]);
    const school=saved.rows?.[0];if(!school)return fail(409,"SCHOOL_PROFILE_LOCKED","The school profile can only be edited while pending.");
    await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.profile.updated','school',$1,$3::jsonb)",[tenantId,accountId,JSON.stringify({fields:["name","legal_name","registration_number","school_type","curriculum","county","town","address","phone","email","website"]})]);
    return reply(200,{ok:true,school});
   }
   if(adminMembershipMatch){
    const adminSchoolId=adminMembershipMatch[1];
    if(!UUID.test(adminSchoolId)||!["GET","POST"].includes(req.method)||typeof resolveAccess!=="function")return fail(405,"SCHOOL_ADMINISTRATOR_METHOD_NOT_ALLOWED","School administrator management supports GET and POST.");
    const access=await resolveAccess({accountId});
    const roles=Array.isArray(access?.roles)?access.roles.map(role=>role?.key):[];
    if(!roles.includes("super-admin")||!access?.capabilities?.includes("admin:dashboard:read"))return fail(403,"SUPER_ADMIN_REQUIRED","Only an authorized Super Admin can manage school administrators.");
    const school=await pool.query("select id,status,ecosystem_account_id from lms_school_private.schools where id=$1",[adminSchoolId]);
    if(!school.rows?.[0])return fail(404,"SCHOOL_NOT_FOUND","The school registration was not found.");
    if(school.rows[0].status!=="pending")return fail(409,"SCHOOL_NOT_PENDING","Initial school administrator assignments are managed before activation.");
    if(req.method==="GET"){
     const admins=await pool.query("select m.user_id as account_id,a.email,a.display_name,m.role,m.status from lms_school_private.school_memberships m join identity_private.accounts a on a.id=m.user_id where m.school_id=$1 and m.status='active' and m.role in ('owner','school_admin','principal','registrar') order by case m.role when 'owner' then 0 when 'school_admin' then 1 when 'principal' then 2 else 3 end,a.email",[adminSchoolId]);
     return reply(200,{administrators:admins.rows});
    }
    const body=req.body||{},email=text(body.email).toLowerCase(),role=text(body.role),reason=text(body.reason);
    if(!EMAIL.test(email)||!["school_admin","principal","registrar"].includes(role)||reason.length<8||reason.length>500)return fail(400,"INVALID_SCHOOL_ADMINISTRATOR","Provide an active Barkalmo account email, an authorised school role and an audit reason.");
    const account=await pool.query("select id,email from identity_private.accounts where lower(email)=lower($1) and status='active' limit 1",[email]);
    if(!account.rows?.[0])return fail(404,"ACTIVE_ACCOUNT_NOT_FOUND","No active Barkalmo account uses that email.");
    if(account.rows[0].id===school.rows[0].ecosystem_account_id)return fail(409,"SCHOOL_OWNER_ROLE_LOCKED","The registered owner cannot be replaced by a delegated administrator assignment.");
    const saved=await pool.query("insert into lms_school_private.school_memberships(school_id,user_id,role,status) values($1,$2,$3,'active') on conflict(school_id,user_id) do update set role=excluded.role,status='active' where school_memberships.role<>'owner' returning id,user_id,role,status",[adminSchoolId,account.rows[0].id,role]);
    if(!saved.rows?.[0])return fail(409,"SCHOOL_OWNER_ROLE_LOCKED","An existing school owner membership cannot be reassigned as a delegated administrator.");
    await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.administrator.assigned','school_membership',$3,$4::jsonb)",[adminSchoolId,accountId,saved.rows?.[0]?.id,JSON.stringify({administrator_account_id:account.rows[0].id,email:account.rows[0].email,role,reason})]);
    return reply(201,{ok:true,administrator:saved.rows?.[0]});
   }
   if(approvalMatch){
    if(req.method!=="PATCH")return fail(405,"METHOD_NOT_ALLOWED","School agreement review uses PATCH.");
    const approvalSchoolId=approvalMatch[1];
    if(!UUID.test(approvalSchoolId)||typeof resolveAccess!=="function")return fail(503,"LMS_ADMIN_AUTH_UNAVAILABLE","Central administrator authorization is unavailable.");
    const access=await resolveAccess({accountId});
    const roles=Array.isArray(access?.roles)?access.roles.map(role=>role?.key):[];
    if(!roles.includes("super-admin")||!access?.capabilities?.includes("admin:dashboard:read"))return fail(403,"SUPER_ADMIN_REQUIRED","Only an authorized Super Admin can review school agreements.");
    const body=req.body||{},reference=text(body.agreement_reference),reason=text(body.reason);
    if(reference.length<4||reference.length>180||body.confirm_agreement_review!==true||reason.length<8||reason.length>500)return fail(400,"INVALID_AGREEMENT_REVIEW","Provide the signed agreement reference, explicitly confirm review, and record an audit reason.");
    const client=await pool.connect();let school;
    try{
     await client.query("begin");
     const current=await client.query("select id,status from lms_school_private.schools where id=$1 for update",[approvalSchoolId]);
     if(!current.rows?.[0]){await client.query("rollback");return fail(404,"SCHOOL_NOT_FOUND","The school registration was not found.");}
     if(current.rows[0].status!=="pending"){await client.query("rollback");return fail(409,"SCHOOL_NOT_PENDING","Only a pending school can have its initial approval agreement reviewed.");}
     const saved=await client.query("update lms_school_private.schools set management_agreement_reference=$2,management_agreement_reviewed_by=$3,management_agreement_reviewed_at=now(),updated_at=now() where id=$1 returning id,name,management_agreement_reference,management_agreement_reviewed_by,management_agreement_reviewed_at",[approvalSchoolId,reference,accountId]);
     school=saved.rows?.[0];
     await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.management_agreement.reviewed','school',$1,$3::jsonb)",[approvalSchoolId,accountId,JSON.stringify({agreement_reference:reference,reason})]);
     await client.query("commit");
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
    return reply(200,{ok:true,school,readiness:await getApprovalReadiness(pool,approvalSchoolId)});
   }
   if(isActivation){
    if(req.method!=="PATCH")return fail(405,"METHOD_NOT_ALLOWED","School activation uses PATCH.");
    if(!UUID.test(schoolId||"")||typeof resolveAccess!=="function")return fail(503,"LMS_ADMIN_AUTH_UNAVAILABLE","Central administrator authorization is unavailable.");
    const access=await resolveAccess({accountId});
    const roles=Array.isArray(access?.roles)?access.roles.map(role=>role?.key):[];
    if(!roles.includes("super-admin")||!access?.capabilities?.includes("admin:dashboard:read"))return fail(403,"SUPER_ADMIN_REQUIRED","Only an authorized Super Admin can approve, suspend or reject a school.");
    const body=req.body||{},status=text(body.status),reason=text(body.reason);
    if(!["active","suspended","rejected"].includes(status)||reason.length<8||reason.length>500)return fail(400,"INVALID_SCHOOL_DECISION","Choose active, suspended or rejected and provide an audit reason of 8 to 500 characters.");
    const client=await pool.connect();let updated;
    try{
     await client.query("begin");
     const current=await client.query("select id,status from lms_school_private.schools where id=$1 for update",[schoolId]);
     if(!current.rows?.[0]){await client.query("rollback");return fail(404,"SCHOOL_NOT_FOUND","The school registration was not found.");}
     if(status==="active"){
      if(current.rows[0].status!=="pending"){await client.query("rollback");return fail(409,"SCHOOL_NOT_PENDING","Only a pending school can be activated through initial approval.");}
      const readiness=await getApprovalReadiness(client,schoolId);
      if(!readiness?.ready_to_activate){await client.query("rollback");return reply(409,{error:{code:"SCHOOL_APPROVAL_NOT_READY",message:"The school cannot be activated until all six approval areas are complete."},readiness});}
     }
     const result=await client.query("update lms_school_private.schools set status=$2,activated_by=$3,activated_at=case when $2='active' then now() else activated_at end,updated_at=now() where id=$1 returning id,name,status,activated_by,activated_at,updated_at",[schoolId,status,accountId]);
     updated=result.rows?.[0];
     await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,$3,'school',$1,$4::jsonb)",[schoolId,accountId,"school."+status,JSON.stringify({from_status:current.rows[0].status,to_status:status,reason})]);
     await client.query("commit");
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
    return reply(200,{ok:true,school:updated});
   }
   if(peopleMatch){
    if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Student and staff records support GET and POST.");
    const tenantId=peopleMatch[1],resource=peopleMatch[2].toLowerCase();
    if(!UUID.test(tenantId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","Student and staff administration becomes available after Barkalmo activates the school.");
    const writeRoles=["owner","school_admin","principal","registrar"];
    if(req.method==="POST"&&!writeRoles.includes(membership.role))return fail(403,"SCHOOL_PEOPLE_ADMIN_REQUIRED","Your school role cannot create student or staff records.");
    if(req.method==="GET"){
     const table=resource==="students"?"school_students":"school_staff";
     const columns=resource==="students"?"id,admission_number,first_name,last_name,other_names,date_of_birth,gender,class_id,guardian_name,guardian_email,guardian_phone,status,created_at,updated_at":"id,user_id,staff_number,first_name,last_name,email,phone,job_title,department,status,created_at";
     const result=await pool.query("select "+columns+" from lms_school_private."+table+" where school_id=$1 order by created_at desc limit 1000",[tenantId]);
     return reply(200,{[resource]:result.rows});
    }
    const b=req.body||{},firstName=text(b.first_name),lastName=text(b.last_name);
    if(firstName.length<1||firstName.length>100||lastName.length<1||lastName.length>100)return fail(400,"INVALID_PERSON_NAME","First and last names are required and must be 100 characters or fewer.");
    if(resource==="students"){
     const admissionNumber=text(b.admission_number),otherNames=text(b.other_names),classId=b.class_id||null,dob=b.date_of_birth||null,gender=text(b.gender)||null,guardianName=text(b.guardian_name),guardianEmail=text(b.guardian_email).toLowerCase(),guardianPhone=text(b.guardian_phone);
     if(admissionNumber.length<1||admissionNumber.length>80||otherNames.length>160||guardianName.length>180||guardianPhone.length>40||(guardianEmail&&!EMAIL.test(guardianEmail))||guardianEmail.length>254)return fail(400,"INVALID_STUDENT_RECORD","Provide a valid admission number and valid optional guardian details.");
     if(classId!==null&&!UUID.test(classId))return fail(400,"INVALID_STUDENT_CLASS","The class identifier is invalid.");
     if(dob!==null&&(typeof dob!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dob)))return fail(400,"INVALID_STUDENT_DATE","Date of birth must use YYYY-MM-DD format.");
     if(gender&&!["female","male","other","prefer_not_to_say"].includes(gender.toLowerCase()))return fail(400,"INVALID_STUDENT_GENDER","Choose a supported gender value.");
     if(classId){const cls=await pool.query("select id from lms_school_private.school_classes where id=$1 and school_id=$2 and active=true",[classId,tenantId]);if(!cls.rows?.[0])return fail(400,"STUDENT_CLASS_SCHOOL_MISMATCH","The selected class is not active in this school.");}
     const inserted=await pool.query("insert into lms_school_private.school_students(school_id,admission_number,first_name,last_name,other_names,date_of_birth,gender,class_id,guardian_name,guardian_email,guardian_phone) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id,admission_number,first_name,last_name,other_names,date_of_birth,gender,class_id,guardian_name,guardian_email,guardian_phone,status,created_at,updated_at",[tenantId,admissionNumber,firstName,lastName,otherNames||null,dob,gender?.toLowerCase()||null,classId,guardianName||null,guardianEmail||null,guardianPhone||null]);
     const saved=inserted.rows?.[0];
     await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.student.created','school_student',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({admission_number:admissionNumber,class_id:classId})]);
     return reply(201,{ok:true,student:saved});
    }
    const staffNumber=text(b.staff_number),email=text(b.email).toLowerCase(),phone=text(b.phone),jobTitle=text(b.job_title),department=text(b.department),userId=text(b.user_id);
    if(staffNumber.length>80||email.length>254||(email&&!EMAIL.test(email))||phone.length>40||jobTitle.length>160||department.length>120)return fail(400,"INVALID_STAFF_RECORD","One or more staff details are invalid.");
    if(userId&&!ACCOUNT_ID.test(userId))return fail(400,"INVALID_STAFF_ACCOUNT","The linked Barkalmo account identifier is invalid.");
    if(userId){const linked=await pool.query("select id from identity_private.accounts where id=$1 and status='active' limit 1",[userId]);if(!linked.rows?.[0])return fail(400,"STAFF_ACCOUNT_NOT_ACTIVE","A linked staff member must have an active central Barkalmo account.");}
    const inserted=await pool.query("insert into lms_school_private.school_staff(school_id,user_id,staff_number,first_name,last_name,email,phone,job_title,department) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id,user_id,staff_number,first_name,last_name,email,phone,job_title,department,status,created_at",[tenantId,userId||null,staffNumber||null,firstName,lastName,email||null,phone||null,jobTitle||null,department||null]);
    const saved=inserted.rows?.[0];
    await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.staff.created','school_staff',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({staff_number:staffNumber||null,user_linked:Boolean(userId)})]);
    return reply(201,{ok:true,staff_member:saved});
   }
  if(feeMatch){
    if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Fee structures support GET and POST.");
    const tenantId=feeMatch[1];
    if(!UUID.test(tenantId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","Fee management becomes available after Barkalmo activates the school.");
    if(req.method==="POST"&&!["owner","school_admin","principal","bursar"].includes(membership.role))return fail(403,"SCHOOL_FEE_ADMIN_REQUIRED","Your school role cannot change fee structures.");
    if(req.method==="GET"){
     const result=await pool.query("select id,name,class_id,academic_year_id,term_id,currency,amount,due_on,active,created_at from lms_school_private.school_fee_structures where school_id=$1 order by created_at desc limit 500",[tenantId]);
     return reply(200,{fee_structures:result.rows});
    }
    const b=req.body||{},name=text(b.name),classId=b.class_id||null,yearId=b.academic_year_id||null,termId=b.term_id||null,currency=text(b.currency||"KES").toUpperCase(),amount=typeof b.amount==="number"?b.amount:Number(b.amount),dueOn=b.due_on||null;
    if(name.length<2||name.length>180||!Number.isFinite(amount)||amount<0||amount>999999999999||Math.round(amount*100)!==amount*100||!/^[A-Z]{3}$/.test(currency))return fail(400,"INVALID_FEE_STRUCTURE","Provide a valid fee name, non-negative amount with at most two decimals, and ISO currency code.");
    if([classId,yearId,termId].some(id=>id!==null&&!UUID.test(id)))return fail(400,"INVALID_FEE_REFERENCE","Class, academic year and term identifiers must be valid.");
    if(dueOn!==null&&(typeof dueOn!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dueOn)))return fail(400,"INVALID_FEE_DUE_DATE","The due date must use YYYY-MM-DD format.");
    const refs=await pool.query("select ($2::uuid is null or exists(select 1 from lms_school_private.school_classes where id=$2 and school_id=$1)) as class_ok,($3::uuid is null or exists(select 1 from lms_school_private.school_academic_years where id=$3 and school_id=$1)) as year_ok,($4::uuid is null or exists(select 1 from lms_school_private.school_terms where id=$4 and school_id=$1)) as term_ok",[tenantId,classId,yearId,termId]);
    if(!refs.rows?.[0]?.class_ok||!refs.rows?.[0]?.year_ok||!refs.rows?.[0]?.term_ok)return fail(400,"FEE_REFERENCE_SCHOOL_MISMATCH","Every selected class, academic year and term must belong to this school.");
    if(yearId&&termId){
     const term=await pool.query("select academic_year_id from lms_school_private.school_terms where id=$1 and school_id=$2",[termId,tenantId]);
     if(term.rows?.[0]?.academic_year_id&&term.rows[0].academic_year_id!==yearId)return fail(400,"FEE_TERM_YEAR_MISMATCH","The selected term belongs to a different academic year.");
    }
    const inserted=await pool.query("insert into lms_school_private.school_fee_structures(school_id,name,class_id,academic_year_id,term_id,currency,amount,due_on,active) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id,name,class_id,academic_year_id,term_id,currency,amount,due_on,active,created_at",[tenantId,name,classId,yearId,termId,currency,amount,dueOn,b.active!==false]);
    const saved=inserted.rows?.[0];
    await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.fee_structure.created','school_fee_structure',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({name,amount,currency,class_id:classId,academic_year_id:yearId,term_id:termId})]);
    return reply(201,{ok:true,fee_structure:saved});
   }
   if(assessmentMatch){
    if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Assessments and results support GET and POST.");
    const tenantId=assessmentMatch[1],resource=assessmentMatch[2].toLowerCase();
    if(!UUID.test(tenantId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","Assessment and results management becomes available after Barkalmo activates the school.");
    const allowedRoles=["owner","school_admin","principal","teacher"];
    if(!allowedRoles.includes(membership.role))return fail(403,"SCHOOL_ASSESSMENT_ACCESS_REQUIRED","Your school role cannot access assessment records.");
    if(resource==="assessments"){
     if(req.method==="GET"){
      const result=await pool.query("select id,title,subject_id,class_id,assessment_type,max_score,due_on,created_by,created_at from lms_school_private.school_assessments where school_id=$1 order by created_at desc limit 1000",[tenantId]);
      return reply(200,{assessments:result.rows});
     }
     if(!["owner","school_admin","principal","teacher"].includes(membership.role))return fail(403,"SCHOOL_ASSESSMENT_ADMIN_REQUIRED","Your school role cannot create assessments.");
     const b=req.body||{},title=text(b.title),subjectId=b.subject_id||null,classId=b.class_id||null,type=text(b.assessment_type)||"assessment",maxScore=typeof b.max_score==="number"?b.max_score:Number(b.max_score??100),dueOn=b.due_on||null;
     if(title.length<2||title.length>180||type.length>80||!Number.isFinite(maxScore)||maxScore<=0||maxScore>100000000||Math.round(maxScore*100)!==maxScore*100)return fail(400,"INVALID_ASSESSMENT","Provide a title, assessment type and positive maximum score with at most two decimals.");
     if([subjectId,classId].some(id=>id!==null&&!UUID.test(id)))return fail(400,"INVALID_ASSESSMENT_REFERENCE","Subject and class identifiers must be valid UUIDs.");
     if(dueOn!==null&&(typeof dueOn!=="string"||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dueOn)))return fail(400,"INVALID_ASSESSMENT_DUE_DATE","The due date must use YYYY-MM-DD format.");
     const refs=await pool.query("select ($2::uuid is null or exists(select 1 from lms_school_private.school_subjects where id=$2 and school_id=$1)) as subject_ok,($3::uuid is null or exists(select 1 from lms_school_private.school_classes where id=$3 and school_id=$1)) as class_ok",[tenantId,subjectId,classId]);
     if(!refs.rows?.[0]?.subject_ok||!refs.rows?.[0]?.class_ok)return fail(400,"ASSESSMENT_REFERENCE_SCHOOL_MISMATCH","The selected subject and class must belong to this school.");
     const inserted=await pool.query("insert into lms_school_private.school_assessments(school_id,title,subject_id,class_id,assessment_type,max_score,due_on,created_by) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,title,subject_id,class_id,assessment_type,max_score,due_on,created_by,created_at",[tenantId,title,subjectId,classId,type,maxScore,dueOn,accountId]);
     const saved=inserted.rows?.[0];
     await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.assessment.created','school_assessment',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({title,subject_id:subjectId,class_id:classId,max_score:maxScore})]);
     return reply(201,{ok:true,assessment:saved});
    }
    if(req.method==="GET"){
     const assessmentId=text(req.query?.assessment_id||req.urlSearchParams?.get?.("assessment_id")),studentId=text(req.query?.student_id||req.urlSearchParams?.get?.("student_id"));
     if([assessmentId,studentId].some(id=>id&&!UUID.test(id)))return fail(400,"INVALID_RESULT_FILTER","Assessment and student filters must be valid UUIDs.");
     const result=await pool.query("select r.id,r.assessment_id,r.student_id,r.score,r.feedback,r.entered_by,r.created_at,a.title as assessment_title,a.max_score,s.admission_number,s.first_name,s.last_name from lms_school_private.school_results r join lms_school_private.school_assessments a on a.id=r.assessment_id and a.school_id=r.school_id join lms_school_private.school_students s on s.id=r.student_id and s.school_id=r.school_id where r.school_id=$1 and ($2::uuid is null or r.assessment_id=$2) and ($3::uuid is null or r.student_id=$3) order by r.created_at desc limit 2000",[tenantId,assessmentId||null,studentId||null]);
     return reply(200,{results:result.rows});
    }
    const b=req.body||{},assessmentId=text(b.assessment_id),studentId=text(b.student_id),score=typeof b.score==="number"?b.score:Number(b.score),feedback=text(b.feedback);
    if(!UUID.test(assessmentId)||!UUID.test(studentId)||!Number.isFinite(score)||score<0||score>100000000||Math.round(score*100)!==score*100||feedback.length>2000)return fail(400,"INVALID_RESULT","Provide valid assessment and student IDs, a non-negative score with at most two decimals, and feedback up to 2000 characters.");
    const refs=await pool.query("select a.max_score from lms_school_private.school_assessments a join lms_school_private.school_students s on s.school_id=a.school_id where a.id=$2 and a.school_id=$1 and s.id=$3 and s.status='active' and (a.class_id is null or a.class_id=s.class_id) limit 1",[tenantId,assessmentId,studentId]);
    const maxScore=refs.rows?.[0]?.max_score;
    if(maxScore===undefined)return fail(400,"RESULT_REFERENCE_SCHOOL_MISMATCH","The assessment and active student must belong to this school and the assessment class.");
    if(score>Number(maxScore))return fail(400,"RESULT_EXCEEDS_MAX_SCORE","The score cannot exceed the assessment maximum.");
    const client=await pool.connect();let saved;
    try{
     await client.query("begin");
     const upsert=await client.query("insert into lms_school_private.school_results(school_id,assessment_id,student_id,score,feedback,entered_by) values($1,$2,$3,$4,$5,$6) on conflict(school_id,assessment_id,student_id) do update set score=excluded.score,feedback=excluded.feedback,entered_by=excluded.entered_by,created_at=now() returning id,assessment_id,student_id,score,feedback,entered_by,created_at",[tenantId,assessmentId,studentId,score,feedback||null,accountId]);
     saved=upsert.rows?.[0];
     await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.result.recorded','school_result',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({assessment_id:assessmentId,student_id:studentId,score})]);
     await client.query("commit");
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
    return reply(200,{ok:true,result:saved});
   }
   if(academicMatch){
    if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Academic structure supports GET and POST.");
    const tenantId=academicMatch[1],resource=academicMatch[2].toLowerCase();
    if(!UUID.test(tenantId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    const membershipResult=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=membershipResult.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    const pendingOwnerSetup=membership.school_status==="pending"&&membership.role==="owner";
    if(membership.school_status!=="active"&&!pendingOwnerSetup)return fail(409,"SCHOOL_NOT_ACTIVE","Academic management is available to the school owner during pending setup; normal school operations require activation.");
    const writeRoles=pendingOwnerSetup?["owner"]:["owner","school_admin","principal","registrar"];
    if(!pendingOwnerSetup&&req.method==="POST"&&!writeRoles.includes(membership.role))return fail(403,"SCHOOL_ACADEMIC_ADMIN_REQUIRED","Your school role cannot change academic structure.");
    if(pendingOwnerSetup&&membership.role!=="owner")return fail(403,"SCHOOL_ACADEMIC_ADMIN_REQUIRED","Only the registered school owner can prepare academic structure before activation.");
    const definitions={
     "academic-years":{table:"school_academic_years",columns:["name","starts_on","ends_on","is_current"],select:"id,name,starts_on,ends_on,is_current,created_at",normalize:b=>[text(b.name),b.starts_on||null,b.ends_on||null,b.is_current===true]},
     "terms":{table:"school_terms",columns:["name","academic_year_id","starts_on","ends_on"],select:"id,name,academic_year_id,starts_on,ends_on,created_at",normalize:b=>[text(b.name),b.academic_year_id||null,b.starts_on||null,b.ends_on||null]},
     "classes":{table:"school_classes",columns:["name","level","stream","capacity","active"],select:"id,name,level,stream,capacity,active,created_at",normalize:b=>[text(b.name),text(b.level)||null,text(b.stream)||null,b.capacity==null?null:Number(b.capacity),b.active!==false]},
     "subjects":{table:"school_subjects",columns:["code","name","level","category","active"],select:"id,code,name,level,category,active,created_at",normalize:b=>[text(b.code)||null,text(b.name),text(b.level)||null,text(b.category)||null,b.active!==false]}
    };
    const definition=definitions[resource];
    if(req.method==="GET"){
     const result=await pool.query("select "+definition.select+" from lms_school_private."+definition.table+" where school_id=$1 order by created_at desc limit 500",[tenantId]);
     return reply(200,{[resource.replace(/-/g,"_")]:result.rows});
    }
    const values=definition.normalize(req.body||{});
    const nameIndex=resource==="subjects"?1:0;
    if(!values[nameIndex]||values[nameIndex].length>180)return fail(400,"INVALID_ACADEMIC_RECORD","A valid name is required.");
    if(resource==="classes"&&values[3]!==null&&(!Number.isInteger(values[3])||values[3]<0||values[3]>5000))return fail(400,"INVALID_CLASS_CAPACITY","Class capacity must be a whole number from 0 to 5000.");
    if(["academic-years","terms"].includes(resource)&&[values[resource==="terms"?2:1],values[resource==="terms"?3:2]].some(v=>v!==null&&!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)))return fail(400,"INVALID_ACADEMIC_DATE","Dates must use YYYY-MM-DD format.");
    const columns=definition.columns,placeholders=columns.map((_,i)=>"$"+(i+2));
    const result=await pool.query("insert into lms_school_private."+definition.table+"(school_id,"+columns.join(",")+") values($1,"+placeholders.join(",")+") returning "+definition.select,[tenantId,...values]);
    const saved=result.rows?.[0];
    await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,$3,$4,$5,$6::jsonb)",[tenantId,accountId,"school.academic."+resource+".created",definition.table,saved?.id,JSON.stringify({name:values[nameIndex]})]);
    return reply(201,{ok:true,[resource.replace(/-/g,"_").replace(/s$/,"")]:saved});
   }
   if(invoiceMatch||paymentMatch||paymentActionMatch){
    const tenantId=(invoiceMatch||paymentMatch||paymentActionMatch)[1],isInvoice=Boolean(invoiceMatch),isPayment=Boolean(paymentMatch),isAction=Boolean(paymentActionMatch),paymentId=paymentMatch?.[2]||null,action=paymentActionMatch?.[2]||null;
    if(!UUID.test(tenantId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[tenantId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","Invoices and payment collection become available after Barkalmo activates the school.");
    const writers=["owner","school_admin","bursar"],readers=["owner","school_admin","principal","bursar","auditor"];
    if(isInvoice){
     if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Invoices support GET and POST.");
     if(req.method==="GET"){
      if(!readers.includes(membership.role))return fail(403,"SCHOOL_INVOICE_ACCESS_REQUIRED","Your school role cannot read invoices.");
      const result=await pool.query("select i.id,i.student_id,i.fee_structure_id,i.invoice_number,i.amount,i.balance,i.currency,i.due_on,i.status,i.created_at,s.admission_number,s.first_name,s.last_name from lms_school_private.school_invoices i join lms_school_private.school_students s on s.id=i.student_id and s.school_id=i.school_id where i.school_id=$1 order by i.created_at desc limit 2000",[tenantId]);
      return reply(200,{invoices:result.rows});
     }
     if(!writers.includes(membership.role))return fail(403,"SCHOOL_INVOICE_CREATE_REQUIRED","Only the school owner, administrator or bursar can create invoices.");
     const b=req.body||{},studentId=text(b.student_id),feeId=text(b.fee_structure_id)||null,invoiceNumber=text(b.invoice_number),dueOn=b.due_on||null;
     let amount=typeof b.amount==="number"?b.amount:Number(b.amount),currency=text(b.currency||"KES").toUpperCase();
     if(!UUID.test(studentId)||feeId&&!UUID.test(feeId)||invoiceNumber.length<2||invoiceNumber.length>80||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100||!/^[A-Z]{3}$/.test(currency)||dueOn!==null&&(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dueOn)||!Number.isFinite(Date.parse(dueOn+"T00:00:00Z"))||new Date(dueOn+"T00:00:00Z").toISOString().slice(0,10)!==dueOn))return fail(400,"INVALID_INVOICE","Provide a valid student, invoice number, positive amount, currency and optional due date.");
     const student=await pool.query("select id,status,class_id from lms_school_private.school_students where id=$1 and school_id=$2",[studentId,tenantId]);
     if(!student.rows?.[0]||student.rows[0].status!=="active")return fail(400,"INVOICE_STUDENT_INVALID","The invoice student must be active and belong to this school.");
     if(feeId){
      const fee=await pool.query("select amount,currency,class_id from lms_school_private.school_fee_structures where id=$1 and school_id=$2",[feeId,tenantId]);
      if(!fee.rows?.[0])return fail(400,"INVOICE_FEE_STRUCTURE_MISMATCH","The fee structure must belong to this school.");
      if(Number(fee.rows[0].amount)!==amount||String(fee.rows[0].currency||"KES").toUpperCase()!==currency)return fail(400,"INVOICE_FEE_AMOUNT_MISMATCH","Invoice amount and currency must match the selected school fee structure.");
      if(fee.rows[0].class_id&&fee.rows[0].class_id!==student.rows[0].class_id)return fail(400,"INVOICE_FEE_CLASS_MISMATCH","The selected fee structure is not assigned to this student’s class.");
     }
     const client=await pool.connect();let saved;
     try{
      await client.query("begin");
      const inserted=await client.query("insert into lms_school_private.school_invoices(school_id,student_id,fee_structure_id,invoice_number,amount,balance,currency,due_on,status) values($1,$2,$3,$4,$5,$5,$6,$7,'unpaid') returning id,school_id,student_id,fee_structure_id,invoice_number,amount,balance,currency,due_on,status,created_at",[tenantId,studentId,feeId,invoiceNumber,amount,currency,dueOn]);
      saved=inserted.rows?.[0];
      await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.invoice.created','school_invoice',$3,$4::jsonb)",[tenantId,accountId,saved?.id,JSON.stringify({invoice_number:invoiceNumber,student_id:studentId,amount,currency})]);
      await client.query("commit");
     }catch(error){await client.query("rollback").catch(()=>{});if(error?.code==="23505")return fail(409,"INVOICE_NUMBER_EXISTS","This invoice number already exists in this school.");throw error;}finally{client.release();}
     return reply(201,{ok:true,invoice:saved});
    }
    if(isPayment&&paymentId){
     if(req.method!=="GET")return fail(405,"METHOD_NOT_ALLOWED","Receipts support GET only.");
     if(!readers.includes(membership.role))return fail(403,"SCHOOL_RECEIPT_ACCESS_REQUIRED","Your school role cannot read receipts.");
     const receipt=await pool.query("select p.id,p.invoice_id,p.student_id,p.amount,p.currency,p.method,p.reference,p.provider_reference,p.status,p.paid_at,p.created_at,i.invoice_number,s.admission_number,s.first_name,s.last_name from lms_school_private.school_payment_records p left join lms_school_private.school_invoices i on i.id=p.invoice_id and i.school_id=p.school_id left join lms_school_private.school_students s on s.id=p.student_id and s.school_id=p.school_id where p.school_id=$1 and p.id=$2",[tenantId,paymentId]);
     const row=receipt.rows?.[0];if(!row)return fail(404,"RECEIPT_NOT_FOUND","The receipt was not found in this school.");
     if(row.status!=="paid")return fail(409,"RECEIPT_NOT_READY","A receipt is available only after payment is verified.");
     return reply(200,{receipt:{...row,receipt_number:row.provider_reference||row.reference,issued_at:row.paid_at}});
    }
    if(isAction){
     if(req.method!=="POST")return fail(405,"METHOD_NOT_ALLOWED","Payment actions support POST only.");
     if(!writers.includes(membership.role))return fail(403,"SCHOOL_PAYMENT_ACCESS_REQUIRED","Only the school owner, administrator or bursar can manage fee collection.");
     const b=req.body||{};
     if(action==="initialize"){
      const invoiceId=text(b.invoice_id),methodId=text(b.payment_method_id),payerEmail=text(b.payer_email).toLowerCase(),amount=typeof b.amount==="number"?b.amount:Number(b.amount);
      if(!UUID.test(invoiceId)||!UUID.test(methodId)||!EMAIL.test(payerEmail)||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)return fail(400,"INVALID_PAYMENT_REQUEST","Provide a valid invoice, payment method, payer email and amount to two decimal places.");
      const invoice=await pool.query("select i.*,s.guardian_email from lms_school_private.school_invoices i join lms_school_private.school_students s on s.id=i.student_id and s.school_id=i.school_id where i.id=$1 and i.school_id=$2",[invoiceId,tenantId]);
      const inv=invoice.rows?.[0];if(!inv||!["unpaid","partial"].includes(inv.status)||amount>Number(inv.balance))return fail(400,"INVOICE_NOT_PAYABLE","The invoice is unavailable or the payment exceeds its outstanding balance.");
      if(String(inv.currency||"KES").toUpperCase()!=="KES")return fail(400,"PAYMENT_CURRENCY_UNSUPPORTED","Online Paystack school collection currently supports KES invoices only.");
      if(!inv.guardian_email||String(inv.guardian_email).toLowerCase()!==payerEmail)return fail(403,"PAYER_EMAIL_MISMATCH","Payer email must match the guardian email registered for this student.");
      const methodResult=await pool.query("select * from lms_school_private.school_payment_methods where school_id=$1 and id=$2 and enabled=true",[tenantId,methodId]);
      const method=methodResult.rows?.[0];if(!method||method.method_code!=="online_provider")return fail(400,"ONLINE_METHOD_REQUIRED","Choose an enabled online payment method belonging to this school.");
      const secret=getPaystackSecret(method),paymentRef="LMS-"+randomUUID();
      const client=await pool.connect();let pending;
      try{
       await client.query("begin");
       const inserted=await client.query("insert into lms_school_private.school_payment_records(school_id,invoice_id,student_id,amount,currency,method,payment_method_id,reference,status,provider_metadata) values($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9::jsonb) returning id,school_id,amount,currency,reference,status",[tenantId,invoiceId,inv.student_id,amount,inv.currency,method.display_name,method.id,paymentRef,JSON.stringify({provider:"paystack"})]);
       pending=inserted.rows?.[0];
       await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.payment.initialized','school_payment_record',$3,$4::jsonb)",[tenantId,accountId,pending.id,JSON.stringify({invoice_id:invoiceId,amount,currency:inv.currency,method_id:methodId})]);
       await client.query("commit");
      }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
      try{
       const apiOrigin=String(env.VITE_BARKALMO_API_URL||"").trim(),appOrigin=String(env.BARKALMO_PUBLIC_APP_URL||"").trim();
       if(!apiOrigin||!appOrigin)throw new Error("Public API and app origins must be configured before online school payments can start.");
       const apiUrl=new URL(apiOrigin),appUrl=new URL(appOrigin);
       if(apiUrl.protocol!=="https:"||appUrl.protocol!=="https:")throw new Error("School payment callback origins must use HTTPS.");
       const callback=new URL(appUrl);callback.searchParams.set("school_payment","1");callback.searchParams.set("school_id",tenantId);callback.searchParams.set("payment_id",pending.id);
       const webhook=new URL("/api/webhooks/lms-schools/paystack/"+tenantId+"/"+method.id,apiUrl);
       const response=await fetchImpl("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({email:payerEmail,amount:Math.round(amount*100),currency:inv.currency,callback_url:callback.toString(),metadata:{school_id:tenantId,payment_id:pending.id,invoice_id:invoiceId,internal_reference:paymentRef,webhook_url:webhook.toString()}}),signal:AbortSignal.timeout(15000)});
       const payload=await response.json().catch(()=>({}));
       if(!response.ok||payload.status!==true||!payload.data?.authorization_url||!payload.data?.reference)throw new Error("The school's Paystack account could not initialize this payment.");
       const updated=await pool.query("update lms_school_private.school_payment_records set provider_reference=$3,provider_metadata=$4::jsonb where school_id=$1 and id=$2 returning id",[tenantId,pending.id,payload.data.reference,JSON.stringify({provider:"paystack",access_code:payload.data.access_code||null,webhook_url:webhook.toString()})]);
       if(!updated.rows?.[0])throw new Error("Pending school payment could not be updated after provider initialization.");
       return reply(201,{ok:true,payment_id:pending.id,reference:payload.data.reference,authorization_url:payload.data.authorization_url,amount,currency:inv.currency,webhook_url:webhook.toString()});
      }catch(error){
       await pool.query("update lms_school_private.school_payment_records set status='failed',provider_metadata=$3::jsonb where school_id=$1 and id=$2",[tenantId,pending.id,JSON.stringify({provider:"paystack",failure:"initialization_failed"})]);
       console.error("LMS school Paystack initialization failed",{code:error?.code||"PAYMENT_INITIALIZATION_FAILED"});
       return fail(503,"PAYMENT_INITIALIZATION_FAILED","The school's online payment could not be initialized. Check its provider credentials and callback configuration.");
      }
     }
     if(action==="verify"){
      const paymentId=text(b.payment_id);if(!UUID.test(paymentId))return fail(400,"INVALID_PAYMENT_ID","A valid payment ID is required.");
      const payment=await pool.query("select * from lms_school_private.school_payment_records where school_id=$1 and id=$2",[tenantId,paymentId]);
      const row=payment.rows?.[0];if(!row)return fail(404,"PAYMENT_NOT_FOUND","The payment was not found in this school.");
      if(row.status==="paid")return reply(200,{ok:true,already_confirmed:true,payment_id:row.id});
      if(row.status!=="pending"||!row.provider_reference)return fail(409,"PAYMENT_NOT_PENDING","This payment has no pending provider transaction.");
      const methodResult=await pool.query("select * from lms_school_private.school_payment_methods where school_id=$1 and id=$2",[tenantId,row.payment_method_id]);
      const method=methodResult.rows?.[0];if(!method)return fail(404,"PAYMENT_METHOD_NOT_FOUND","The payment method was not found.");
      const secret=getPaystackSecret(method),verified=await verifyPaystack({secret,reference:row.provider_reference});
      if(verified.currency!==row.currency||verified.amount!==Math.round(Number(row.amount)*100)||String(verified.metadata?.school_id)!==tenantId||String(verified.metadata?.payment_id)!==row.id||verified.reference!==row.provider_reference)return fail(400,"PAYMENT_VERIFICATION_MISMATCH","The provider's verified amount, currency or school payment identity does not match.");
      const settlement=await settleSchoolPayment({schoolId:tenantId,paymentId:row.id,providerReference:verified.reference,providerMetadata:{provider:"paystack",channel:verified.channel||null},actorId:accountId});
      return reply(200,{ok:true,settlement,payment_id:row.id,amount:Number(row.amount),currency:row.currency});
     }
    }
    if(isPayment){
     if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","Payments support GET and POST.");
     if(req.method==="GET"){
      if(!readers.includes(membership.role))return fail(403,"SCHOOL_PAYMENT_READ_REQUIRED","Your school role cannot read payment records.");
      const result=await pool.query("select p.id,p.invoice_id,p.student_id,p.amount,p.currency,p.method,p.reference,p.provider_reference,p.status,p.paid_at,p.created_at,i.invoice_number,s.admission_number,s.first_name,s.last_name from lms_school_private.school_payment_records p left join lms_school_private.school_invoices i on i.id=p.invoice_id and i.school_id=p.school_id left join lms_school_private.school_students s on s.id=p.student_id and s.school_id=p.school_id where p.school_id=$1 order by p.created_at desc limit 2000",[tenantId]);
      return reply(200,{payments:result.rows});
     }
     if(!writers.includes(membership.role))return fail(403,"SCHOOL_PAYMENT_RECORD_REQUIRED","Only the school owner, administrator or bursar can record manual collections.");
     const invoiceId=text(req.body?.invoice_id),methodId=text(req.body?.payment_method_id),amount=typeof req.body?.amount==="number"?req.body.amount:Number(req.body?.amount),reference=text(req.body?.reference)||"MAN-"+randomUUID();
     if(!UUID.test(invoiceId)||!UUID.test(methodId)||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100||reference.length>160)return fail(400,"INVALID_MANUAL_PAYMENT","Provide a valid invoice, manual payment method, amount and receipt reference.");
     const client=await pool.connect();let saved;
     try{
      await client.query("begin");
      const inv=await client.query("select * from lms_school_private.school_invoices where id=$1 and school_id=$2 for update",[invoiceId,tenantId]);
      const invoiceRow=inv.rows?.[0];if(!invoiceRow||!["unpaid","partial"].includes(invoiceRow.status)||amount>Number(invoiceRow.balance)){await client.query("rollback");return fail(400,"INVOICE_NOT_PAYABLE","The invoice is unavailable or the payment exceeds its outstanding balance.");}
      const methodResult=await client.query("select id,method_code,display_name,currency from lms_school_private.school_payment_methods where school_id=$1 and id=$2 and enabled=true",[tenantId,methodId]);
      const method=methodResult.rows?.[0];if(!method||method.method_code==="online_provider"){await client.query("rollback");return fail(400,"MANUAL_METHOD_REQUIRED","Choose an enabled manual payment method belonging to this school.");}
      const inserted=await client.query("insert into lms_school_private.school_payment_records(school_id,invoice_id,student_id,amount,currency,method,payment_method_id,reference,status,provider_metadata) values($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9::jsonb) returning id,school_id,invoice_id,student_id,amount,currency,method,reference,status",[tenantId,invoiceId,invoiceRow.student_id,amount,invoiceRow.currency||method.currency,method.display_name,method.id,reference,JSON.stringify({channel:"manual",recorded_by:accountId})]);
      saved=inserted.rows?.[0];
      const settled=await client.query("select lms_school_private.confirm_school_payment($1,$2,null,$3::jsonb) as result",[tenantId,saved.id,JSON.stringify({channel:"manual",recorded_by:accountId})]);
      await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.payment.recorded','school_payment_record',$3,$4::jsonb)",[tenantId,accountId,saved.id,JSON.stringify({invoice_id:invoiceId,amount,currency:invoiceRow.currency,reference})]);
      await client.query("commit");
      return reply(201,{ok:true,payment:{...saved,status:"paid"},settlement:settled.rows?.[0]?.result||{}});
     }catch(error){await client.query("rollback").catch(()=>{});if(error?.code==="23505")return fail(409,"PAYMENT_REFERENCE_EXISTS","This payment reference has already been recorded.");throw error;}finally{client.release();}
    }
   }
   if(isPaymentMethods){
    if(!schoolId||!UUID.test(schoolId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    if(paymentMethodId&&!UUID.test(paymentMethodId))return fail(400,"INVALID_PAYMENT_METHOD_ID","The payment method identifier is invalid.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[schoolId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","School payment settings become available after Barkalmo activates the school.");
    if(req.method==="GET"? !["owner","school_admin","bursar","auditor"].includes(membership.role):!["owner","school_admin","bursar"].includes(membership.role))return fail(403,"SCHOOL_PAYMENT_ADMIN_REQUIRED","Your school role cannot perform this payment-method operation.");
    if(req.method==="GET"&&!paymentMethodId){
     const result=await pool.query("select id,school_id,method_code,display_name,account_name,account_reference,currency,instructions,enabled,public_config,(credentials_ciphertext is not null) as has_credentials,created_at,updated_at from lms_school_private.school_payment_methods where school_id=$1 order by created_at desc",[schoolId]);
     return reply(200,{payment_methods:result.rows});
    }
    if(req.method==="POST"&&!paymentMethodId){
     const b=req.body||{},methodCode=text(b.method_code),displayName=text(b.display_name),accountName=text(b.account_name),accountReference=text(b.account_reference),currency=text(b.currency||"KES").toUpperCase(),instructions=text(b.instructions);
     const allowed=["mpesa_paybill","mpesa_till","bank_transfer","cash","cheque","online_provider","other"];
     if(!allowed.includes(methodCode)||displayName.length<2||displayName.length>100||accountName.length>160||accountReference.length>120||instructions.length>1000||!/^[A-Z]{3}$/.test(currency)||Object.hasOwn(b,"enabled")&&typeof b.enabled!=="boolean")return fail(400,"INVALID_PAYMENT_METHOD","Provide a supported method, display name, valid account details and a boolean enabled flag.");
     const {credentials,...publicBody}=b;
     if(hasSensitiveField(publicBody))return fail(400,"INVALID_PAYMENT_METHOD","Sensitive values must be supplied only through the encrypted credentials field.");
     let sealed=null;const paymentMethodId=idFactory();
     if(credentials!==undefined){if(!credentialVault)return fail(503,"PAYMENT_CREDENTIAL_VAULT_UNAVAILABLE","School payment credentials are disabled until the server encryption key is configured.");if(!credentials||typeof credentials!=="object"||Array.isArray(credentials)||Object.keys(credentials).length>30||Object.values(credentials).some(v=>!(typeof v==="string"||typeof v==="number"||typeof v==="boolean")||String(v).length>2048)||JSON.stringify(credentials).length>8192)return fail(400,"INVALID_PROVIDER_CREDENTIALS","Provider credentials must be a small flat object of text or numeric values.");sealed=credentialVault.seal({schoolId,paymentMethodId,value:JSON.stringify(credentials)});}
     if(methodCode==="online_provider"&&(!credentials||String(credentials.provider||"").toLowerCase()!=="paystack"||typeof credentials.secret_key!=="string"||!/^sk_(test|live)_/.test(credentials.secret_key)))return fail(400,"ONLINE_PROVIDER_CREDENTIALS_REQUIRED","An online Paystack method requires the school's own valid test or live secret key.");
     const config=b.public_config&&typeof b.public_config==="object"&&!Array.isArray(b.public_config)?b.public_config:{};
     if(JSON.stringify(config).length>4000||hasSensitiveField(config))return fail(400,"INVALID_PUBLIC_PAYMENT_CONFIG","Public payment configuration is too large or contains a restricted field.");
     const client=await pool.connect();let saved;
     try{
      await client.query("begin");
      const inserted=await client.query("insert into lms_school_private.school_payment_methods(id,school_id,method_code,display_name,account_name,account_reference,currency,instructions,enabled,public_config,credentials_ciphertext,credentials_iv,credentials_tag,credentials_key_version,created_by,updated_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$15) returning id,school_id,method_code,display_name,account_name,account_reference,currency,instructions,enabled,public_config,created_at,updated_at",[paymentMethodId,schoolId,methodCode,displayName,accountName||null,accountReference,currency,instructions||null,b.enabled!==false,JSON.stringify(config),sealed?.ciphertext||null,sealed?.iv||null,sealed?.tag||null,sealed?.keyVersion||null,accountId]);
      saved=inserted.rows[0];
      await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.payment_method.created','school_payment_method',$3,$4::jsonb)",[schoolId,accountId,saved.id,JSON.stringify({method_code:methodCode,enabled:saved.enabled})]);
      await client.query("commit");
     }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
     return reply(201,{ok:true,payment_method:{...saved,has_credentials:Boolean(sealed)}});
    }
    if(req.method==="PATCH"&&paymentMethodId){
     const b=req.body||{},sets=[],values=[schoolId,paymentMethodId,accountId];
     const fields={display_name:["display_name",v=>typeof v==="string"&&v.trim().length>=2&&v.trim().length<=100?v.trim():null],account_name:["account_name",v=>typeof v==="string"&&v.trim().length<=160?v.trim()||null:null],account_reference:["account_reference",v=>typeof v==="string"&&v.trim().length<=120?v.trim():null],instructions:["instructions",v=>typeof v==="string"&&v.trim().length<=1000?v.trim()||null:null],enabled:["enabled",v=>typeof v==="boolean"?v:null]};
     for(const [key,[column,normalize]] of Object.entries(fields))if(Object.hasOwn(b,key)){const value=normalize(b[key]);if(value===null)return fail(400,"INVALID_PAYMENT_METHOD_FIELD","One or more payment method fields are invalid.");values.push(value);sets.push(column+"=$"+values.length);}
     if(Object.hasOwn(b,"public_config")){const config=b.public_config;if(!config||typeof config!=="object"||Array.isArray(config)||JSON.stringify(config).length>4000||hasSensitiveField(config))return fail(400,"INVALID_PUBLIC_PAYMENT_CONFIG","Public payment configuration is invalid or contains a restricted field.");values.push(JSON.stringify(config));sets.push("public_config=$"+values.length+"::jsonb");}
     if(Object.hasOwn(b,"credentials")){const credentials=b.credentials;if(!credentialVault)return fail(503,"PAYMENT_CREDENTIAL_VAULT_UNAVAILABLE","School payment credentials are disabled until the server encryption key is configured.");if(!credentials||typeof credentials!=="object"||Array.isArray(credentials)||Object.keys(credentials).length>30||Object.values(credentials).some(v=>!(typeof v==="string"||typeof v==="number"||typeof v==="boolean")||String(v).length>2048)||JSON.stringify(credentials).length>8192)return fail(400,"INVALID_PROVIDER_CREDENTIALS","Provider credentials must be a small flat object of text or numeric values.");const sealed=credentialVault.seal({schoolId,paymentMethodId,value:JSON.stringify(credentials)});for(const [column,value] of [["credentials_ciphertext",sealed.ciphertext],["credentials_iv",sealed.iv],["credentials_tag",sealed.tag],["credentials_key_version",sealed.keyVersion]]){values.push(value);sets.push(column+"=$"+values.length);}}
     if(!sets.length)return fail(400,"NO_PAYMENT_METHOD_CHANGES","Provide at least one supported payment method field.");
     sets.push("updated_by=$3","updated_at=now()");
     const result=await pool.query("update lms_school_private.school_payment_methods set "+sets.join(",")+" where school_id=$1 and id=$2 returning id,school_id,method_code,display_name,account_name,account_reference,currency,instructions,enabled,public_config,created_at,updated_at",values);
     if(!result.rows?.[0])return fail(404,"PAYMENT_METHOD_NOT_FOUND","The payment method was not found in this school.");
     await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.payment_method.updated','school_payment_method',$3,$4::jsonb)",[schoolId,accountId,paymentMethodId,JSON.stringify({fields:Object.keys(b).filter(k=>Object.hasOwn(fields,k)||k==="public_config")})]);
     return reply(200,{ok:true,payment_method:{...result.rows[0],has_credentials:Object.hasOwn(b,"credentials")?true:undefined}});
    }
    if(req.method==="DELETE"&&paymentMethodId){
     const result=await pool.query("update lms_school_private.school_payment_methods set enabled=false,updated_by=$3,updated_at=now() where school_id=$1 and id=$2 returning id",[schoolId,paymentMethodId,accountId]);
     if(!result.rows?.[0])return fail(404,"PAYMENT_METHOD_NOT_FOUND","The payment method was not found in this school.");
     await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.payment_method.disabled','school_payment_method',$3,'{}'::jsonb)",[schoolId,accountId,paymentMethodId]);
     return reply(200,{ok:true,disabled:true});
    }
    return fail(405,"METHOD_NOT_ALLOWED","This school payment method operation is not supported.");
   }
   if(req.method==="GET"&&!schoolId){
    const result=await pool.query("select s.id,s.slug,s.name,s.legal_name,s.school_type,s.curriculum,s.county,s.town,s.email,s.status,s.management_agreement_reference,s.created_at,m.role as membership_role from lms_school_private.school_memberships m join lms_school_private.schools s on s.id=m.school_id where m.user_id=$1 and m.status='active' order by s.name",[accountId]);
    return reply(200,{schools:result.rows});
   }
   if(req.method==="GET"&&schoolId){
    if(!UUID.test(schoolId))return fail(400,"INVALID_SCHOOL_ID","The school identifier is invalid.");
    const result=await pool.query("select s.id,s.slug,s.name,s.legal_name,s.registration_number,s.school_type,s.curriculum,s.county,s.town,s.address,s.phone,s.email,s.website,s.owner_email,s.ecosystem_account_id,s.status,s.management_agreement_reference,s.activated_at,m.role as membership_role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' and (s.status='active' or m.role='owner') limit 1",[schoolId,accountId]);
    if(!result.rows?.[0])return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    return reply(200,{school:result.rows[0]});
   }
   if(req.method==="POST"&&!schoolId){
    const body=req.body||{},name=text(body.name),email=text(body.email).toLowerCase(),schoolType=text(body.school_type)||"other",curriculum=text(body.curriculum)||"Kenya CBC";
    if(name.length<2||name.length>180||!EMAIL.test(email)||email.length>254)return fail(400,"INVALID_SCHOOL_REGISTRATION","Provide a school name and valid school contact email.");
    if(!["primary","secondary","mixed","tertiary","international","other"].includes(schoolType))return fail(400,"INVALID_SCHOOL_TYPE","Choose a supported school type.");
    for(const key of ["legal_name","registration_number","county","town","address","phone","website"])if(body[key]!=null&&(typeof body[key]!=="string"||body[key].trim().length>240))return fail(400,"INVALID_SCHOOL_FIELD","One or more school registration fields are invalid.");
    const owner=await pool.query("select id,email,display_name,status from identity_private.accounts where id=$1 and status='active' limit 1",[accountId]);
    if(!owner.rows?.[0])return fail(401,"ACCOUNT_NOT_ACTIVE","Your Barkalmo account is not active.");
    const client=await pool.connect();let school;
    try{
     await client.query("begin");
     const slug=slugify(name)+"-"+idFactory().slice(0,8);
     const inserted=await client.query("insert into lms_school_private.schools(slug,name,legal_name,registration_number,school_type,curriculum,county,town,address,phone,email,website,owner_email,ecosystem_account_id,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'pending') returning id,slug,name,school_type,curriculum,county,town,email,status,created_at",[slug,name,text(body.legal_name)||null,text(body.registration_number)||null,schoolType,curriculum,text(body.county)||null,text(body.town)||null,text(body.address)||null,text(body.phone)||null,email,text(body.website)||null,owner.rows[0].email,accountId]);
     school=inserted.rows[0];
     await client.query("insert into lms_school_private.school_memberships(school_id,user_id,role,status) values($1,$2,'owner','active')",[school.id,accountId]);
     await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.registered','school',$1,$3::jsonb)",[school.id,accountId,JSON.stringify({status:"pending",school_type:schoolType})]);
     await client.query("commit");
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
    return reply(201,{ok:true,school,notice:"Your school registration has been received. A Barkalmo administrator must review and activate it before school operations are enabled."});
   }
   return fail(405,"METHOD_NOT_ALLOWED","This LMS school operation is not supported.");
  }catch(error){
   if(error?.code==="42P01"||error?.code==="3F000")return fail(503,"LMS_CENTRAL_SCHEMA_NOT_READY","LMS School central storage is not yet available. Contact the Barkalmo administrator.");
   console.error("LMS central tenant dispatch failed",{code:error?.code||"LMS_TENANT_FAILURE"});
   return fail(500,"LMS_SCHOOL_REQUEST_FAILED","The LMS School request could not be completed.");
  }
 };
}
