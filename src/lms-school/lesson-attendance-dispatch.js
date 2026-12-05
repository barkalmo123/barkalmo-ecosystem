const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const text=value=>typeof value==="string"?value.trim():"";
const sensitive=value=>!!value&&typeof value==="object"&&Object.entries(value).some(([key,child])=>/secret|credential|password|token|api[_-]?key|consumer[_-]?key|passkey/i.test(key)||sensitive(child));
export async function dispatchLessonAttendance({pool,req,accountId,path}){
 const staffMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/staff-attendance$/i.exec(path);
 const lessonMatch=/^\/api\/lms\/schools\/([0-9a-f-]{36})\/lessons$/i.exec(path);
 if(!staffMatch&&!lessonMatch)return null;
 const isStaff=Boolean(staffMatch),schoolId=(staffMatch||lessonMatch)[1],resource=isStaff?"staff attendance":"lessons";
 if(!["GET","POST"].includes(req.method))return fail(405,"METHOD_NOT_ALLOWED","School "+resource+" supports GET and POST.");
 if(!UUID.test(schoolId))return fail(400,"INVALID_SCHOOL_ID","A valid school identifier is required.");
 const access=await pool.query("select s.status as school_status,m.status as membership_status,m.role from lms_school_private.schools s join lms_school_private.school_memberships m on m.school_id=s.id where s.id=$1 and m.user_id=$2 and m.status='active' limit 1",[schoolId,accountId]);
 const member=access.rows?.[0];
 if(!member)return fail(404,"SCHOOL_NOT_FOUND","The school was not found or your account is not an active member.");
 if(member.school_status!=="active")return fail(409,"SCHOOL_NOT_ACTIVE","School "+resource+" becomes available after Barkalmo activates the school.");
 const readers=["owner","school_admin","principal","teacher","auditor"],writers=isStaff?["owner","school_admin","principal"]:["owner","school_admin","principal","teacher"];
 if(req.method==="POST"&&!writers.includes(member.role))return fail(403,isStaff?"SCHOOL_STAFF_ATTENDANCE_REQUIRED":"SCHOOL_LESSON_ADMIN_REQUIRED","Your school role cannot create this record.");
 if(req.method==="GET"){
  const date=text(req.query?.date||req.urlSearchParams?.get?.("date"));
  if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return fail(400,"INVALID_RECORD_DATE","Date must use YYYY-MM-DD format.");
  if(!readers.includes(member.role))return fail(403,isStaff?"SCHOOL_STAFF_ATTENDANCE_READ_REQUIRED":"SCHOOL_LESSON_READ_REQUIRED","Your school role cannot view these records.");
  if(isStaff){
   const result=await pool.query("select a.id,a.staff_id,a.legacy_staff_user_id,a.attendance_date,a.status,a.notes,a.marked_by,a.created_at,s.staff_number,s.first_name,s.last_name from lms_school_private.school_staff_attendance a left join lms_school_private.school_staff s on s.id=a.staff_id and s.school_id=a.school_id where a.school_id=$1 and ($2::date is null or a.attendance_date=$2::date) order by a.attendance_date desc,s.last_name,s.first_name limit 2000",[schoolId,date||null]);
   return reply(200,{staff_attendance:result.rows});
  }
  const result=await pool.query("select l.id,l.teacher_staff_id,l.class_label,l.stream_label,l.subject_label,l.slot_label,l.source_metadata,l.created_at,l.updated_at,s.staff_number,s.first_name as teacher_first_name,s.last_name as teacher_last_name from lms_school_private.school_lessons l left join lms_school_private.school_staff s on s.id=l.teacher_staff_id and s.school_id=l.school_id where l.school_id=$1 order by l.class_label,l.stream_label,l.slot_label limit 2000",[schoolId]);
  return reply(200,{lessons:result.rows});
 }
 const body=req.body||{};
 if(isStaff){
  const staffId=text(body.staff_id),date=text(body.attendance_date),status=text(body.status).toLowerCase(),notes=text(body.notes);
  if(!UUID.test(staffId)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)||!Number.isFinite(Date.parse(date+"T00:00:00Z"))||new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date||!["present","absent","late","excused"].includes(status)||notes.length>500)return fail(400,"INVALID_STAFF_ATTENDANCE_RECORD","Provide a valid staff member, date, status and notes (maximum 500 characters).");
  const staff=await pool.query("select id,status from lms_school_private.school_staff where id=$1 and school_id=$2",[staffId,schoolId]);
  if(!staff.rows?.[0]||staff.rows[0].status!=="active")return fail(400,"STAFF_NOT_ACTIVE_IN_SCHOOL","The staff member must be active and belong to this school.");
  const client=await pool.connect();let saved;
  try{
   await client.query("begin");
   const result=await client.query("insert into lms_school_private.school_staff_attendance(school_id,staff_id,attendance_date,status,notes,marked_by) values($1,$2,$3,$4,$5,$6) on conflict (school_id,staff_id,attendance_date) where legacy_source_id is null do update set status=excluded.status,notes=excluded.notes,marked_by=excluded.marked_by returning id,staff_id,attendance_date,status,notes,marked_by,created_at",[schoolId,staffId,date,status,notes||null,accountId]);
   saved=result.rows?.[0];
   await client.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.staff_attendance.marked','school_staff_attendance',$3,$4::jsonb)",[schoolId,accountId,saved?.id,JSON.stringify({staff_id:staffId,attendance_date:date,status})]);
   await client.query("commit");
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
  return reply(200,{ok:true,staff_attendance:saved});
 }
 const teacherId=body.teacher_staff_id==null||body.teacher_staff_id===""?null:text(body.teacher_staff_id),classLabel=text(body.class_label),streamLabel=text(body.stream_label),subjectLabel=text(body.subject_label),slotLabel=text(body.slot_label),metadata=body.source_metadata&&typeof body.source_metadata==="object"&&!Array.isArray(body.source_metadata)?body.source_metadata:{};
 if(!classLabel||!subjectLabel||!slotLabel||[classLabel,streamLabel,subjectLabel,slotLabel].some(v=>v.length>160)||JSON.stringify(metadata).length>2000||sensitive(metadata))return fail(400,"INVALID_SCHOOL_LESSON","Class, subject and timetable slot are required; labels must be 160 characters or fewer and metadata must not contain credentials.");
 if(teacherId&&!UUID.test(teacherId))return fail(400,"INVALID_LESSON_TEACHER","The teacher identifier is invalid.");
 if(teacherId){const teacher=await pool.query("select id from lms_school_private.school_staff where id=$1 and school_id=$2 and status='active'",[teacherId,schoolId]);if(!teacher.rows?.[0])return fail(400,"LESSON_TEACHER_SCHOOL_MISMATCH","The selected teacher must be active and belong to this school.");}
 const inserted=await pool.query("insert into lms_school_private.school_lessons(school_id,teacher_staff_id,class_label,stream_label,subject_label,slot_label,source_metadata) values($1,$2,$3,$4,$5,$6,$7::jsonb) returning id,teacher_staff_id,class_label,stream_label,subject_label,slot_label,source_metadata,created_at,updated_at",[schoolId,teacherId,classLabel,streamLabel||null,subjectLabel,slotLabel,JSON.stringify(metadata)]);
 const saved=inserted.rows?.[0];
 await pool.query("insert into lms_school_private.school_audit_events(school_id,actor_user_id,action,resource,resource_id,details) values($1,$2,'school.lesson.created','school_lesson',$3,$4::jsonb)",[schoolId,accountId,saved?.id,JSON.stringify({teacher_staff_id:teacherId,class_label:classLabel,subject_label:subjectLabel,slot_label:slotLabel})]);
 return reply(201,{ok:true,lesson:saved});
}
