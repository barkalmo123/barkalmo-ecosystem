import {randomUUID} from "node:crypto";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACCOUNT_ID=/^[A-Za-z0-9._:-]{3,128}$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text=value=>typeof value==="string"?value.trim():"";
const hasSensitiveField=value=>!!value&&typeof value==="object"&&Object.entries(value).some(([key,child])=>/secret|credential|password|token|api[_-]?key|consumer[_-]?key|passkey/i.test(key)||hasSensitiveField(child));
const slugify=value=>value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"school";
export function createLmsSchoolTenantDispatch({pool,idFactory=randomUUID,resolveAccess,credentialVault}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,req){
  if(route.id!=="lms-school-tenant-api")return fail(404,"NOT_FOUND","The LMS school route was not found.");
  const accountId=text(req.identity?.subject);
  if(!ACCOUNT_ID.test(accountId))return fail(401,"AUTHENTICATION_REQUIRED","Sign in with your Barkalmo account to access LMS School.");
  const path=req.pathname||"",isAdminDirectory=path==="/api/lms/schools/admin",peopleMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/(students|staff)$/i.exec(path),assessmentMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/(assessments|results)$/i.exec(path),feeMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/fee-structures$/i.exec(path),academicMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/(academic-years|terms|classes|subjects)$/i.exec(path),match=/^\/api\/lms\/schools(?:\/([0-9a-f-]{36}))?(?:\/(payment-methods)(?:\/([0-9a-f-]{36}))?|\/(activation))?$/.exec(path);
  if(!match&&!isAdminDirectory&&!academicMatch&&!feeMatch&&!peopleMatch&&!assessmentMatch)return fail(404,"NOT_FOUND","The LMS school route was not found.");
  const schoolId=match?.[1]||null, isPaymentMethods=Boolean(match?.[2]), paymentMethodId=match?.[3]||null, isActivation=Boolean(match?.[4]);
  try{
   if(isAdminDirectory){
    if(req.method!=="GET")return fail(405,"METHOD_NOT_ALLOWED","The Super Admin school directory is read-only.");
    if(typeof resolveAccess!=="function")return fail(503,"LMS_ADMIN_AUTH_UNAVAILABLE","Central administrator authorization is unavailable.");
    const access=await resolveAccess({accountId});
    const roles=Array.isArray(access?.roles)?access.roles.map(role=>role?.key):[];
    if(!roles.includes("super-admin")||!access?.capabilities?.includes("admin:dashboard:read"))return fail(403,"SUPER_ADMIN_REQUIRED","Only an authorized Super Admin can view all school registrations.");
    const result=await pool.query("select id,slug,name,legal_name,registration_number,school_type,curriculum,county,town,email,owner_email,status,management_agreement_reference,activated_by,activated_at,created_at,updated_at from lms_school_private.schools order by case status when 'pending' then 0 when 'active' then 1 when 'suspended' then 2 else 3 end,created_at desc limit 500");
    return reply(200,{schools:result.rows});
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
     const result=await client.query("update lms_school_private.schools set status=$2,activated_by=$3,activated_at=case when $2='active' then coalesce(activated_at,now()) else activated_at end,updated_at=now() where id=$1 returning id,name,status,activated_by,activated_at,updated_at",[schoolId,status,accountId]);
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
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","Academic management becomes available after Barkalmo activates the school.");
    const writeRoles=["owner","school_admin","principal","registrar"];
    if(req.method==="POST"&&!writeRoles.includes(membership.role))return fail(403,"SCHOOL_ACADEMIC_ADMIN_REQUIRED","Your school role cannot change academic structure.");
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
   if(isPaymentMethods){
    if(!schoolId||!UUID.test(schoolId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
    if(paymentMethodId&&!UUID.test(paymentMethodId))return fail(400,"INVALID_PAYMENT_METHOD_ID","The payment method identifier is invalid.");
    const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[schoolId,accountId]);
    const membership=access.rows?.[0];
    if(!membership)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
    if(membership.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","School payment settings become available after Barkalmo activates the school.");
    if(!["owner","school_admin","bursar"].includes(membership.role))return fail(403,"SCHOOL_PAYMENT_ADMIN_REQUIRED","Only the school owner, school administrator or bursar can manage payment methods.");
    if(req.method==="GET"&&!paymentMethodId){
     const result=await pool.query("select id,school_id,method_code,display_name,account_name,account_reference,currency,instructions,enabled,public_config,created_at,updated_at from lms_school_private.school_payment_methods where school_id=$1 order by created_at desc",[schoolId]);
     return reply(200,{payment_methods:result.rows});
    }
    if(req.method==="POST"&&!paymentMethodId){
     const b=req.body||{},methodCode=text(b.method_code),displayName=text(b.display_name),accountName=text(b.account_name),accountReference=text(b.account_reference),currency=text(b.currency||"KES").toUpperCase(),instructions=text(b.instructions);
     const allowed=["mpesa_paybill","mpesa_till","bank_transfer","cash","cheque","online_provider","other"];
     if(!allowed.includes(methodCode)||displayName.length<2||displayName.length>100||accountName.length>160||accountReference.length>120||instructions.length>1000||!/^[A-Z]{3}$/.test(currency))return fail(400,"INVALID_PAYMENT_METHOD","Provide a supported method, display name and valid account details.");
     const {credentials,...publicBody}=b;
     if(hasSensitiveField(publicBody))return fail(400,"INVALID_PAYMENT_METHOD","Sensitive values must be supplied only through the encrypted credentials field.");
     let sealed=null;const paymentMethodId=idFactory();
     if(credentials!==undefined){if(!credentialVault)return fail(503,"PAYMENT_CREDENTIAL_VAULT_UNAVAILABLE","School payment credentials are disabled until the server encryption key is configured.");if(!credentials||typeof credentials!=="object"||Array.isArray(credentials)||Object.keys(credentials).length>30||Object.values(credentials).some(v=>!(typeof v==="string"||typeof v==="number"||typeof v==="boolean")||String(v).length>2048)||JSON.stringify(credentials).length>8192)return fail(400,"INVALID_PROVIDER_CREDENTIALS","Provider credentials must be a small flat object of text or numeric values.");sealed=credentialVault.seal({schoolId,paymentMethodId,value:JSON.stringify(credentials)});}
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
     return reply(201,{ok:true,payment_method:saved});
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
     return reply(200,{ok:true,payment_method:result.rows[0]});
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
