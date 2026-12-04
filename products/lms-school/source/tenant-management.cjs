const crypto = require("crypto");

const RESOURCES = Object.freeze({
  classes: { table: "school_classes", roles: ["owner","school_admin","principal","registrar","teacher"], readRoles:["owner","school_admin","principal","teacher"], writeRoles:["owner","school_admin","principal"], fields: ["name","level","stream","capacity","class_teacher_id","active"] },
  subjects: { table: "school_subjects", roles: ["owner","school_admin","principal","teacher"], readRoles:["owner","school_admin","principal","teacher"], writeRoles:["owner","school_admin","principal"], fields: ["code","name","level","category","active"] },
  feeStructures: { table: "school_fee_structures", roles: ["owner","school_admin","principal","bursar"], readRoles:["owner","school_admin","principal","bursar"], writeRoles:["owner","school_admin","bursar"], fields: ["name","class_id","academic_year_id","term_id","currency","amount","due_on","active"] },
  academicYears: { table: "school_academic_years", roles: ["owner","school_admin","principal"], readRoles:["owner","school_admin","principal"], writeRoles:["owner","school_admin","principal"], fields: ["name","starts_on","ends_on","is_current"] },
  terms: { table: "school_terms", roles: ["owner","school_admin","principal"], readRoles:["owner","school_admin","principal"], writeRoles:["owner","school_admin","principal"], fields: ["academic_year_id","name","starts_on","ends_on"] },
  students: { table: "school_students", roles: ["owner","school_admin","principal","registrar","teacher"], readRoles:["owner","school_admin","principal","registrar","teacher"], writeRoles:["owner","school_admin","principal","registrar"], fields: ["admission_number","first_name","last_name","other_names","date_of_birth","gender","class_id","guardian_name","guardian_email","guardian_phone","status"] },
  staff: { table: "school_staff", roles: ["owner","school_admin","principal"], readRoles:["owner","school_admin","principal"], writeRoles:["owner","school_admin"], fields: ["user_id","staff_number","first_name","last_name","email","phone","job_title","department","status"] },
  attendance: { table: "school_attendance", roles: ["owner","school_admin","principal","teacher"], readRoles:["owner","school_admin","principal","teacher"], writeRoles:["owner","school_admin","principal","teacher"], fields: ["student_id","class_id","attendance_date","status","notes"] },
  assessments: { table: "school_assessments", roles: ["owner","school_admin","principal","teacher"], readRoles:["owner","school_admin","principal","teacher"], writeRoles:["owner","school_admin","principal","teacher"], fields: ["title","subject_id","class_id","assessment_type","max_score","due_on"] },
  results: { table: "school_results", roles: ["owner","school_admin","principal","teacher"], readRoles:["owner","school_admin","principal","teacher"], writeRoles:["owner","school_admin","principal","teacher"], fields: ["assessment_id","student_id","score","feedback"] },
  invoices: { table: "school_invoices", roles: ["owner","school_admin","principal","bursar"], readRoles:["owner","school_admin","principal","bursar"], writeRoles:["owner","school_admin","bursar"], fields: ["student_id","fee_structure_id","invoice_number","amount","balance","currency","due_on","status"] }
});
const SUPERADMIN = "superadmin";
const slugify = value => String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48);
const clean = (body, fields) => Object.fromEntries(fields.filter(k => body && Object.prototype.hasOwnProperty.call(body,k)).map(k => [k,body[k]]));
const fail = (res, status, error) => res.status(status).json({ error });
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
const validUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));


const REFERENCES = Object.freeze({
  class_id:"school_classes",subject_id:"school_subjects",academic_year_id:"school_academic_years",
  term_id:"school_terms",student_id:"school_students",assessment_id:"school_assessments",fee_structure_id:"school_fee_structures"
});
async function referencesBelongToSchool(db, schoolId, values, table) {
  for (const [field,target] of Object.entries(REFERENCES)) {
    const value=values[field];if(value===undefined||value===null||value==="")continue;
    if(!validUuid(value))return field+" must be a valid record ID.";
    const {data,error}=await db.from(target).select("id").eq("school_id",schoolId).eq("id",value).maybeSingle();
    if(error||!data)return field+" does not belong to this school.";
  }
  if(table==="school_staff"&&values.user_id){const {data,error}=await db.from("school_memberships").select("id").eq("school_id",schoolId).eq("user_id",values.user_id).eq("status","active").maybeSingle();if(error||!data)return "Linked staff account must be an active member of this school.";}
  if(table==="school_classes"&&values.class_teacher_id){const {data,error}=await db.from("school_memberships").select("id").eq("school_id",schoolId).eq("user_id",values.class_teacher_id).eq("status","active").maybeSingle();if(error||!data)return "Class teacher must be an active member of this school.";}
  return null;
}

const constantTimeStringEqual=(left,right)=>{
 if(typeof left!=="string"||typeof right!=="string")return false;
 const a=Buffer.from(left),b=Buffer.from(right);
 return a.length===b.length&&crypto.timingSafeEqual(a,b);
};
function mountSchoolManagementRoutes({ app, db, auth, registrationLimit, bridgeSecret, approveSchoolAdmin }) {
  const signedIn = auth;
  const superadmin = (req,res,next) => req.u?.role === SUPERADMIN ? next() : fail(res,403,"Superadmin permission required.");
  const activeEntitlement = async schoolId => {
    const {data:school,error:schoolError}=await db.from("schools").select("ecosystem_account_id").eq("id",schoolId).maybeSingle();
    if(schoolError) throw schoolError;
    const accountId=String(school?.ecosystem_account_id||"").trim();
    if(!accountId) return null;
    // Subscription state is owned by the Ecosystem billing schema. The old
    // public-schema entitlement mirror was retired by the private LMS foundation.
    const {data,error}=await db.schema("billing_private").from("lms_school_account_subscriptions").select("*")
      .eq("account_id",accountId).maybeSingle();
    if(error) throw error;
    if(!data) return null;
    const now=Date.now(),start=data.current_period_start?new Date(data.current_period_start).getTime():0;
    const end=data.current_period_end?new Date(data.current_period_end).getTime():Infinity;
    const grace=data.grace_ends_at?new Date(data.grace_ends_at).getTime():0;
    const active=data.status==="active"&&start<=now&&end>now;
    const inGrace=["past_due","grace"].includes(data.status)&&start<=now&&grace>now;
    return active||inGrace?data:null;
  };
  const membership = async (req, schoolId) => {
    if(req.u?.role===SUPERADMIN) return {role:SUPERADMIN,permissions:["*"]};
    const {data,error}=await db.from("school_memberships").select("role,permissions,status")
      .eq("school_id",schoolId).eq("user_id",req.u.id).eq("status","active").maybeSingle();
    if(error) throw error;
    return data || null;
  };
  const tenant = (allowed=[], requireEntitlement=true, capability=null) => async (req,res,next) => {
    try {
      const schoolId=String(req.params.schoolId||"");
      if(!validUuid(schoolId)) return fail(res,400,"A valid school ID is required.");
      const member=await membership(req,schoolId);
      if(!member) return fail(res,403,"You are not a member of this school.");
      const assigned=Array.isArray(member.permissions)?member.permissions:[];
      if(member.role!==SUPERADMIN && assigned.length && !assigned.includes("*") && (!capability || !(Array.isArray(capability)?capability:[capability]).some(x=>assigned.includes(x)))) return fail(res,403,"This action is not assigned to your school account.");
      if(member.role!==SUPERADMIN && !assigned.length && allowed.length && !allowed.includes(member.role)) return fail(res,403,"Your school role cannot perform this action.");
      const {data:school,error}=await db.from("schools").select("*").eq("id",schoolId).maybeSingle();
      if(error) throw error;
      if(!school || school.status!=="active") return fail(res,403,"This school workspace is not active.");
      const entitlement=await activeEntitlement(schoolId);
      if(requireEntitlement && !entitlement) return fail(res,402,"This school has no active LMS entitlement. Contact Barkalmo administration.");
      req.school=school; req.schoolMembership=member; req.schoolEntitlement=entitlement; next();
    } catch(error) { console.error("LMS tenant access failed",error.message); fail(res,500,"Could not verify school access."); }
  };
  // Pending schools may prepare their own payment settings before approval.
  // This never grants tenant portal access or permits collection before activation.
  const paymentConfigAccess = (allowed=[], capability="lms:payments:configure") => async (req,res,next) => {
    try {
      const schoolId=String(req.params.schoolId||"");
      if(!validUuid(schoolId)) return fail(res,400,"A valid school ID is required.");
      const {data:school,error}=await db.from("schools").select("*").eq("id",schoolId).maybeSingle();
      if(error) throw error;
      if(!school) return fail(res,404,"School not found.");
      if(school.status==="pending" && String(req.u?.email||"").trim().toLowerCase()===String(school.owner_email||"").trim().toLowerCase()){
        req.school=school;
        req.schoolMembership={role:"owner",permissions:Array.isArray(capability)?capability:[capability]};
        req.schoolEntitlement=null;
        return next();
      }
      return tenant(allowed,true,capability)(req,res,next);
    } catch(error) { console.error("LMS payment setup access failed",error.message); return fail(res,500,"Could not verify school payment setup access."); }
  };
  const audit = (req,action,resource,resourceId,details={}) => db.from("school_audit_events")
    .insert({school_id:req.school?.id||null,actor_user_id:req.u?.id||null,action,resource,resource_id:resourceId||null,details}).then(()=>{},()=>{});

  const bridgeAuth=(req,res,next)=>{
    if(typeof bridgeSecret!=="string"||bridgeSecret.length<32)return fail(res,503,"LMS admin bridge is not configured.");
    if(!constantTimeStringEqual(bridgeSecret,req.headers["x-barkalmo-lms-bridge-secret"]))return fail(res,401,"Invalid ecosystem administration credential.");
    const actor=String(req.headers["x-barkalmo-actor-id"]||"");
    if(!validUuid(actor))return fail(res,401,"A verified ecosystem administrator identity is required.");
    req.platformActorId=actor;next();
  };
  app.post("/api/internal/platform/schools/:schoolId/link-account",bridgeAuth,async(req,res)=>{
    const schoolId=String(req.params.schoolId||""),accountId=String(req.body?.account_id||"").trim();
    if(!validUuid(schoolId)||accountId.length<8||accountId.length>160)return fail(res,400,"A valid school and verified ecosystem account are required.");
    const {data:current,error:readError}=await db.from("schools").select("ecosystem_account_id").eq("id",schoolId).maybeSingle();
    if(readError||!current)return fail(res,404,"School was not found.");
    if(current.ecosystem_account_id&&current.ecosystem_account_id!==accountId&&req.body?.confirm_relink!==true)
      return fail(res,409,"This school is already linked to another Barkalmo account. Confirm the account change explicitly.");
    const {data,error}=await db.from("schools").update({ecosystem_account_id:accountId,account_linked_at:new Date().toISOString(),account_linked_by:req.platformActorId,updated_at:new Date().toISOString()})
      .eq("id",schoolId).select("id,name,ecosystem_account_id,account_linked_at").maybeSingle();
    if(error||!data)return fail(res,404,"School could not be linked to that ecosystem account.");
    await db.from("school_audit_events").insert({school_id:schoolId,actor_user_id:req.platformActorId,action:"link ecosystem account",resource:"school_account_link",resource_id:schoolId,details:{ecosystem_account_id:accountId}});
    res.json({ok:true,school:data});
  });
  app.post("/api/internal/platform/account-entitlements/sync",bridgeAuth,async(req,res)=>{
    const b=req.body||{},accountId=String(b.account_id||"").trim(),status=String(b.status||"");
    const version=Number(b.source_version||1);
    if(accountId.length<8||accountId.length>160||!["pending","active","past_due","grace","suspended","cancelled","expired"].includes(status)||!Number.isSafeInteger(version)||version<1)
      return fail(res,400,"Invalid ecosystem entitlement snapshot.");
    const iso=(value,key)=>{if(value===undefined||value===null||value==="")return null;const d=new Date(value);if(!Number.isFinite(d.getTime()))throw new Error(key+" must be a valid timestamp.");return d.toISOString();};
    let starts,ends,grace;
    try{starts=iso(b.current_period_start,"current_period_start");ends=iso(b.current_period_end,"current_period_end");grace=iso(b.grace_ends_at,"grace_ends_at");}catch(error){return fail(res,400,error.message);}
    if(starts&&ends&&new Date(ends)<=new Date(starts))return fail(res,400,"The entitlement period end must follow its start.");
    const {data:written,error:syncError}=await db.rpc("sync_lms_account_entitlement",{
      p_account_id:accountId,p_plan_id:String(b.plan_id||"").slice(0,80)||null,p_status:status,
      p_current_period_start:starts,p_current_period_end:ends,p_grace_ends_at:grace,p_source_version:version
    });
    if(syncError)return fail(res,400,"Ecosystem entitlement could not be synchronized.");
    let entitlement=Array.isArray(written)?written[0]:written;
    let unchanged=false;
    if(!entitlement){
      const {data,error}=await db.from("ecosystem_account_entitlements").select("account_id,product_id,plan_id,status,current_period_start,current_period_end,grace_ends_at,source_version,synced_at").eq("account_id",accountId).eq("product_id","lms-school").single();
      if(error||!data)return fail(res,500,"Could not read the current ecosystem entitlement.");
      entitlement=data;unchanged=true;
    }
    res.json({ok:true,unchanged,entitlement});
  });
  app.get("/api/internal/platform/schools",bridgeAuth,async(req,res)=>{
    const {data,error}=await db.from("schools").select("id,name,slug,owner_email,ecosystem_account_id,status,county,town,created_at,management_agreement_reference").order("created_at",{ascending:false});
    if(error)return fail(res,500,"Could not load school directory.");
    res.json({schools:data||[]});
  });
  app.get("/api/internal/platform/school-users",bridgeAuth,async(req,res)=>{
    const {data,error}=await db.from("users").select("id,name,email,role,status,created_at").eq("role","schooladmin").eq("status","pending").order("created_at",{ascending:false});
    if(error)return fail(res,500,"Could not load pending school administrator accounts.");
    res.json({users:data||[]});
  });
  app.post("/api/internal/platform/school-users/:userId/approve",bridgeAuth,async(req,res)=>{
    if(!validUuid(req.params.userId)||typeof approveSchoolAdmin!=="function")return fail(res,400,"Invalid school administrator account.");
    try{const result=await approveSchoolAdmin(req.params.userId,req.platformActorId);res.json({ok:true,...result});}
    catch(error){return fail(res,400,error.message||"School administrator account could not be approved.");}
  });
  app.post("/api/internal/platform/schools/:schoolId/activate",bridgeAuth,async(req,res)=>{
    if(!validUuid(req.params.schoolId))return fail(res,400,"Invalid school ID.");
    const agreement=String(req.body?.agreement_reference||"").trim();
    if(agreement.length<4)return fail(res,400,"Record the signed management agreement reference before activation.");
    const {data,error}=await db.from("schools").update({status:"active",management_agreement_reference:agreement,activated_by:req.platformActorId,activated_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",req.params.schoolId).select("id,name,status,management_agreement_reference").maybeSingle();
    if(error||!data)return fail(res,404,"School could not be activated.");
    res.json({ok:true,school:data});
  });


  app.post("/api/schools/register", registrationLimit, async (req,res) => {
    try {
      const b=req.body||{},name=String(b.name||"").trim(),ownerEmail=String(b.owner_email||b.email||"").trim().toLowerCase();
      if(name.length<3 || name.length>180 || !validEmail(ownerEmail)) return fail(res,400,"Enter the school name and a valid management email.");
      const slug=slugify(b.slug||name);
      if(slug.length<3) return fail(res,400,"Choose a longer school name or web identifier.");
      const payload={slug,name,legal_name:String(b.legal_name||"").trim()||null,registration_number:String(b.registration_number||"").trim()||null,
        school_type:String(b.school_type||"other").slice(0,40),curriculum:String(b.curriculum||"Kenya CBC").slice(0,80),
        county:String(b.county||"").slice(0,80)||null,town:String(b.town||"").slice(0,100)||null,address:String(b.address||"").slice(0,240)||null,
        phone:String(b.phone||"").slice(0,40)||null,email:ownerEmail,owner_email:ownerEmail,website:String(b.website||"").slice(0,240)||null,status:"pending"};
      const {data,error}=await db.from("schools").insert(payload).select("id,name,slug,status,owner_email,created_at").single();
      if(error) return fail(res,409,"A school with that identifier may already be registered.");
      res.status(201).json({ok:true,school:data,message:"Registration received. Barkalmo will review the institution and its management agreement before activation."});
    } catch(error) { console.error("School registration failed",error.message); fail(res,500,"School registration could not be completed."); }
  });

  app.get("/api/schools/memberships",signedIn,async(req,res)=>{
    const {data,error}=await db.from("school_memberships").select("school_id,role,status,permissions,schools!inner(id,name,status)").eq("user_id",req.u.id).eq("status","active").eq("schools.status","active");
    if(error) return fail(res,500,"Could not load your school memberships.");
    res.json({memberships:(data||[]).map(x=>({schoolId:x.school_id,role:x.role,permissions:x.permissions||[],schoolName:x.schools?.name||"School"}))});
  });
  app.get("/api/platform/schools",signedIn,superadmin,async(req,res)=>{
    const {data,error}=await db.from("schools").select("id,name,slug,owner_email,ecosystem_account_id,status,county,town,created_at").order("created_at",{ascending:false});
    if(error) return fail(res,500,"Could not load school directory.");
    res.json({schools:data||[]});
  });
  const previewRoles=["school_admin","principal","teacher","bursar","registrar","learner","parent","auditor"];
  const previewHash=value=>crypto.createHash("sha256").update(String(value)).digest("hex");
  app.get("/api/platform/schools/:schoolId/preview",signedIn,superadmin,async(req,res)=>{
    if(!validUuid(req.params.schoolId))return fail(res,400,"Invalid school ID.");
    const {data:session,error}=await db.from("school_preview_sessions").select("id,school_id,enabled_by,expires_at,revoked_at,created_at").eq("school_id",req.params.schoolId).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(error)return fail(res,500,"Could not load school preview status.");
    if(!session)return res.json({enabled:false,session:null,credentials:[]});
    const {data:credentials,error:ce}=await db.from("school_preview_credentials").select("role,username").eq("session_id",session.id).order("role");
    if(ce)return fail(res,500,"Could not load preview credentials.");
    const active=!session.revoked_at&&Date.parse(session.expires_at)>Date.now();
    res.json({enabled:active,session:{id:session.id,expires_at:session.expires_at,revoked_at:session.revoked_at,created_at:session.created_at},credentials:credentials||[]});
  });
  app.post("/api/platform/schools/:schoolId/preview",signedIn,superadmin,async(req,res)=>{
    try{
      const schoolId=req.params.schoolId;if(!validUuid(schoolId))return fail(res,400,"Invalid school ID.");
      const {data:school,error}=await db.from("schools").select("id,name,slug,status").eq("id",schoolId).maybeSingle();
      if(error||!school)return fail(res,404,"School not found.");
      if(school.status!=="pending")return fail(res,409,"Preview can only be enabled for a school awaiting approval.");
      const minutes=Number(req.body?.expires_minutes||1440);
      if(!Number.isInteger(minutes)||minutes<15||minutes>10080)return fail(res,400,"Preview expiry must be between 15 minutes and 7 days.");
      const now=new Date(),expiresAt=new Date(now.getTime()+minutes*60000).toISOString();
      await db.from("school_preview_sessions").update({revoked_at:now.toISOString()}).eq("school_id",schoolId).is("revoked_at",null);
      const {data:session,error:se}=await db.from("school_preview_sessions").insert({school_id:schoolId,enabled_by:req.u.id,expires_at:expiresAt}).select("*").single();
      if(se)throw se;
      const slug=String(school.slug||"school").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,24);
      const credentials=previewRoles.map(role=>{const password=crypto.randomBytes(18).toString("base64url"),username="preview-"+slug+"-"+role.replace(/_/g,"-")+"-"+crypto.randomBytes(3).toString("hex");return {session_id:session.id,school_id:schoolId,role,username,password_hash:previewHash(password),plain:{role,username,password}}});
      const {error:ce}=await db.from("school_preview_credentials").insert(credentials.map(({plain,...row})=>row));
      if(ce){await db.from("school_preview_sessions").update({revoked_at:new Date().toISOString()}).eq("id",session.id);throw ce;}
      audit(req,"enable school preview","school_preview_sessions",session.id,{school_id:schoolId,expires_at:expiresAt,roles:previewRoles.length});
      res.status(201).json({ok:true,school:{id:school.id,name:school.name},session:{id:session.id,expires_at:expiresAt},preview_url:(process.env.APP_URL||"")+"/preview.html",credentials:credentials.map(x=>x.plain),notice:"These one-time credentials use synthetic read-only data. They expire automatically and are revoked when the school is approved."});
    }catch(error){console.error("School preview enable failed",error.message);return fail(res,500,"Could not enable school preview.");}
  });
  app.delete("/api/platform/schools/:schoolId/preview",signedIn,superadmin,async(req,res)=>{
    if(!validUuid(req.params.schoolId))return fail(res,400,"Invalid school ID.");
    const now=new Date().toISOString();
    const {data,error}=await db.from("school_preview_sessions").update({revoked_at:now}).eq("school_id",req.params.schoolId).is("revoked_at",null).select("id");
    if(error)return fail(res,500,"Could not revoke school preview.");
    audit(req,"revoke school preview","school_preview_sessions",req.params.schoolId,{sessions:(data||[]).length});
    res.json({ok:true,revoked:(data||[]).length});
  });
  app.post("/api/platform/schools/:schoolId/activate",signedIn,superadmin,async(req,res)=>{
    const agreement=String(req.body?.agreement_reference||"").trim();if(agreement.length<4)return fail(res,400,"Record the signed management agreement reference before activation.");
    const {data,error}=await db.from("schools").update({status:"active",management_agreement_reference:agreement,activated_by:req.u.id,activated_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",req.params.schoolId).select("id,name,status,management_agreement_reference").maybeSingle();
    if(error||!data) return fail(res,400,"School could not be activated.");
    await db.from("school_preview_sessions").update({revoked_at:new Date().toISOString()}).eq("school_id",data.id).is("revoked_at",null);
    res.json({ok:true,school:data});
  });
  app.post("/api/schools/:schoolId/claim",signedIn,async(req,res)=>{
    try {
      const schoolId=req.params.schoolId;
      if(!validUuid(schoolId)) return fail(res,400,"Invalid school ID.");
      const {data:school,error}=await db.from("schools").select("id,owner_email,status").eq("id",schoolId).maybeSingle();
      if(error||!school||school.status!=="active") return fail(res,404,"The school is not active.");
      if(String(req.u.email||"").toLowerCase()!==String(school.owner_email).toLowerCase()) return fail(res,403,"Sign in using the management email registered for this school.");
      const {data,error:insertError}=await db.from("school_memberships").upsert({school_id:schoolId,user_id:req.u.id,role:"owner",status:"active",permissions:["*"]},{onConflict:"school_id,user_id"}).select("school_id,role,status").single();
      if(insertError) throw insertError;
      res.json({ok:true,membership:data});
    } catch(error) { console.error("School claim failed",error.message); fail(res,500,"School workspace could not be claimed."); }
  });


  app.get("/api/schools/:schoolId/access",signedIn,tenant([],false,"lms:workspace:read"),async(req,res)=>{
    res.json({school:{id:req.school.id,name:req.school.name,status:req.school.status},membership:req.schoolMembership,entitlement:req.schoolEntitlement});
  });
  const paymentKey = () => {
    const raw=String(process.env.SCHOOL_PAYMENT_ENCRYPTION_KEY||"").trim();
    if(!raw) throw new Error("School payment credential encryption is not configured.");
    const key=/^[a-f0-9]{64}$/i.test(raw)?Buffer.from(raw,"hex"):Buffer.from(raw,"base64");
    if(key.length!==32) throw new Error("SCHOOL_PAYMENT_ENCRYPTION_KEY must encode exactly 32 bytes.");
    return key;
  };
  const encryptCredentials = value => {
    const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",paymentKey(),iv);
    const ciphertext=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
    return {credentials_ciphertext:ciphertext.toString("base64"),credentials_iv:iv.toString("base64"),credentials_tag:cipher.getAuthTag().toString("base64"),credentials_key_version:1};
  };
  const decryptCredentials = row => {
    if(!row?.credentials_ciphertext||!row.credentials_iv||!row.credentials_tag)throw new Error("This school's provider credentials are not configured.");
    const decipher=crypto.createDecipheriv("aes-256-gcm",paymentKey(),Buffer.from(row.credentials_iv,"base64"));
    decipher.setAuthTag(Buffer.from(row.credentials_tag,"base64"));
    const plain=Buffer.concat([decipher.update(Buffer.from(row.credentials_ciphertext,"base64")),decipher.final()]).toString("utf8");
    const value=JSON.parse(plain);if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Stored provider credentials are invalid.");return value;
  };
  const settlePayment=async(schoolId,paymentId,providerReference,metadata={})=>{
    const {data,error}=await db.rpc("confirm_school_payment",{p_school_id:schoolId,p_payment_id:paymentId,p_provider_reference:providerReference||null,p_provider_metadata:metadata});
    if(error)throw error;return Array.isArray(data)?data[0]:data;
  };
  const getPaystackSecret=method=>{
    const credentials=decryptCredentials(method);
    if(String(credentials.provider||"").toLowerCase()!=="paystack"||typeof credentials.secret_key!=="string"||!credentials.secret_key.startsWith("sk_"))throw new Error("This method has no valid school Paystack secret key.");
    return credentials.secret_key;
  };
  const safePublicConfig=value=>{const allowed=new Set(["bank_name","branch","account_type","paybill_number","till_number","short_code","merchant_name","country","provider_name","collection_reference"]);const out={};if(value&&typeof value==="object"&&!Array.isArray(value))for(const [k,v] of Object.entries(value))if(allowed.has(k)&&["string","number","boolean"].includes(typeof v))out[k]=String(v).slice(0,120);return out;};
  const safePaymentMethod = row => ({
    id:row.id,method_code:row.method_code,display_name:row.display_name,account_name:row.account_name,
    account_reference:row.account_reference,currency:row.currency,instructions:row.instructions,
    enabled:row.enabled,public_config:safePublicConfig(row.public_config),has_credentials:Boolean(row.credentials_ciphertext),
    updated_at:row.updated_at
  });
  app.get("/api/schools/:schoolId/payment-methods",signedIn,paymentConfigAccess(["owner","school_admin","bursar"],["lms:payments:read","lms:payments:configure"]),async(req,res)=>{
    const {data,error}=await db.from("school_payment_methods").select("*").eq("school_id",req.school.id).order("created_at");
    if(error)return fail(res,500,"Could not load school payment methods.");
    res.json({items:(data||[]).map(safePaymentMethod)});
  });
  app.put("/api/schools/:schoolId/payment-methods",signedIn,paymentConfigAccess(["owner","school_admin"],"lms:payments:configure"),async(req,res)=>{
    const items=Array.isArray(req.body?.items)?req.body.items:[];
    if(items.length>20)return fail(res,400,"A school can configure up to 20 payment methods.");
    const allowed=new Set(["mpesa_paybill","mpesa_till","bank_transfer","cash","cheque","online_provider","other"]);
    const saved=[];
    for(const item of items){
      const method=String(item?.method_code||"");
      const name=String(item?.display_name||"").trim();
      if(!allowed.has(method)||name.length<2||name.length>100)return fail(res,400,"Each payment method needs a supported type and display name.");
      const accountReference=String(item.account_reference||"").trim().slice(0,160);
      const currency=String(item.currency||"KES").toUpperCase();
      if(!/^[A-Z]{3}$/.test(currency))return fail(res,400,"Currency must be a three-letter ISO code.");
      const {data:existing,error:existingError}=await db.from("school_payment_methods").select("credentials_ciphertext,credentials_iv,credentials_tag,credentials_key_version")
        .eq("school_id",req.school.id).eq("method_code",method).eq("account_reference",accountReference).maybeSingle();
      if(existingError)return fail(res,500,"Could not safely preserve the existing payment credentials.");
      const row={school_id:req.school.id,method_code:method,display_name:name,account_name:String(item.account_name||"").trim().slice(0,120)||null,
        account_reference:accountReference,currency,instructions:String(item.instructions||"").trim().slice(0,1000)||null,enabled:item.enabled!==false,
        public_config:safePublicConfig(item.public_config),updated_by:req.u.id,updated_at:new Date().toISOString()};
      if(item.credentials!==undefined){
        if(!item.credentials||typeof item.credentials!=="object"||Array.isArray(item.credentials)||JSON.stringify(item.credentials).length>20000)return fail(res,400,"Payment credentials must be a JSON object under 20 KB.");
        Object.assign(row,encryptCredentials(item.credentials));
      }else if(item.remove_credentials===true){
        row.credentials_ciphertext=null;row.credentials_iv=null;row.credentials_tag=null;row.credentials_key_version=null;
      }else if(existing){
        Object.assign(row,existing);
      }
      const {data,error}=await db.from("school_payment_methods").upsert(row,{onConflict:"school_id,method_code,account_reference"}).select("*").single();
      if(error)return fail(res,400,"A payment method could not be saved. Check the method details and encryption configuration.");
      saved.push(safePaymentMethod(data));
    }
    audit(req,"configure school payment methods","school_payment_methods",req.school.id,{count:saved.length});
    res.json({ok:true,items:saved});
  });

  app.get("/api/schools/:schoolId/members",signedIn,tenant(["owner","school_admin"],true,"lms:members:read"),async(req,res)=>{
    const {data,error}=await db.from("school_memberships").select("user_id,role,status,permissions,created_at").eq("school_id",req.school.id).order("created_at");
    if(error) return fail(res,500,"Could not load school members.");
    const ids=(data||[]).map(x=>x.user_id);
    const {data:users}=ids.length?await db.from("users").select("id,name,email").in("id",ids):{data:[]};
    const byId=new Map((users||[]).map(x=>[x.id,x]));
    res.json({members:(data||[]).map(x=>({...x,user:byId.get(x.user_id)||null}))});
  });
  app.post("/api/schools/:schoolId/members",signedIn,tenant(["owner","school_admin"],true,"lms:members:manage"),async(req,res)=>{
    const email=String(req.body?.email||"").trim().toLowerCase(),role=String(req.body?.role||"");
    const allowed=["school_admin","principal","bursar","registrar","teacher","learner","parent","auditor"];
    if(!validEmail(email)||!allowed.includes(role)) return fail(res,400,"Provide an existing account email and an allowed school role.");
    if(role==="school_admin"&&req.schoolMembership.role!=="owner"&&req.schoolMembership.role!==SUPERADMIN) return fail(res,403,"Only the school owner can appoint another school administrator.");
    const {data:user,error:userError}=await db.from("users").select("id,email").eq("email",email).eq("status","approved").maybeSingle();
    if(userError||!user) return fail(res,404,"The person must first create and activate a Barkalmo LMS account.");
    const permissions=Array.isArray(req.body?.permissions)?req.body.permissions.map(x=>String(x).slice(0,100)).slice(0,80):[];
    const {data,error}=await db.from("school_memberships").upsert({school_id:req.school.id,user_id:user.id,role,status:"active",permissions},{onConflict:"school_id,user_id"}).select("user_id,role,status,permissions").single();
    if(error) return fail(res,400,"School membership could not be assigned.");
    audit(req,"assign member role","school_memberships",user.id,{role,permissions});res.status(201).json({ok:true,membership:data});
  });
  app.patch("/api/schools/:schoolId/members/:userId",signedIn,tenant(["owner","school_admin"],true,"lms:members:manage"),async(req,res)=>{
    if(!validUuid(req.params.userId)) return fail(res,400,"Invalid member ID.");
    const role=String(req.body?.role||""),allowed=["school_admin","principal","bursar","registrar","teacher","learner","parent","auditor"];
    const permissions=Array.isArray(req.body?.permissions)?req.body.permissions.map(x=>String(x).slice(0,100)).slice(0,80):[];
    const patch={permissions};
    if(role){if(!allowed.includes(role))return fail(res,400,"Invalid school role.");if(role==="school_admin"&&req.schoolMembership.role!=="owner"&&req.schoolMembership.role!==SUPERADMIN)return fail(res,403,"Only the school owner can appoint another school administrator.");patch.role=role;}
    const {data,error}=await db.from("school_memberships").update(patch).eq("school_id",req.school.id).eq("user_id",req.params.userId).select("user_id,role,status,permissions").maybeSingle();
    if(error||!data)return fail(res,404,"School member not found.");
    audit(req,"update member permissions","school_memberships",req.params.userId,{role:data.role,permissions});res.json({membership:data});
  });
  app.delete("/api/schools/:schoolId/members/:userId",signedIn,tenant(["owner","school_admin"],true,"lms:members:manage"),async(req,res)=>{
    if(req.params.userId===req.u.id) return fail(res,400,"You cannot remove your own school membership.");
    const {data,error}=await db.from("school_memberships").delete().eq("school_id",req.school.id).eq("user_id",req.params.userId).select("user_id").maybeSingle();
    if(error||!data)return fail(res,404,"School member not found.");
    audit(req,"remove member","school_memberships",req.params.userId);res.json({ok:true});
  });
  app.patch("/api/schools/:schoolId/profile",signedIn,tenant(["owner","school_admin"],true,"lms:school:profile:write"),async(req,res)=>{
    const fields=["name","legal_name","registration_number","school_type","curriculum","county","town","address","phone","email","website"];
    const values=clean(req.body,fields);
    if(values.name!==undefined&&(typeof values.name!=="string"||values.name.trim().length<3||values.name.length>180))return fail(res,400,"School name must contain 3–180 characters.");
    if(values.email!==undefined&&!validEmail(values.email))return fail(res,400,"Enter a valid institution email.");
    for(const [key,value] of Object.entries(values))if(typeof value==="string")values[key]=value.trim().slice(0,key==="address"?240:180);
    if(!Object.keys(values).length)return fail(res,400,"No institution profile fields were supplied.");
    values.updated_at=new Date().toISOString();
    const {data,error}=await db.from("schools").update(values).eq("id",req.school.id).select("*").single();
    if(error)return fail(res,400,"Institution profile could not be updated.");
    audit(req,"update","school_profile",req.school.id,{fields:Object.keys(values)});
    res.json({school:data});
  });
  app.get("/api/schools/:schoolId/workspace",signedIn,tenant([],true,"lms:workspace:read"),async(req,res)=>{
    const [classes,subjects,years,students,staff]=await Promise.all([
      db.from("school_classes").select("id",{count:"exact",head:true}).eq("school_id",req.school.id),
      db.from("school_subjects").select("id",{count:"exact",head:true}).eq("school_id",req.school.id),
      db.from("school_academic_years").select("id",{count:"exact",head:true}).eq("school_id",req.school.id),
      db.from("school_students").select("id",{count:"exact",head:true}).eq("school_id",req.school.id),
      db.from("school_staff").select("id",{count:"exact",head:true}).eq("school_id",req.school.id)
    ]);
    if([classes,subjects,years,students,staff].some(x=>x.error))return fail(res,500,"Could not load school workspace summary.");
    res.json({school:req.school,membership:req.schoolMembership,entitlement:req.schoolEntitlement,
      counts:{classes:classes.count||0,subjects:subjects.count||0,academicYears:years.count||0,students:students.count||0,staff:staff.count||0}});
  });

  for (const [key,config] of Object.entries(RESOURCES)) {
    const base="/api/schools/:schoolId/"+key;
    app.get(base,signedIn,tenant(config.readRoles||config.roles,true,"lms:"+key+":read"),async(req,res)=>{
      let query=db.from(config.table).select("*").eq("school_id",req.school.id).limit(1000);
      if(req.query.class_id && ["students","attendance","assessments"].includes(key)) query=query.eq(key==="students"?"class_id":"class_id",req.query.class_id);
      const {data,error}=await query.order("created_at",{ascending:false});
      if(error) return fail(res,500,"Could not load "+key+".");
      res.json({items:data||[]});
    });
    app.post(base,signedIn,tenant(config.writeRoles||config.roles,true,"lms:"+key+":write"),async(req,res)=>{
      const values=clean(req.body,config.fields);
      if(!Object.keys(values).length) return fail(res,400,"Provide at least one supported field.");
      if(key==="classes" && !String(values.name||"").trim()) return fail(res,400,"Class name is required.");
      if(key==="subjects" && !String(values.name||"").trim()) return fail(res,400,"Subject name is required.");
      if(key==="students" && (!String(values.admission_number||"").trim()||!String(values.first_name||"").trim()||!String(values.last_name||"").trim())) return fail(res,400,"Admission number, first name and last name are required.");
      const referenceError=await referencesBelongToSchool(db,req.school.id,values,config.table);if(referenceError)return fail(res,400,referenceError);
      const {data,error}=await db.from(config.table).insert({...values,school_id:req.school.id,...(["attendance","results"].includes(key)?{marked_by:req.u.id}:{}),...(["assessments"].includes(key)?{created_by:req.u.id}:{}),...(["results"].includes(key)?{entered_by:req.u.id}:{})}).select("*").single();
      if(error) return fail(res,400,"Could not create "+key+" record. Check required fields and references.");
      audit(req,"create",key,data.id); res.status(201).json({item:data});
    });
    app.patch(base+"/:id",signedIn,tenant(config.writeRoles||config.roles,true,"lms:"+key+":write"),async(req,res)=>{
      if(!validUuid(req.params.id)) return fail(res,400,"Invalid record ID.");
      const values=clean(req.body,config.fields);
      if(!Object.keys(values).length) return fail(res,400,"No editable fields were supplied.");
      const referenceError=await referencesBelongToSchool(db,req.school.id,values,config.table);if(referenceError)return fail(res,400,referenceError);
      const {data,error}=await db.from(config.table).update(values).eq("school_id",req.school.id).eq("id",req.params.id).select("*").maybeSingle();
      if(error||!data) return fail(res,404,"Record not found in this school.");
      audit(req,"update",key,data.id); res.json({item:data});
    });
    app.delete(base+"/:id",signedIn,tenant(config.deleteRoles||["owner","school_admin","principal"],true,"lms:"+key+":delete"),async(req,res)=>{
      if(!validUuid(req.params.id)) return fail(res,400,"Invalid record ID.");
      const {data,error}=await db.from(config.table).delete().eq("school_id",req.school.id).eq("id",req.params.id).select("id").maybeSingle();
      if(error||!data) return fail(res,404,"Record not found in this school.");
      audit(req,"delete",key,data.id); res.json({ok:true});
    });
  }

  // Fee collection is tenant-isolated. Credentials are decrypted only on the server.
  app.post("/api/schools/:schoolId/payments/initialize",signedIn,tenant(["owner","school_admin","bursar"],true,"lms:payments:collect"),async(req,res)=>{
    let pending;
    try{
      const invoiceId=String(req.body?.invoice_id||""),methodId=String(req.body?.payment_method_id||""),email=String(req.body?.payer_email||"").trim().toLowerCase(),amount=Number(req.body?.amount);
      if(!validUuid(invoiceId)||!validUuid(methodId)||!validEmail(email)||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)return fail(res,400,"Provide a valid invoice, method, payer email and amount to two decimal places.");
      const {data:invoice,error:ie}=await db.from("school_invoices").select("*").eq("school_id",req.school.id).eq("id",invoiceId).maybeSingle();
      if(ie||!invoice||!["unpaid","partial"].includes(invoice.status)||amount>Number(invoice.balance)||String(invoice.currency||"KES").toUpperCase()!=="KES")return fail(res,400,"Invoice is unavailable, amount exceeds its balance, or the Paystack flow only supports KES invoices.");
      const {data:student,error:se}=await db.from("school_students").select("id,guardian_email").eq("school_id",req.school.id).eq("id",invoice.student_id).maybeSingle();
      if(se||!student)return fail(res,404,"Invoice student was not found in this school.");
      if(!student.guardian_email||student.guardian_email.toLowerCase()!==email)return fail(res,403,"Payer email must match the guardian email registered for this student.");
      const {data:method,error:me}=await db.from("school_payment_methods").select("*").eq("school_id",req.school.id).eq("id",methodId).eq("enabled",true).maybeSingle();
      if(me||!method)return fail(res,404,"Enabled payment method was not found in this school.");
      if(method.method_code!=="online_provider")return fail(res,400,"This is a manual method. Record the received funds from the bursar portal.");
      const secret=getPaystackSecret(method),internalReference="LMS-"+crypto.randomUUID();
      const {data:created,error:ce}=await db.from("school_payment_records").insert({school_id:req.school.id,invoice_id:invoice.id,student_id:student.id,amount,currency:invoice.currency||method.currency||"KES",method:method.display_name,payment_method_id:method.id,reference:internalReference,status:"pending",provider_metadata:{provider:"paystack"}}).select("*").single();
      if(ce)throw ce;pending=created;
      const response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({email,amount:Math.round(amount*100),currency:created.currency,callback_url:(()=>{const u=new URL(process.env.APP_URL);u.searchParams.set("school_payment","1");u.searchParams.set("school_id",req.school.id);u.searchParams.set("payment_id",created.id);return u.toString()})(),metadata:{school_id:req.school.id,payment_id:created.id,invoice_id:invoice.id,internal_reference:internalReference}}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||payload.status!==true||!payload.data?.authorization_url||!payload.data?.reference)throw new Error(payload.message||"School Paystack initialization failed.");
      const {error:ue}=await db.from("school_payment_records").update({provider_reference:payload.data.reference,provider_metadata:{provider:"paystack",access_code:payload.data.access_code||null}}).eq("school_id",req.school.id).eq("id",created.id);
      if(ue)throw ue;
      audit(req,"initialize school fee payment","school_payment_records",created.id,{invoice_id:invoice.id,method_id:method.id,amount,currency:created.currency});
      res.status(201).json({ok:true,payment_id:created.id,reference:payload.data.reference,authorization_url:payload.data.authorization_url,amount,currency:created.currency});
    }catch(error){if(pending?.id)await db.from("school_payment_records").update({status:"failed",provider_metadata:{failure:"initialization_failed"}}).eq("school_id",req.school.id).eq("id",pending.id);console.error("School payment initialization failed",error.message);return fail(res,400,error.message||"School payment could not be initialized.");}
  });
  app.post("/api/schools/:schoolId/payments/verify",signedIn,tenant(["owner","school_admin","bursar"],true,"lms:payments:read"),async(req,res)=>{
    try{
      const id=String(req.body?.payment_id||"");if(!validUuid(id))return fail(res,400,"A valid payment ID is required.");
      const {data:p,error}=await db.from("school_payment_records").select("*").eq("school_id",req.school.id).eq("id",id).maybeSingle();
      if(error||!p)return fail(res,404,"Payment not found in this school.");
      if(p.status==="paid")return res.json({ok:true,already_confirmed:true,amount:Number(p.amount)});
      const {data:m}=await db.from("school_payment_methods").select("*").eq("school_id",req.school.id).eq("id",p.payment_method_id).maybeSingle();
      if(!m||m.method_code!=="online_provider"||!p.provider_reference)return fail(res,409,"Provider reference is not available.");
      const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(p.provider_reference),{headers:{Authorization:"Bearer "+getPaystackSecret(m)},signal:AbortSignal.timeout(12000)});
      const payload=await response.json().catch(()=>({})),d=payload.data;
      if(!response.ok||payload.status!==true||d?.status!=="success"||d.currency!==p.currency||d.amount!==Math.round(Number(p.amount)*100))return fail(res,400,"Provider has not confirmed the exact invoice amount.");
      if(String(d.metadata?.school_id)!==req.school.id||String(d.metadata?.payment_id)!==p.id)return fail(res,403,"Payment metadata does not match this school's invoice.");
      const result=await settlePayment(req.school.id,p.id,d.reference,{provider:"paystack",channel:d.channel||null});
      audit(req,"verify school fee payment","school_payment_records",p.id,{reference:d.reference});res.json({ok:true,settlement:result,amount:Number(p.amount)});
    }catch(error){console.error("School payment verification failed",error.message);return fail(res,400,"School payment could not be verified.");}
  });
  app.post("/api/webhooks/schools/paystack/:schoolId/:methodId",async(req,res)=>{
    try{
      if(!req.rawBody||!validUuid(req.params.schoolId)||!validUuid(req.params.methodId))return res.sendStatus(400);
      const {data:m,error}=await db.from("school_payment_methods").select("*").eq("school_id",req.params.schoolId).eq("id",req.params.methodId).maybeSingle();
      if(error||!m||m.method_code!=="online_provider")return res.sendStatus(404);
      const signature=String(req.headers["x-paystack-signature"]||""),expected=crypto.createHmac("sha512",getPaystackSecret(m)).update(req.rawBody).digest("hex");
      if(!constantTimeStringEqual(signature,expected))return res.sendStatus(401);
      const event=req.body||{},d=event.data||{},meta=d.metadata||{};if(event.event!=="charge.success")return res.sendStatus(200);
      if(d.status!=="success"||!d.reference||d.currency!=="KES"||!Number.isSafeInteger(d.amount))return res.sendStatus(400);
      const {data:p,error:pe}=await db.from("school_payment_records").select("*").eq("school_id",req.params.schoolId).eq("payment_method_id",m.id).eq("provider_reference",d.reference).maybeSingle();
      if(pe||!p||String(meta.school_id)!==req.params.schoolId||String(meta.payment_id)!==p.id||d.amount!==Math.round(Number(p.amount)*100)||d.currency!==p.currency)return res.sendStatus(400);
      await settlePayment(req.params.schoolId,p.id,d.reference,{provider:"paystack",channel:d.channel||null});return res.sendStatus(200);
    }catch(error){console.error("School Paystack webhook rejected",error.message);return res.sendStatus(400);}
  });
  app.post("/api/schools/:schoolId/payments/record",signedIn,tenant(["owner","school_admin","bursar"],true,"lms:payments:record"),async(req,res)=>{
    try{
      const invoiceId=String(req.body?.invoice_id||""),methodId=String(req.body?.payment_method_id||""),amount=Number(req.body?.amount),reference=String(req.body?.reference||"").trim().slice(0,160);
      if(!validUuid(invoiceId)||!validUuid(methodId)||!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100)return fail(res,400,"Provide a valid invoice, method and amount.");
      const {data:i,error:ie}=await db.from("school_invoices").select("*").eq("school_id",req.school.id).eq("id",invoiceId).maybeSingle();
      if(ie||!i||!["unpaid","partial"].includes(i.status)||amount>Number(i.balance))return fail(res,400,"Invoice unavailable or amount exceeds its balance.");
      const {data:m,error:me}=await db.from("school_payment_methods").select("*").eq("school_id",req.school.id).eq("id",methodId).eq("enabled",true).maybeSingle();
      if(me||!m||m.method_code==="online_provider")return fail(res,400,"Choose an enabled manual method belonging to this school.");
      const {data:p,error:pe}=await db.from("school_payment_records").insert({school_id:req.school.id,invoice_id:i.id,student_id:i.student_id,amount,currency:i.currency||m.currency||"KES",method:m.display_name,payment_method_id:m.id,reference:reference||"MAN-"+crypto.randomUUID(),status:"pending",provider_metadata:{channel:"manual",recorded_by:req.u.id}}).select("*").single();
      if(pe)throw pe;const result=await settlePayment(req.school.id,p.id,p.reference,{channel:"manual",recorded_by:req.u.id});
      audit(req,"record manual school fee payment","school_payment_records",p.id,{invoice_id:i.id,method_id:m.id,amount,reference:p.reference});res.status(201).json({ok:true,payment:p,settlement:result});
    }catch(error){console.error("Manual school payment record failed",error.message);return fail(res,400,"Manual payment could not be recorded. Check invoice balance and receipt reference.");}
  });
  app.get("/api/schools/:schoolId/payments",signedIn,tenant(["owner","school_admin","bursar","auditor"],true,["lms:payments:read","lms:payments:configure"]),async(req,res)=>{
    const {data,error}=await db.from("school_payment_records").select("id,invoice_id,student_id,amount,currency,method,reference,provider_reference,status,paid_at,created_at").eq("school_id",req.school.id).order("created_at",{ascending:false}).limit(250);
    if(error)return fail(res,500,"Could not load school payment records.");res.json({items:data||[]});
  });

}
module.exports={mountSchoolManagementRoutes,RESOURCES};
