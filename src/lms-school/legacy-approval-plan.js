import {createHash} from "node:crypto";

const fingerprint=value=>createHash("sha256").update(String(value??"").trim().toLowerCase()).digest("hex");
const norm=value=>String(value??"").trim().toLowerCase();
const countBy=(rows,key)=>rows.reduce((out,row)=>{const k=norm(row?.[key])||"unknown";out[k]=(out[k]||0)+1;return out;},{});

/**
 * Produces an approval-only migration plan. It deliberately does not write to
 * either database, create school memberships, or treat email equality as consent.
 * Call only in a trusted server-side process; never log the input records.
 */
export function buildLegacyLmsApprovalPlan({
 users=[],centralAccounts=[],payments=[],attendance=[],lessons=[],settings=[],activity=[]
}={}){
 const accountIndex=new Map();
 for(const account of centralAccounts){
  if(norm(account.status)!=="active"||!norm(account.email))continue;
  const key=norm(account.email);
  const list=accountIndex.get(key)||[];
  list.push(account);
  accountIndex.set(key,list);
 }
 const userLinks=users.map(user=>{
  const key=norm(user.email);
  const matches=key?(accountIndex.get(key)||[]):[];
  const unique=matches.length===1?matches[0]:null;
  return {
   legacyUserId:String(user.id),
   legacyRole:norm(user.role)||"unknown",
   emailFingerprint:key?fingerprint(key):null,
   centralAccountId:unique?String(unique.id):null,
   linkStatus:matches.length===1?"matched_pending_approval":matches.length>1?"ambiguous_manual_review":"invitation_or_manual_link_required",
   proposedMembershipRole:["student","parent","teacher","board"].includes(norm(user.role))?norm(user.role):null,
   requiresExplicitApproval:true,
   grantsMembership:false,
   grantsSchoolOwnership:false
  };
 });
 const userIds=new Set(users.map(u=>String(u.id)));
 const attendanceRows=attendance.map(row=>{
  const kind=norm(row.kind);
  const legacyRef=String(row.ref??"");
  const matchingUser=users.find(u=>String(u.id)===legacyRef);
  return {
   legacySourceId:String(row.id),
   destination:kind==="student"?"school_attendance":kind==="teacher"?"school_staff_attendance":"manual_attendance_review",
   legacyUserId:matchingUser?legacyRef:null,
   status:"pending_record_mapping",
   writes:false
  };
 });
 const lessonRows=lessons.map(row=>({
  legacySourceId:String(row.id),
  legacyTeacherUserId:row.teacher_id?String(row.teacher_id):null,
  teacherExists:row.teacher_id?userIds.has(String(row.teacher_id)):false,
  destination:"school_lessons",
  classLabel:row.cls??null,
  streamLabel:row.str??null,
  subjectLabel:row.subject??null,
  slotLabel:row.slot??null,
  status:"pending_record_mapping",
  writes:false
 }));
 return {
  mode:"approval-only-plan",
  tenant:{displayName:"Barkalmo",status:"not_created",ownerAccountId:null,activationAllowed:false},
  identity:{
   total:users.length,
   byRole:countBy(users,"role"),
   links:userLinks,
   membershipWrites:0,
   unmatched:userLinks.filter(x=>x.linkStatus==="invitation_or_manual_link_required").length,
   ambiguous:userLinks.filter(x=>x.linkStatus==="ambiguous_manual_review").length
  },
  attendance:{
   total:attendance.length,
   byKind:countBy(attendance,"kind"),
   proposedDestinations:{student:attendanceRows.filter(x=>x.destination==="school_attendance").length,teacher:attendanceRows.filter(x=>x.destination==="school_staff_attendance").length,manualReview:attendanceRows.filter(x=>x.destination==="manual_attendance_review").length},
   records:attendanceRows
  },
  lessons:{total:lessons.length,records:lessonRows},
  historicalActivity:{
   total:activity.length,
   actorReferencesMatched:activity.filter(x=>x.user_id&&userIds.has(String(x.user_id))).length,
   destination:"school_legacy_activity",
   archiveOnly:true,
   currentAuditEventsCreated:0,
   payloadsExported:false
  },
  historicalPayments:{
   total:payments.length,
   amountTotalKes:Number(payments.reduce((sum,row)=>sum+Number(row.amount||0),0).toFixed(2)),
   destination:"legacy_archive_only",
   liveInvoicesCreated:0,
   livePaymentsCreated:0,
   providerSettlementAttempted:false,
   referencesExported:false
  },
  settings:{count:settings.length,keys:[...new Set(settings.map(x=>String(x.key??"unknown")))].sort(),valuesExported:false},
  safeguards:{
   passwordHashesSelected:false,
   rawEmailsEmitted:false,
   passwordsCopied:false,
   membershipsCreated:false,
   schoolCreated:false,
   ownerGranted:false,
   paymentsSettled:false,
   paymentMethodsEnabled:false,
   sourceDatabaseModified:false,
   centralDatabaseModified:false
  }
 };
}
