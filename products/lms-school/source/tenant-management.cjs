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
    const {data,error}=await db.from("ecosystem_account_entitlements").select("*")
      .eq("account_id",accountId).eq("product_id","lms-school").maybeSingle();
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
      if(member.role!==SUPERADMIN && assigned.length && !assigned.includes("*") && (!capability || !assigned.includes(capability))) return fail(res,403,"This action is not assigned to your school account.");
      if(member.role!==SUPERADMIN && !assigned.length && allowed.length && !allowed.includes(member.role)) return fail(res,403,"Your school role cannot perform this action.");
      const {data:school,error}=await db.from("schools").select("*").eq("id",schoolId).maybeSingle();
      if(error) throw error;
      if(!school || school.status!=="active") return fail(res,403,"This school workspace is not active.");
      const entitlement=await activeEntitlement(schoolId);
      if(requireEntitlement && !entitlement) return fail(res,402,"This school has no active LMS entitlement. Contact Barkalmo administration.");
      req.school=school; req.schoolMembership=member; req.schoolEntitlement=entitlement; next();
    } catch(error) { console.error("LMS tenant access failed",error.message); fail(res,500,"Could not verify school access."); }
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
    const {data,error}=await db.from("schools").update({ecosystem_account_id:accountId,account_linked_at:new Date().toISOString(),account_linked_by:req.platformActorId,updated_at:new Date().toISOString()})
      .eq("id",schoolId).select("id,name,ecosystem_account_id,account_linked_at").maybeSingle();
    if(error||!data)return fail(res,404,"School could not be linked to that ecosystem account.");
    res.json({ok:true,school:data});
  });
  app.post("/api/internal/platform/account-entitlements/sync",bridgeAuth,async(req,res)=>{
    const b=req.body||{},accountId=String(b.account_id||"").trim(),status=String(b.status||"");
    const version=Number(b.source_version||1);
    if(accountId.length<8||accountId.length>160||!["pending","active","past_due","grace","suspended","cancelled","expired"].includes(status)||!Number.isSafeInteger(version)||version<1)
      return fail(res,400,"Invalid ecosystem entitlement snapshot.");
    const row={account_id:accountId,product_id:"lms-school",plan_id:String(b.plan_id||"").slice(0,80)||null,status,
      current_period_start:b.current_period_start||null,current_period_end:b.current_period_end||null,
      grace_ends_at:b.grace_ends_at||null,source_version:version,synced_at:new Date().toISOString()};
    const {data,error}=await db.from("ecosystem_account_entitlements").upsert(row,{onConflict:"account_id,product_id"}).select("account_id,product_id,plan_id,status,current_period_start,current_period_end,grace_ends_at,source_version,synced_at").single();
    if(error)return fail(res,400,"Ecosystem entitlement could not be synchronized.");
    res.json({ok:true,entitlement:data});
  });
  app.get("/api/internal/platform/schools",bridgeAuth,async(req,res)=>{
    const {data,error}=await db.from("schools").select("id,name,slug,owner_email,status,county,town,created_at,management_agreement_reference").order("created_at",{ascending:false});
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
    const {data,error}=await db.from("schools").select("id,name,slug,owner_email,status,county,town,created_at").order("created_at",{ascending:false});
    if(error) return fail(res,500,"Could not load school directory.");
    res.json({schools:data||[]});
  });
  app.post("/api/platform/schools/:schoolId/activate",signedIn,superadmin,async(req,res)=>{
    const agreement=String(req.body?.agreement_reference||"").trim();if(agreement.length<4)return fail(res,400,"Record the signed management agreement reference before activation.");
    const {data,error}=await db.from("schools").update({status:"active",management_agreement_reference:agreement,activated_by:req.u.id,activated_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",req.params.schoolId).select("id,name,status,management_agreement_reference").maybeSingle();
    if(error||!data) return fail(res,400,"School could not be activated.");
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
  app.post("/api/schools/:schoolId/subscription/initialize",signedIn,async(req,res)=>{
    try {
      const schoolId=req.params.schoolId,member=await membership(req,schoolId);
      if(!member || !["owner","school_admin",SUPERADMIN].includes(member.role)) return fail(res,403,"Only school management can start a subscription.");
      const {data:school,error:schoolError}=await db.from("schools").select("id,status").eq("id",schoolId).maybeSingle();
      if(schoolError||!school||school.status!=="active") return fail(res,403,"The institution must be approved before subscribing.");
      const planCode=String(req.body?.plan_code||"").trim();
      const {data:plan,error:planError}=await db.from("school_plans").select("*").eq("plan_code",planCode).eq("active",true).maybeSingle();
      if(planError||!plan) return fail(res,404,"This school plan is not available.");
      if(!process.env.PAYSTACK_SECRET) return fail(res,503,"School payments are not configured yet.");
      const email=String(req.u.email||"").trim().toLowerCase();if(!validEmail(email))return fail(res,400,"A valid management email is required for payment.");
      const reference="BKSCH-"+crypto.randomBytes(12).toString("hex");
      const amount=Math.round(Number(plan.price_kes)*100);
      if(!Number.isSafeInteger(amount)||amount<100) return fail(res,400,"This plan price is not configured as a payable amount.");
      const response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:"Bearer "+process.env.PAYSTACK_SECRET,"Content-Type":"application/json"},
        body:JSON.stringify({email,amount,currency:"KES",reference,callback_url:String(process.env.APP_URL||"").replace(/\/+$/,"")+"/?school_payment=1",metadata:{type:"school_subscription",school_id:schoolId,plan_code:plan.plan_code}}),signal:AbortSignal.timeout(15000)});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||!payload.status||!payload.data?.authorization_url) return fail(res,502,"Paystack could not initialize the school subscription.");
      const {error:saveError}=await db.from("school_subscription_payments").insert({school_id:schoolId,plan_code:plan.plan_code,reference,amount_kes:plan.price_kes,status:"initialized",checkout_url:payload.data.authorization_url,access_code:payload.data.access_code});
      if(saveError) throw saveError;
      res.status(201).json({ok:true,reference,authorization_url:payload.data.authorization_url,amount_kes:plan.price_kes,currency:"KES"});
    } catch(error) { console.error("School subscription initialization failed",error.message); fail(res,500,"School subscription could not be initialized."); }
  });
  app.post("/api/schools/:schoolId/subscription/verify",signedIn,async(req,res)=>{
    try {
      const schoolId=req.params.schoolId,member=await membership(req,schoolId);
      if(!member || !["owner","school_admin",SUPERADMIN].includes(member.role)) return fail(res,403,"Only school management can verify its subscription.");
      const reference=String(req.body?.reference||"").trim();
      const {data:payment,error:paymentError}=await db.from("school_subscription_payments").select("*").eq("school_id",schoolId).eq("reference",reference).maybeSingle();
      if(paymentError||!payment) return fail(res,404,"School subscription reference was not found.");
      if(payment.status==="paid") {
        const {data:existing}=await db.from("school_entitlements").select("*").eq("payment_reference",reference).maybeSingle();
        return res.json({ok:true,entitlement:existing});
      }
      if(!process.env.PAYSTACK_SECRET) return fail(res,503,"School payments are not configured yet.");
      const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+process.env.PAYSTACK_SECRET},signal:AbortSignal.timeout(15000)});
      const payload=await response.json().catch(()=>({})),d=payload.data||{};
      if(!response.ok||!payload.status||d.status!=="success"||d.currency!=="KES"||d.reference!==reference||d.amount!==Math.round(Number(payment.amount_kes)*100)||
        d.metadata?.type!=="school_subscription"||String(d.metadata?.school_id)!==schoolId||String(d.metadata?.plan_code)!==payment.plan_code)
        return fail(res,402,"Paystack has not confirmed the full subscription payment for this school.");
      const {data:plan,error:planError}=await db.from("school_plans").select("duration_days").eq("plan_code",payment.plan_code).single();
      if(planError||!plan) throw new Error("The subscribed plan is no longer available.");
      const {data:existingEntitlement,error:existingError}=await db.from("school_entitlements").select("*").eq("payment_reference",reference).maybeSingle();
      if(existingError)throw existingError;
      if(existingEntitlement){await db.from("school_subscription_payments").update({status:"paid",paid_at:new Date().toISOString()}).eq("id",payment.id);return res.json({ok:true,entitlement:existingEntitlement});}
      const starts=new Date(),ends=new Date(starts.getTime()+plan.duration_days*86400000);
      const {data:entitlement,error:entitlementError}=await db.from("school_entitlements").insert({school_id:schoolId,plan_code:payment.plan_code,status:"active",source:"paid",starts_at:starts.toISOString(),ends_at:ends.toISOString(),payment_reference:reference,agreement_reference:"PAYMENT:"+reference}).select("*").single();
      if(entitlementError) throw entitlementError;
      await db.from("school_subscription_payments").update({status:"paid",paid_at:new Date().toISOString()}).eq("id",payment.id);
      res.json({ok:true,entitlement});
    } catch(error) { console.error("School subscription verification failed",error.message); fail(res,500,"School subscription verification failed."); }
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
  const safePaymentMethod = row => ({
    id:row.id,method_code:row.method_code,display_name:row.display_name,account_name:row.account_name,
    account_reference:row.account_reference,currency:row.currency,instructions:row.instructions,
    enabled:row.enabled,public_config:row.public_config||{},has_credentials:Boolean(row.credentials_ciphertext),
    updated_at:row.updated_at
  });
  app.get("/api/schools/:schoolId/payment-methods",signedIn,tenant(["owner","school_admin","bursar"],true,"lms:payments:read"),async(req,res)=>{
    const {data,error}=await db.from("school_payment_methods").select("*").eq("school_id",req.school.id).order("created_at");
    if(error)return fail(res,500,"Could not load school payment methods.");
    res.json({items:(data||[]).map(safePaymentMethod)});
  });
  app.put("/api/schools/:schoolId/payment-methods",signedIn,tenant(["owner","school_admin"],true,"lms:payments:configure"),async(req,res)=>{
    const items=Array.isArray(req.body?.items)?req.body.items:[];
    if(items.length>20)return fail(res,400,"A school can configure up to 20 payment methods.");
    const allowed=new Set(["mpesa_paybill","mpesa_till","bank_transfer","cash","cheque","online_provider","other"]);
    const saved=[];
    for(const item of items){
      const method=String(item?.method_code||"");
      const name=String(item?.display_name||"").trim();
      if(!allowed.has(method)||name.length<2||name.length>100)return fail(res,400,"Each payment method needs a supported type and display name.");
      const row={school_id:req.school.id,method_code:method,display_name:name,account_name:String(item.account_name||"").trim().slice(0,120)||null,
        account_reference:String(item.account_reference||"").trim().slice(0,160)||null,currency:String(item.currency||"KES").toUpperCase().slice(0,3),
        instructions:String(item.instructions||"").trim().slice(0,1000)||null,enabled:item.enabled!==false,
        public_config:item.public_config&&typeof item.public_config==="object"&&!Array.isArray(item.public_config)?item.public_config:{},
        updated_by:req.u.id,updated_at:new Date().toISOString()};
      if(item.credentials!==undefined){
        if(!item.credentials||typeof item.credentials!=="object"||Array.isArray(item.credentials))return fail(res,400,"Payment credentials must be an object.");
        Object.assign(row,encryptCredentials(item.credentials));
      }else if(item.remove_credentials===true){
        row.credentials_ciphertext=null;row.credentials_iv=null;row.credentials_tag=null;row.credentials_key_version=null;
      }
      const {data,error}=await db.from("school_payment_methods").upsert(row,{onConflict:"school_id,method_code"}).select("*").single();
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
}
module.exports={mountSchoolManagementRoutes,RESOURCES};
