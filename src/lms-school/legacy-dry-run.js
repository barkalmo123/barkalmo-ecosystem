import {createHash} from "node:crypto";

const sha256=value=>createHash("sha256").update(String(value)).digest("hex");
const countBy=(rows,key)=>rows.reduce((out,row)=>{const label=String(row?.[key]??"unknown");out[label]=(out[label]||0)+1;return out;},{});

/**
 * Builds a privacy-preserving report from explicitly selected legacy LMS rows.
 * Does not produce insert statements, payment payloads, credentials, or passwords.
 */
export function buildLegacyLmsDryRunReport({users=[],payments=[],attendance=[],lessons=[],settings=[],activity=[]}={}){
 const userIds=new Set(users.map(row=>String(row.id)));
 const roles=countBy(users,"role");
 const attendanceKinds=countBy(attendance,"kind");
 const matchedAttendance=attendance.filter(row=>row.ref&&users.some(user=>String(user.id)===String(row.ref))).length;
 const lessonTeacherMatches=lessons.filter(row=>row.teacher_id&&userIds.has(String(row.teacher_id))).length;
 const activityActorMatches=activity.filter(row=>row.user_id&&userIds.has(String(row.user_id))).length;
 const paymentTotal=payments.reduce((sum,row)=>sum+Number(row.amount||0),0);
 const settingsKeys=[...new Set(settings.map(row=>String(row.key||"unknown")))].sort();
 return {
  mode:"read-only-dry-run",
  import_label:"test-data",
  source_tables:{
   users:{count:users.length,roles},
   payments:{count:payments.length,amount_total_kes:Number(paymentTotal.toFixed(2)),rows_with_reference:payments.filter(row=>Boolean(row.reference)).length},
   attendance:{count:attendance.length,kinds:attendanceKinds,rows_matching_legacy_user:matchedAttendance},
   lessons:{count:lessons.length,rows_with_matching_teacher:lessonTeacherMatches},
   settings:{count:settings.length,keys:settingsKeys,values_exported:false},
   activity_log:{count:activity.length,rows_with_matching_actor:activityActorMatches}
  },
  safeguards:{
   legacy_password_hashes_selected:false,
   raw_emails_or_names_emitted:false,
   payment_references_emitted:false,
   payment_rows_imported:false,
   central_memberships_created:false,
   school_owner_assigned:false,
   source_database_modified:false,
   central_database_modified:false
  },
  source_fingerprints:{
   user_ids_sha256:sha256([...userIds].sort().join("|")),
   payment_ids_sha256:sha256(payments.map(row=>row.id).sort().join("|")),
   attendance_ids_sha256:sha256(attendance.map(row=>row.id).sort().join("|")),
   lesson_ids_sha256:sha256(lessons.map(row=>row.id).sort().join("|")),
   activity_ids_sha256:sha256(activity.map(row=>row.id).sort().join("|")),
   settings_keys_sha256:sha256(settingsKeys.join("|"))
  }
 };
}

export async function collectLegacyLmsDryRun(client){
 await client.query("begin read only");
 try{
  const queries={
   users:"select id,role,status,created_at from public.users order by id",
   payments:"select id,amount,reference,created_at from public.payments order by id",
   attendance:"select id,kind,ref,date,status,marked_at from public.attendance order by id",
   lessons:"select id,teacher_id,cls,str,subject,slot from public.lessons order by id",
   settings:"select key,value from public.settings order by key",
   activity:"select id,user_id,role,action,at from public.activity_log order by id"
  };
  const rows={};
  for(const [key,sql] of Object.entries(queries)){const result=await client.query(sql);rows[key]=result.rows||[];}
  return buildLegacyLmsDryRunReport({users:rows.users,payments:rows.payments,attendance:rows.attendance,lessons:rows.lessons,settings:rows.settings,activity:rows.activity});
 }finally{await client.query("rollback");}
}
