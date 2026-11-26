require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const db = require("./db");
const { signToken, authenticate, allow, authorize, audit } = require("./security");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const app = express();
// Render terminates TLS and forwards requests through one trusted proxy.
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true }));
// Preserve the exact raw request body for Paystack webhook signature verification.
app.use("/api/payments/paystack/webhook", express.raw({ type: "application/json" }));
app.use(express.json({ limit: "12mb" }));
app.use(express.static("public"));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }));
const otpStore = new Map();
const clean = s => String(s || "").trim();

async function sendOtpEmail(to, firstName, code, expiresMinutes) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) throw new Error("Resend is not configured: set RESEND_API_KEY and RESEND_FROM");
  const safeName = String(firstName || "Member").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Your Barkalmo family system verification code",
      text: "Hello " + firstName + ",\n\nYour Barkalmo Family Heritage & Management System verification code is " + code + ". It expires in " + expiresMinutes + " minutes. Do not share this code with anyone. If you did not request it, ignore this email.",
      html: "<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#172033\"><h2>Barkalmo Family System</h2><p>Hello " + safeName + ",</p><p>Your one-time verification code is:</p><div style=\"font-size:32px;font-weight:700;letter-spacing:8px;padding:16px;background:#f2f5f8;border-radius:8px;text-align:center\">" + code + "</div><p>This code expires in " + expiresMinutes + " minutes. Never share it with anyone.</p><p>If you did not request this code, you can ignore this message.</p></div>"
    })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Resend email API rejected the request (" + response.status + "): " + (result.message || result.name || "unknown error"));
  return result;
}

 
function verifyPaystackWebhookSignature(rawBody, modernHeader, webhookSecret, legacyHeader, legacySecret) {
  if (!Buffer.isBuffer(rawBody)) return false;
  // Current Paystack-Signature: timestamped HMAC using the whsec_ signing secret.
  if (typeof modernHeader === "string" && modernHeader && webhookSecret) {
    let timestamp = null;
    const signatures = [];
    for (const part of modernHeader.split(",")) {
      const i = part.indexOf("=");
      if (i < 0) continue;
      const key = part.slice(0, i).trim();
      const value = part.slice(i + 1).trim();
      if (key === "t") {
        if (timestamp !== null || !/^\\d+$/.test(value)) return false;
        timestamp = Number(value);
      } else if (key === "v1") {
        const colon = value.indexOf(":");
        if (colon >= 0) signatures.push(value.slice(colon + 1));
      }
    }
    if (timestamp !== null && Math.abs(Math.floor(Date.now()/1000)-timestamp)<=300) {
      const expected = crypto.createHmac("sha512", webhookSecret).update(`${timestamp}.`).update(rawBody).digest();
      if (signatures.some(hex => {
        if (!/^[0-9a-f]{128}$/i.test(hex)) return false;
        const supplied = Buffer.from(hex,"hex");
        return supplied.length===expected.length && crypto.timingSafeEqual(expected,supplied);
      })) return true;
    }
  }
  // Deprecated x-paystack-signature: raw-body HMAC using the API secret key.
  if (typeof legacyHeader !== "string" || !legacySecret || !/^[0-9a-f]{128}$/i.test(legacyHeader.trim())) return false;
  const expected = crypto.createHmac("sha512",legacySecret).update(rawBody).digest();
  const supplied = Buffer.from(legacyHeader.trim(),"hex");
  return supplied.length===expected.length && crypto.timingSafeEqual(expected,supplied);
}
async function updateSuccessfulPaystackPayment(reference, data) {
  const found = await db.query("SELECT * FROM payments WHERE provider_reference=$1", [reference]);
  if (!found.rowCount) return false;
  const payment = found.rows[0];
  if (data.status !== "success" || Number(data.amount) !== Number(payment.amount_subunit) || data.currency !== payment.currency.trim()) return false;
  if (payment.status === "success") return true;
  const receipt = `BFH-${String(reference).slice(-12).toUpperCase()}`;
  await db.query("UPDATE payments SET status='success',provider_transaction_id=$2,paid_at=now(),provider_payload=$3,updated_at=now() WHERE provider_reference=$1 AND status<>'success'",
    [reference, String(data.id || ""), JSON.stringify(data)]);
  if (payment.donation_id) {
    await db.query("UPDATE donations SET status='success',provider_reference=$2,receipt_number=COALESCE(receipt_number,$3) WHERE id=$1",
      [payment.donation_id, reference, receipt]);
  }
  return true;
}


app.post("/api/payments/paystack/initialize", authenticate, async (req,res) => {
  const schema = z.object({
    amountKes:z.number().finite().min(1).max(1000000),
    campaignId:z.string().uuid().optional(),
    category:z.enum(["development","education","scholarships","welfare","bereavement","medical_emergencies","events","heritage","special_projects","family_contribution"]),
    paymentMethod:z.enum(["checkout","mpesa_stk"]).default("checkout"),
    phone:z.string().optional(),
    anonymous:z.boolean().default(false)
  });
  const parsed=schema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:parsed.error.flatten()});
  if(parsed.data.paymentMethod==="mpesa_stk"&&parsed.data.amountKes>150000)return res.status(400).json({error:"M-Pesa contributions are limited to KES 150,000 per payment. Use another available option or split the amount."});
  if(!process.env.PAYSTACK_SECRET_KEY)return res.status(503).json({error:"Payment service is temporarily unavailable"});
  const account=await db.query(`SELECT m.id,m.verified_email,m.verified_phone,m.first_name,m.last_name
    FROM user_accounts u JOIN family_members m ON m.id=u.member_id
    WHERE u.id=$1 AND u.is_active=true AND m.status='active'`,[req.auth.sub]);
  if(!account.rowCount||!account.rows[0].verified_email)return res.status(400).json({error:"A verified email address is required to start a secure payment"});
  const member=account.rows[0];
  let campaign=null;
  if(parsed.data.campaignId){
    const foundCampaign=await db.query("SELECT id,title,scope,branch_id FROM contribution_campaigns WHERE id=$1 AND status='approved' AND (starts_at IS NULL OR starts_at<=now()) AND (ends_at IS NULL OR ends_at>now())",[parsed.data.campaignId]);
    if(!foundCampaign.rowCount)return res.status(404).json({error:"This contribution campaign is not currently accepting payments"});
    campaign=foundCampaign.rows[0];
    if(campaign.scope==="branch"){
      const branch=await db.query("SELECT branch_id FROM family_members WHERE id=$1",[member.id]);
      if(!branch.rowCount||branch.rows[0].branch_id!==campaign.branch_id)return res.status(403).json({error:"This campaign is limited to its family branch"});
    }
  }
  const familyProfile=await db.query("SELECT family_name FROM general_family_profile WHERE id=1");
  const accountName=familyProfile.rows[0]?.family_name||"Barkalmo Family";
  const amountKes=Number(parsed.data.amountKes.toFixed(2));
  const amountSubunit=Math.round(amountKes*100);
  let phone=String(parsed.data.phone||member.verified_phone||"").replace(/[^0-9]/g,"");
  if(phone.startsWith("0"))phone="254"+phone.slice(1);
  if(phone.startsWith("7")||phone.startsWith("1"))phone="254"+phone;
  if(parsed.data.paymentMethod==="mpesa_stk"&&!/^254[17]\d{8}$/.test(phone))
    return res.status(400).json({error:"Enter a valid Kenyan M-PESA number, for example 07XXXXXXXX"});
  const reference=`BARKALMO-${crypto.randomBytes(12).toString("hex")}`;
  const donation=await db.query(`INSERT INTO donations(donor_member_id,donor_name,anonymous,category,amount,currency,payment_method,status,campaign_id)
    VALUES($1,$2,$3,$4,$5,'KES',$6,'pending',$7) RETURNING id`,
    [member.id,parsed.data.anonymous?null:`${member.first_name} ${member.last_name}`,parsed.data.anonymous,parsed.data.category,amountKes,parsed.data.paymentMethod,parsed.data.campaignId||null]);
  const payment=await db.query(`INSERT INTO payments(member_id,donation_id,category,payment_method,amount_kes,amount_subunit,currency,provider,provider_reference,customer_email)
    VALUES($1,$2,$3,$4,$5,$6,'KES','paystack',$7,$8) RETURNING id`,
    [member.id,donation.rows[0].id,parsed.data.category,parsed.data.paymentMethod,amountKes,amountSubunit,reference,member.verified_email]);
  try{
    const isMpesa=parsed.data.paymentMethod==="mpesa_stk";
    const endpoint=isMpesa?"https://api.paystack.co/charge":"https://api.paystack.co/transaction/initialize";
    const body=isMpesa?{
      email:member.verified_email,amount:amountSubunit,currency:"KES",reference,
      mobile_money:{phone,provider:"mpesa"},
      metadata:{payment_id:payment.rows[0].id,donation_id:donation.rows[0].id,member_id:member.id,category:parsed.data.category,campaign_id:parsed.data.campaignId||null,account_name:accountName,custom_fields:[{display_name:"Account name",variable_name:"account_name",value:accountName}]}
    }:{
      email:member.verified_email,amount:amountSubunit,currency:"KES",reference,label:accountName,channels:["card","mobile_money"],
      callback_url:process.env.PAYSTACK_CALLBACK_URL||`${req.protocol}://${req.get("host")}/member-portal.html#contributions`,
      metadata:{payment_id:payment.rows[0].id,donation_id:donation.rows[0].id,member_id:member.id,category:parsed.data.category}
    };
    const response=await fetch(endpoint,{method:"POST",headers:{Authorization:`Bearer ${process.env.PAYSTACK_SECRET_KEY}`,"Content-Type":"application/json"},body:JSON.stringify(body)});
    const result=await response.json();
    if(!response.ok||!result.status||!result.data?.reference){
      await db.query("UPDATE payments SET status='failed',provider_payload=$2,updated_at=now() WHERE id=$1",[payment.rows[0].id,JSON.stringify(result)]);
      await db.query("UPDATE donations SET status='failed' WHERE id=$1",[donation.rows[0].id]);
      return res.status(502).json({error:"Unable to start this payment. Please try again."});
    }
    const actualReference=result.data.reference;
    await db.query("UPDATE payments SET provider_reference=$2,authorization_url=$3,provider_payload=$4,updated_at=now() WHERE id=$1",
      [payment.rows[0].id,actualReference,result.data.authorization_url||null,JSON.stringify(result.data)]);
    res.status(201).json({reference:actualReference,authorization_url:result.data.authorization_url||null,access_code:result.data.access_code||null,
      status:result.data.status||"pending",instructions:isMpesa?"Check your phone and follow the M-PESA prompt to complete payment.":null,accountName,currency:"KES",amount:amountKes,paymentMethod:parsed.data.paymentMethod});
  }catch(error){console.error("Paystack initialization error",error);res.status(502).json({error:"Unable to connect to the payment service"});}
});
app.get("/api/payments/paystack/verify/:reference", authenticate, async (req,res) => {
  const reference = req.params.reference;
  const local = await db.query("SELECT * FROM payments WHERE provider_reference=$1 AND member_id=(SELECT member_id FROM user_accounts WHERE id=$2)",[reference,req.auth.sub]);
  if (!local.rowCount) return res.status(404).json({error:"Payment not found"});
  if (!process.env.PAYSTACK_SECRET_KEY) return res.status(503).json({error:"Payment service is temporarily unavailable"});
  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,{headers:{Authorization:`Bearer ${process.env.PAYSTACK_SECRET_KEY}`}});
    const result = await response.json();
    if (!response.ok || !result.status || !result.data) return res.status(502).json({error:"Unable to verify this payment right now"});
    const data=result.data;
    const amountMatches=Number(data.amount)===Number(local.rows[0].amount_subunit);
    const currencyMatches=data.currency===local.rows[0].currency.trim();
    if(data.status==="success" && amountMatches && currencyMatches) {
      await updateSuccessfulPaystackPayment(reference,data);
      return res.json({status:"success",reference,amount:local.rows[0].amount_kes,currency:"KES",message:"Payment verified"});
    }
    const status=["failed","abandoned","reversed"].includes(data.status)?data.status:"pending";
    if(status!=="pending") {
      await db.query("UPDATE payments SET status=$2,provider_payload=$3,updated_at=now() WHERE provider_reference=$1 AND status<>'success'",[reference,status,JSON.stringify(data)]);
      await db.query("UPDATE donations SET status=$2 WHERE id=$1",[local.rows[0].donation_id,status]);
    }
    res.json({status,reference,message:"Payment is not yet confirmed"});
  } catch(error) {
    console.error("Paystack verification error",error);
    res.status(502).json({error:"Unable to verify this payment right now"});
  }
});
app.post("/api/payments/paystack/webhook", async (req,res) => {
  if(!verifyPaystackWebhookSignature(req.body,req.get("paystack-signature"),process.env.PAYSTACK_WEBHOOK_SECRET,req.get("x-paystack-signature"),process.env.PAYSTACK_SECRET_KEY))
    return res.status(401).send("Invalid Paystack signature");
  let event;
  try { event=JSON.parse(req.body.toString("utf8")); }
  catch { return res.status(400).send("Invalid webhook payload"); }
  if(event.event==="charge.success" && event.data?.reference) {
    try {
      await updateSuccessfulPaystackPayment(event.data.reference,event.data);
      return res.sendStatus(200);
    } catch(error) {
      console.error("Payment webhook processing error",error);
      return res.sendStatus(500);
    }
  }
  res.sendStatus(200);
});

// One-time first-superadmin setup. The setup token is stored only in Render env vars.
app.post("/api/auth/initial-admin-setup", rateLimit({windowMs:15*60*1000,limit:5}), async (req,res) => {
  const supplied=String(req.get("x-admin-setup-token")||"");
  const expected=String(process.env.ADMIN_SETUP_TOKEN||"");
  if(!expected || supplied.length!==expected.length ||
    !crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))
    return res.status(404).json({error:"Setup is unavailable"});
  const p=z.object({
    email:z.string().email().max(254),
    firstName:z.string().min(1).max(100),
    lastName:z.string().min(1).max(100),
    dateOfBirth:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    password:z.string().min(14).max(200)
  }).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:"Check the details and use a password of at least 14 characters"});
  const d=p.data;
  const client=await db.pool.connect();
  try{
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('bfhms_initial_superadmin_setup'))");
    const existing=await client.query("SELECT id FROM user_accounts WHERE role='system_admin' LIMIT 1");
    if(existing.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"Initial setup has already been completed"});}
    const member=await client.query(`INSERT INTO family_members(first_name,last_name,date_of_birth,private_email,status)
      VALUES($1,$2,$3,$4,'active') RETURNING id`,[d.firstName,d.lastName,d.dateOfBirth,d.email.toLowerCase()]);
    const hash=await bcrypt.hash(d.password,12);
    const account=await client.query(`INSERT INTO user_accounts(member_id,role,is_active,password_hash)
      VALUES($1,'system_admin',true,$2) RETURNING id`,[member.rows[0].id,hash]);
    await client.query("INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,details) VALUES($1,'INITIAL_SUPERADMIN_BOOTSTRAPPED','user_account',$1,$2)",
      [account.rows[0].id,JSON.stringify({email:d.email.toLowerCase(),member_id:member.rows[0].id})]);
    await client.query("COMMIT");
    res.status(201).json({message:"Superadmin created. Sign in using your email and the password you just set."});
  }catch(error){await client.query("ROLLBACK");console.error("Initial admin setup failed",error);res.status(500).json({error:"Unable to complete initial setup"});}
  finally{client.release();}
});

app.get("/api/health", async (req,res) => {
  try { await db.query("SELECT 1"); res.json({status:"ok",database:"connected",version:"1.8.2"}); }
  catch { res.status(503).json({status:"degraded",database:"unavailable"}); }
});
// Shared password authentication for superadmins and appointed officials.
app.post("/api/auth/password-login", rateLimit({windowMs:15*60*1000,limit:8}), async(req,res)=>{
 const p=z.object({email:z.string().email().max(254),password:z.string().min(1).max(200)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter a valid email and password"});
 const found=await db.query(`SELECT u.id,u.role,u.member_id,u.password_hash FROM user_accounts u
 JOIN family_members m ON m.id=u.member_id
 WHERE lower(COALESCE(m.verified_email,m.private_email))=lower($1) AND u.is_active=true AND m.status='active' LIMIT 1`,[p.data.email]);
 if(!found.rowCount||!found.rows[0].password_hash||!(await bcrypt.compare(p.data.password,found.rows[0].password_hash)))
  return res.status(401).json({error:"Invalid email or password"});
 const user=found.rows[0],token=signToken(user);
 await audit(user.id,"PASSWORD_LOGIN","user_account",user.id,{role:user.role});
 res.json({token,role:user.role});
});
// First password setup for superadmin and appointed non-member officials.
// Birth year is used only once, and only while no password hash exists.
app.post("/api/auth/initial-password",rateLimit({windowMs:60*60*1000,limit:5}),async(req,res)=>{
 const p=z.object({email:z.string().email().max(254),birthYear:z.string().regex(/^\d{4}$/),password:z.string().min(14).max(200)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:"Enter a valid email, four-digit birth year and password of at least 14 characters"});
 const found=await db.query(`SELECT u.id,u.role,u.member_id,u.password_hash,EXTRACT(YEAR FROM m.date_of_birth)::int AS birth_year
 FROM user_accounts u JOIN family_members m ON m.id=u.member_id
 WHERE lower(COALESCE(m.verified_email,m.private_email))=lower($1) AND u.is_active=true AND m.status='active'
 AND u.role<>'member' LIMIT 1`,[p.data.email]);
 if(!found.rowCount||found.rows[0].password_hash||String(found.rows[0].birth_year)!==p.data.birthYear)
  return res.status(400).json({error:"Password setup is unavailable. Check the registered details or contact the family administrator."});
 const hash=await bcrypt.hash(p.data.password,12);
 const saved=await db.query("UPDATE user_accounts SET password_hash=$2 WHERE id=$1 AND password_hash IS NULL RETURNING id,role,member_id",[found.rows[0].id,hash]);
 if(!saved.rowCount)return res.status(409).json({error:"A password has already been set. Please sign in instead."});
 await audit(saved.rows[0].id,"INITIAL_OFFICIAL_PASSWORD_SET","user_account",saved.rows[0].id,{role:saved.rows[0].role});
 res.status(201).json({message:"Password created. You can now sign in using your email and password."});
});
app.post("/api/auth/admin-login", async (req,res) => {
  const parsed=z.object({email:z.string().email().max(254),password:z.string().min(1).max(200)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:"Enter a valid email and password"});
  const found=await db.query(`SELECT u.id,u.role,u.member_id,u.password_hash
    FROM user_accounts u JOIN family_members m ON m.id=u.member_id
    WHERE lower(m.private_email)=lower($1) AND u.role='system_admin' AND u.is_active=true AND m.status='active'
    LIMIT 1`,[parsed.data.email]);
  const valid=found.rowCount && found.rows[0].password_hash && await bcrypt.compare(parsed.data.password,found.rows[0].password_hash);
  if(!valid)return res.status(401).json({error:"Invalid administrator credentials"});
  const user=found.rows[0];
  const token=signToken(user);
  await audit(user.id,"ADMIN_PASSWORD_LOGIN","user_account",user.id);
  res.json({token,role:user.role});
});
app.post("/api/auth/admin-change-password",authenticate,allow("system_admin"),async(req,res)=>{
  const p=z.object({currentPassword:z.string().min(1),newPassword:z.string().min(14).max(200)}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:"New password must be at least 14 characters"});
  const r=await db.query("SELECT password_hash FROM user_accounts WHERE id=$1 AND role='system_admin' AND is_active=true",[req.auth.sub]);
  if(!r.rowCount||!r.rows[0].password_hash||!(await bcrypt.compare(p.data.currentPassword,r.rows[0].password_hash)))return res.status(401).json({error:"Current password is incorrect"});
  const hash=await bcrypt.hash(p.data.newPassword,12);
  await db.query("UPDATE user_accounts SET password_hash=$2 WHERE id=$1",[req.auth.sub,hash]);
  await audit(req.auth.sub,"ADMIN_PASSWORD_CHANGED","user_account",req.auth.sub);
  res.json({message:"Administrator password changed. Sign in again after signing out."});
});
app.post("/api/auth/request-otp", async (req,res) => {
  const schema = z.object({ firstName:z.string().min(1), dateOfBirth:z.string().regex(/^\\d{4}-\\d{2}-\\d{2}$/), channel:z.enum(["email","phone"]).default("email") });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:"Enter a valid first name and date of birth"});
  const {firstName,dateOfBirth,channel} = parsed.data;
  const result = await db.query(`SELECT u.id,u.role,u.member_id,m.first_name,m.verified_email,m.verified_phone
     FROM user_accounts u JOIN family_members m ON m.id=u.member_id
     WHERE lower(m.first_name)=lower($1) AND m.date_of_birth=$2 AND m.status='active' AND u.is_active=true AND u.role='member' LIMIT 1`, [firstName,dateOfBirth]);
  const generic = {message:"If the details match an active verified account, a one-time code will be sent."};
  if (!result.rowCount) return res.json(generic);
  const user = result.rows[0];
  // SMS is deliberately not attempted until an SMS provider is configured.
  if (channel !== "email" || !user.verified_email || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM) return res.json(generic);
  const code = String(crypto.randomInt(100000,1000000));
  const expiresMinutes = Number(process.env.OTP_EXPIRY_MINUTES||5);
  const key = String(user.id);
  otpStore.set(key, {hash:crypto.createHash("sha256").update(code).digest("hex"),expires:Date.now()+expiresMinutes*60000,attempts:0});
  try {
    await sendOtpEmail(user.verified_email,user.first_name,code,expiresMinutes);
  } catch(error) {
    otpStore.delete(key);
    console.error("OTP email delivery failed:", error.message);
    return res.json(generic);
  }
  res.json(generic);
});
app.post("/api/auth/verify-otp", async (req,res) => {
  const { firstName,dateOfBirth,code } = req.body || {};
  if (!firstName || !dateOfBirth || !/^\d{6}$/.test(String(code||""))) return res.status(400).json({error:"Invalid verification details"});
  const found = await db.query(`SELECT u.id,u.role,u.member_id FROM user_accounts u JOIN family_members m ON m.id=u.member_id
     WHERE lower(m.first_name)=lower($1) AND m.date_of_birth=$2 AND m.status='active' AND u.role='member' LIMIT 1`, [clean(firstName),dateOfBirth]);
  if (!found.rowCount) return res.status(401).json({error:"Unable to verify account"});
  const entry = otpStore.get(String(found.rows[0].id));
  const hash = crypto.createHash("sha256").update(String(code)).digest("hex");
  if (!entry || entry.expires < Date.now() || entry.attempts >= 5 || entry.hash !== hash) {
    if (entry) entry.attempts++;
    return res.status(401).json({error:"Invalid or expired code"});
  }
  otpStore.delete(String(found.rows[0].id));
  const token = signToken(found.rows[0]);
  await audit(found.rows[0].id,"LOGIN","user_account",found.rows[0].id);
  res.json({token,role:found.rows[0].role});
});
app.get("/api/me", authenticate, async (req,res) => {
  const r = await db.query("SELECT u.id,u.role,m.*,b.name AS branch_name FROM user_accounts u JOIN family_members m ON m.id=u.member_id LEFT JOIN family_branches b ON b.id=m.branch_id WHERE u.id=$1",[req.auth.sub]);
  if (!r.rowCount) return res.status(404).json({error:"Profile not found"});
  const permissions=await db.query(`SELECT DISTINCT permission FROM (
    SELECT rp.permission FROM role_permissions rp WHERE rp.role=$1 AND rp.granted=true
    UNION
    SELECT ap.permission FROM account_permissions ap WHERE ap.user_id=$2 AND ap.granted=true
  ) p EXCEPT SELECT ap.permission FROM account_permissions ap WHERE ap.user_id=$2 AND ap.granted=false`,[r.rows[0].role,r.rows[0].id]);
  res.json({...r.rows[0],permissions:permissions.rows.map(x=>x.permission)});
});
app.get("/api/members", authenticate, async (req,res) => {
  const r = await db.query(`SELECT id,member_number,first_name,last_name,preferred_name,profile_photo_url,branch_id,generation_number,
     leadership_badge,public_bio FROM family_members WHERE status='active'
     ORDER BY date_of_birth ASC NULLS LAST, generation_number ASC, last_name, first_name`);
  res.json(r.rows);
});
app.get("/api/members/lifecycle",authenticate,authorize("members.read"),async(req,res)=>{
  const r=await db.query(`SELECT id,member_number,first_name,last_name,date_of_birth,date_of_death,status,branch_id,generation_number,created_at,updated_at
    FROM family_members ORDER BY date_of_birth ASC,generation_number,last_name,first_name`);
  res.json(r.rows);
});
function isValidCalendarDate(value){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(value+"T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;
}
app.post("/api/members", authenticate, authorize("members.manage"), async (req,res) => {
  const today=new Date().toISOString().slice(0,10);
  const s = z.object({first_name:z.string().trim().min(1).max(100),last_name:z.string().trim().min(1).max(100),date_of_birth:z.string().refine(isValidCalendarDate,"Use a real date in YYYY-MM-DD format").refine(v=>v<=today,"Date of birth cannot be in the future"),branch_id:z.string().uuid().optional(),generation_number:z.number().int().positive().default(1),parent_member_id:z.string().uuid().optional(),gender:z.enum(["female","male","other","undisclosed"]).default("undisclosed")});
  const p=s.safeParse(req.body); if(!p.success) return res.status(400).json({error:p.error.flatten()});
  const d=p.data;
  const r=await db.query(`INSERT INTO family_members(first_name,last_name,date_of_birth,branch_id,generation_number,parent_member_id,gender,status)
    VALUES($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
    [d.first_name,d.last_name,d.date_of_birth,d.branch_id||null,d.generation_number,d.parent_member_id||null,d.gender]);
  await audit(req.auth.sub,"MEMBER_REGISTRATION_CREATED","family_member",r.rows[0].id);
  res.status(201).json(r.rows[0]);
});
app.patch("/api/members/:id/lifecycle",authenticate,authorize("members.manage"),async(req,res)=>{
  const p=z.object({status:z.enum(["active","suspended","deceased","archived"]),date_of_death:z.string().nullable().optional()}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const d=p.data;
  if(d.status==="deceased"&&(!d.date_of_death||!isValidCalendarDate(d.date_of_death)))return res.status(400).json({error:"A valid full date of death is required for a deceased member"});
  if(d.status!=="deceased"&&d.date_of_death)return res.status(400).json({error:"Only deceased records may have a date of death"});
  const death=d.status==="deceased"?d.date_of_death:null;
  const r=await db.query(`UPDATE family_members SET status=$2,date_of_death=$3::date,updated_at=now()
    WHERE id=$1 AND ($3::date IS NULL OR ($3::date>=date_of_birth AND $3::date<=CURRENT_DATE))
    RETURNING id,first_name,last_name,date_of_birth,date_of_death,status`,[req.params.id,d.status,death]);
  if(!r.rowCount){
    const exists=await db.query("SELECT id FROM family_members WHERE id=$1",[req.params.id]);
    if(!exists.rowCount)return res.status(404).json({error:"Member not found"});
    return res.status(400).json({error:"Date of death must be on or after birth and cannot be in the future"});
  }
  await audit(req.auth.sub,"MEMBER_LIFECYCLE_UPDATED","family_member",req.params.id);
  res.json(r.rows[0]);
});
app.patch("/api/members/:id/activate", authenticate, allow("system_admin"), async (req,res) => {
  const r=await db.query("UPDATE family_members SET status='active',updated_at=now() WHERE id=$1 RETURNING id,status",[req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:"Member not found"});
  await audit(req.auth.sub,"MEMBER_ACTIVATED","family_member",req.params.id); res.json(r.rows[0]);
});
app.get("/api/leadership", (req,res,next) => req.query.public === "true" ? next() : authenticate(req,res,next), async (req,res) => {
  const publicOnly = req.query.public === "true";
  const sql = `SELECT lt.id,lt.position_id,lp.title AS office,lt.office_level,lt.branch_id,lt.member_id,
    fm.first_name,fm.last_name,
    CASE WHEN fm.photo_public_consent THEN fm.profile_photo_url ELSE NULL END AS profile_photo_url,
    CASE WHEN fm.public_profile_consent THEN fm.public_bio ELSE NULL END AS public_bio,
    fm.generation_number,lt.term_start,lt.term_end,
    lt.status,lt.public_visible,lt.consent_public,lt.predecessor_term_id,lt.successor_term_id,fb.name AS branch_name
    FROM leadership_terms lt JOIN leadership_positions lp ON lp.id=lt.position_id
    JOIN family_members fm ON fm.id=lt.member_id LEFT JOIN family_branches fb ON fb.id=lt.branch_id
    WHERE lt.status IN ('current','acting') ${publicOnly ? "AND lt.public_visible=true AND lt.consent_public=true" : ""}
    ORDER BY lt.office_level,lp.sort_order,fb.name,fm.date_of_birth ASC NULLS LAST`;
  const r=await db.query(sql); res.json(r.rows);
});
app.get("/api/leadership/history", authenticate, async (req,res) => {
  const r=await db.query(`SELECT t.id,p.title AS office,t.office_level,b.name AS branch_name,
    m.first_name,m.last_name,t.term_start,t.term_end,t.status,d.reason,d.transfer_date,
    d.public_summary,d.transferred_by_member_id,d.successor_member_id,d.resolution_reference
    FROM leadership_terms t JOIN leadership_positions p ON p.id=t.position_id
    JOIN family_members m ON m.id=t.member_id LEFT JOIN family_branches b ON b.id=t.branch_id
    LEFT JOIN leadership_departures d ON d.term_id=t.id ORDER BY t.term_start ASC`);
  res.json(r.rows);
});
app.post("/api/leadership/terms", authenticate, authorize("governance.appointments.propose"), async (req,res) => {
  const s=z.object({position_id:z.string().uuid(),member_id:z.string().uuid(),office_level:z.enum(["central","branch"]),branch_id:z.string().uuid().optional(),term_start:z.string(),status:z.enum(["current","acting"]).default("current"),public_visible:z.boolean().default(false),consent_public:z.boolean().default(false),transferred_by_member_id:z.string().uuid().optional(),predecessor_term_id:z.string().uuid().optional()});
  const p=s.safeParse(req.body); if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const d=p.data;
  const r=await db.query(`INSERT INTO leadership_terms(position_id,member_id,office_level,branch_id,term_start,status,public_visible,consent_public,transferred_by_member_id,predecessor_term_id,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [d.position_id,d.member_id,d.office_level,d.branch_id||null,d.term_start,d.status,d.public_visible,d.consent_public,d.transferred_by_member_id||null,d.predecessor_term_id||null,req.auth.sub]);
  await audit(req.auth.sub,"LEADERSHIP_TERM_CREATED","leadership_term",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.post("/api/leadership/terms/:id/close", authenticate, authorize("governance.appointments.propose"), async(req,res)=>{
  const s=z.object({reason:z.enum(["retired","deceased","resigned","forfeited","impeached","term_expired","other"]),transfer_date:z.string(),transferred_by_member_id:z.string().uuid().optional(),successor_member_id:z.string().uuid().optional(),public_summary:z.string().max(1000).optional(),resolution_reference:z.string().optional(),confidential_notes:z.string().optional()});
  const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const d=p.data;
  const c=await db.query("UPDATE leadership_terms SET status='former',term_end=$1,updated_at=now() WHERE id=$2 AND status IN ('current','acting') RETURNING id",[d.transfer_date,req.params.id]);
  if(!c.rowCount)return res.status(404).json({error:"Current leadership term not found"});
  const r=await db.query(`INSERT INTO leadership_departures(term_id,reason,transfer_date,transferred_by_member_id,successor_member_id,public_summary,resolution_reference,confidential_notes,recorded_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [req.params.id,d.reason,d.transfer_date,d.transferred_by_member_id||null,d.successor_member_id||null,d.public_summary||null,d.resolution_reference||null,d.confidential_notes||null,req.auth.sub]);
  await audit(req.auth.sub,"LEADERSHIP_SUCCESSION_RECORDED","leadership_term",req.params.id,{reason:d.reason});
  res.status(201).json(r.rows[0]);
});
app.post("/api/contact-requests", async(req,res)=>{
  const s=z.object({leader_term_id:z.string().uuid(),name:z.string().min(2),email:z.string().email().optional(),phone:z.string().optional(),message:z.string().min(5).max(3000)});
  const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const d=p.data;
  const r=await db.query(`INSERT INTO leader_contact_requests(leader_term_id,sender_name,sender_email,sender_phone,message)
    SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT 1 FROM leadership_terms WHERE id=$1 AND public_visible=true AND consent_public=true) RETURNING id`,
    [d.leader_term_id,d.name,d.email||null,d.phone||null,d.message]);
  if(!r.rowCount)return res.status(404).json({error:"Leader contact form unavailable"});
  res.status(201).json({message:"Contact request submitted",id:r.rows[0].id});
});
app.post("/api/messages", authenticate, async(req,res)=>{
  const s=z.object({recipient_member_id:z.string().uuid(),subject:z.string().max(160).optional(),body:z.string().min(1).max(5000)});
  const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const r=await db.query(`INSERT INTO internal_messages(sender_user_id,recipient_member_id,subject,body)
    VALUES($1,$2,$3,$4) RETURNING id,created_at`,[req.auth.sub,p.data.recipient_member_id,p.data.subject||null,p.data.body]);
  await audit(req.auth.sub,"MESSAGE_SENT","internal_message",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.get("/api/messages",authenticate,async(req,res)=>{
  const r=await db.query(`SELECT im.id,im.subject,im.body,im.created_at,im.read_at,
    sender.member_id AS sender_member_id,recipient.member_id AS recipient_member_id
    FROM internal_messages im JOIN user_accounts sender ON sender.id=im.sender_user_id
    JOIN user_accounts recipient ON recipient.member_id=im.recipient_member_id
    WHERE im.sender_user_id=$1 OR recipient.id=$1 ORDER BY im.created_at DESC LIMIT 100`,[req.auth.sub]);
  res.json(r.rows);
});

app.get("/api/payments/history", authenticate, async (req,res) => {
  const r = await db.query(`SELECT p.id,p.category,p.amount_kes,p.currency,p.status,p.provider_reference,p.created_at,d.receipt_number
    FROM payments p LEFT JOIN donations d ON d.id=p.donation_id
    WHERE p.member_id=(SELECT member_id FROM user_accounts WHERE id=$1)
    ORDER BY p.created_at DESC LIMIT 100`,[req.auth.sub]);
  res.json(r.rows);
});




/* Member-requested public contribution campaigns and live family totals. */
app.get("/api/contributions/campaigns",async(req,res)=>{
 const r=await db.query(`SELECT c.id,c.title,c.description,c.target_amount,c.currency,c.scope,c.branch_id,
   b.name AS branch_name,c.starts_at,c.ends_at,c.created_at,
   COALESCE(t.raised_amount,0)::numeric AS raised_amount,
   COALESCE(t.contributor_count,0)::int AS contributor_count,
   COALESCE(t.contribution_count,0)::int AS contribution_count,
   COALESCE(t.donors,'[]'::json) AS donors
  FROM contribution_campaigns c LEFT JOIN family_branches b ON b.id=c.branch_id
  LEFT JOIN LATERAL (
    SELECT SUM(d.amount) AS raised_amount,COUNT(DISTINCT d.donor_member_id) AS contributor_count,COUNT(*) AS contribution_count,
      COALESCE((
        SELECT json_agg(json_build_object('name',g.display_name,'amount',g.public_amount,'created_at',g.last_contribution_at)
                        ORDER BY g.last_contribution_at DESC)
        FROM (
          SELECT d2.donor_member_id,
            COALESCE(MAX(d2.donor_name) FILTER (WHERE d2.anonymous=false),'Family member') AS display_name,
            SUM(d2.amount) FILTER (WHERE d2.anonymous=false) AS public_amount,
            MAX(d2.created_at) AS last_contribution_at
          FROM donations d2
          WHERE d2.campaign_id=c.id AND d2.status='success'
          GROUP BY d2.donor_member_id
          HAVING BOOL_OR(d2.anonymous=false)
        ) g
      ),'[]'::json) AS donors
    FROM donations d WHERE d.campaign_id=c.id AND d.status='success'
  ) t ON true
  WHERE c.status='approved' AND (c.starts_at IS NULL OR c.starts_at<=now()) AND (c.ends_at IS NULL OR c.ends_at>now())
  ORDER BY c.created_at DESC LIMIT 100`);
 res.json(r.rows);
});
app.get("/api/contributions/summary",async(req,res)=>{
 const family=await db.query("SELECT COALESCE(SUM(amount),0)::numeric AS total,COUNT(*)::int AS payments,COUNT(DISTINCT donor_member_id)::int AS contributors FROM donations WHERE status='success'");
 const branches=await db.query(`SELECT b.id AS branch_id,b.name AS branch_name,COALESCE(SUM(d.amount),0)::numeric AS total,
   COUNT(d.id)::int AS payments,COUNT(DISTINCT d.donor_member_id)::int AS contributors
   FROM family_branches b LEFT JOIN family_members m ON m.branch_id=b.id
   LEFT JOIN donations d ON d.donor_member_id=m.id AND d.status='success'
   GROUP BY b.id,b.name ORDER BY total DESC,b.name`);
 const profile=await db.query("SELECT family_name FROM general_family_profile WHERE id=1");
 res.json({account_name:profile.rows[0]?.family_name||"Barkalmo Family",family:family.rows[0],branches:branches.rows});
});
app.post("/api/contributions/requests",authenticate,allow("member"),async(req,res)=>{
 const p=z.object({title:z.string().trim().min(5).max(160),description:z.string().trim().min(20).max(8000),
   target_amount:z.number().finite().positive().max(100000000),scope:z.enum(["family","branch"]).default("family"),
   ends_at:z.string().datetime().optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const member=await db.query("SELECT branch_id FROM family_members WHERE id=$1 AND status='active'",[req.auth.memberId]);
 if(!member.rowCount)return res.status(403).json({error:"An active family member record is required"});
 if(p.data.scope==="branch"&&!member.rows[0].branch_id)return res.status(400).json({error:"Your member profile has no assigned branch. Ask the secretary to update it first."});
 const r=await db.query(`INSERT INTO contribution_campaigns(title,description,target_amount,scope,branch_id,requested_by_member_id,requested_by_user_id,ends_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,title,status,created_at`,
   [p.data.title,p.data.description,p.data.target_amount,p.data.scope,p.data.scope==="branch"?member.rows[0].branch_id:null,req.auth.memberId,req.auth.sub,p.data.ends_at||null]);
 await audit(req.auth.sub,"CONTRIBUTION_CAMPAIGN_REQUESTED","contribution_campaign",r.rows[0].id,{scope:p.data.scope});
 res.status(201).json(r.rows[0]);
});
app.get("/api/contributions/my-requests",authenticate,async(req,res)=>{
 const r=await db.query("SELECT id,title,description,target_amount,scope,status,review_notes,created_at,approved_at FROM contribution_campaigns WHERE requested_by_member_id=$1 ORDER BY created_at DESC LIMIT 50",[req.auth.memberId]);
 res.json(r.rows);
});
app.get("/api/official/contribution-requests",authenticate,authorize("contributions.campaigns.manage"),async(req,res)=>{
 const r=await db.query(`SELECT c.*,m.first_name,m.last_name,m.member_number,b.name AS branch_name
   FROM contribution_campaigns c JOIN family_members m ON m.id=c.requested_by_member_id
   LEFT JOIN family_branches b ON b.id=c.branch_id
   WHERE c.status='pending_review' ORDER BY c.created_at ASC LIMIT 200`);
 res.json(r.rows);
});
app.post("/api/official/contribution-requests/:id/decision",authenticate,authorize("contributions.campaigns.manage"),async(req,res)=>{
 const p=z.object({decision:z.enum(["approve","decline"]),notes:z.string().max(2000).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const status=p.data.decision==="approve"?"approved":"declined";
 const r=await db.query(`UPDATE contribution_campaigns SET status=$2,review_notes=$3,approved_by_user_id=$4,
   approved_at=CASE WHEN $2='approved' THEN now() ELSE NULL END,updated_at=now()
   WHERE id=$1 AND status='pending_review' RETURNING id,title,status,approved_at`,
   [req.params.id,status,p.data.notes||null,req.auth.sub]);
 if(!r.rowCount)return res.status(404).json({error:"Request not found or already reviewed"});
 await audit(req.auth.sub,"CONTRIBUTION_CAMPAIGN_REVIEWED","contribution_campaign",req.params.id,{decision:p.data.decision});
 res.status(201).json(r.rows[0]);
});
app.get("/api/member/contributions",authenticate,async(req,res)=>{
 const own=await db.query("SELECT COALESCE(SUM(amount),0)::numeric AS total,COUNT(*)::int AS payments FROM donations WHERE donor_member_id=$1 AND status='success'",[req.auth.memberId]);
 const branch=await db.query(`SELECT COALESCE(SUM(d.amount),0)::numeric AS total FROM donations d
  JOIN family_members m ON m.id=d.donor_member_id WHERE m.branch_id=(SELECT branch_id FROM family_members WHERE id=$1) AND d.status='success'`,[req.auth.memberId]);
 const family=await db.query("SELECT COALESCE(SUM(amount),0)::numeric AS total FROM donations WHERE status='success'");
 const history=await db.query(`SELECT d.id,d.amount,d.category,d.status,d.created_at,d.receipt_number,c.title AS campaign_title
  FROM donations d LEFT JOIN contribution_campaigns c ON c.id=d.campaign_id
  WHERE d.donor_member_id=$1 ORDER BY d.created_at DESC LIMIT 100`,[req.auth.memberId]);
 res.json({member:own.rows[0],branch:branch.rows[0],family:family.rows[0],history:history.rows});
});

/* v1.8.2 governance, finance, welfare, event and delegated access APIs.
   system_admin bypasses all permission checks and remains the only unrestricted role. */
const PERMISSIONS = [
 "members.read","members.manage","governance.read","governance.vacancies.manage","governance.nominations.manage",
 "governance.assessments.read","governance.assessments.submit","governance.recommend","governance.appointments.propose",
 "finance.read","finance.transactions.manage","finance.contributions.manage","finance.approvals.submit","contributions.campaigns.manage",
 "welfare.read","welfare.requests.manage","welfare.reviews.submit","events.read","events.manage","events.attendance.manage",
 "disciplinary.read","disciplinary.cases.manage","announcements.manage","archives.manage","audit.read","settings.manage","permissions.manage"
];
// Officials may appoint assistants within their own office; superadmin retains control of all role and permission grants.
app.post("/api/official/assign-assistant",authenticate,async(req,res)=>{
 const p=z.object({member_id:z.string().uuid(),branch_id:z.string().uuid().nullable().optional(),notes:z.string().max(1000).optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});
 if(req.auth.role==="member"||req.auth.role==="system_admin")return res.status(403).json({error:"This action is for delegated officials. Superadmin uses the central authority panel."});
 const member=await db.query("SELECT id,status FROM family_members WHERE id=$1",[p.data.member_id]);
 if(!member.rowCount||member.rows[0].status!=="active")return res.status(404).json({error:"An active family member is required."});
 const account=await db.query("SELECT id,role FROM user_accounts WHERE member_id=$1 AND is_active=true",[p.data.member_id]);
 if(!account.rowCount)return res.status(409).json({error:"The member needs an active login account before an assistant role can be assigned."});
 if(account.rows[0].role==="system_admin")return res.status(403).json({error:"Superadmin accounts cannot be delegated or reassigned."});
 if(account.rows[0].role!=="member"&&account.rows[0].role!==req.auth.role)return res.status(409).json({error:"This member already holds a different official role. Ask the superadmin to review the appointment."});
 if(account.rows[0].role==="member")await db.query("UPDATE user_accounts SET role=$2 WHERE id=$1",[account.rows[0].id,req.auth.role]);
 const r=await db.query(`INSERT INTO official_delegations(delegator_user_id,delegate_user_id,office_role,branch_id,notes)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(delegator_user_id,delegate_user_id,office_role)
 DO UPDATE SET branch_id=EXCLUDED.branch_id,notes=EXCLUDED.notes,active=true,updated_at=now() RETURNING *`,
 [req.auth.sub,account.rows[0].id,req.auth.role,p.data.branch_id||null,p.data.notes||null]);
 await audit(req.auth.sub,"OFFICIAL_ASSISTANT_ASSIGNED","official_delegation",r.rows[0].id,{office_role:req.auth.role,delegate_user_id:account.rows[0].id});
 res.status(201).json({message:"Assistant recorded under your office. The superadmin retains control of their exact permissions.",delegation:r.rows[0]});
});
app.get("/api/official/assistants",authenticate,async(req,res)=>{
 const r=await db.query(`SELECT d.id,d.office_role,d.branch_id,d.active,d.created_at,m.first_name,m.last_name,m.member_number
 FROM official_delegations d JOIN user_accounts u ON u.id=d.delegate_user_id JOIN family_members m ON m.id=u.member_id
 WHERE d.delegator_user_id=$1 ORDER BY d.created_at DESC`,[req.auth.sub]);res.json(r.rows);
});
app.get("/api/admin/official-previews",authenticate,allow("system_admin"),async(req,res)=>{
 const result=await db.query(`
  SELECT u.id AS account_id,u.role,u.is_active,m.id AS member_id,m.first_name,m.last_name,m.preferred_name,m.member_number,m.branch_id,b.name AS branch_name,
   COALESCE((SELECT json_agg(x.permission ORDER BY x.permission) FROM (
    SELECT rp.permission FROM role_permissions rp WHERE rp.role=u.role AND rp.granted=true
    UNION SELECT ap.permission FROM account_permissions ap WHERE ap.user_id=u.id AND ap.granted=true
    EXCEPT SELECT ap.permission FROM account_permissions ap WHERE ap.user_id=u.id AND ap.granted=false
   ) x),'[]'::json) AS permissions,
   (SELECT json_agg(json_build_object('office_role',d.office_role,'branch_id',d.branch_id,'branch_name',db.name,'active',d.active) ORDER BY d.created_at DESC)
    FROM official_delegations d LEFT JOIN family_branches db ON db.id=d.branch_id
    WHERE d.delegate_user_id=u.id AND d.active=true) AS delegations
  FROM user_accounts u JOIN family_members m ON m.id=u.member_id
  LEFT JOIN family_branches b ON b.id=m.branch_id
  WHERE u.role NOT IN ('member','system_admin') AND u.is_active=true
  ORDER BY u.role,m.last_name,m.first_name
 `);
 res.json(result.rows);
});
// Read-only member directory for authorised officials and system administrators.
app.get("/api/official/member-directory",authenticate,authorize("members.read"),async(req,res)=>{
 const q=String(req.query.q||"").trim().slice(0,120);
 const branch=String(req.query.branch_id||"").trim();
 const role=String(req.query.role||"").trim();
 const sort=String(req.query.sort||"name_asc");
 const order=({name_asc:"m.last_name ASC,m.first_name ASC",name_desc:"m.last_name DESC,m.first_name DESC",branch_asc:"b.branch_code ASC NULLS LAST,m.last_name ASC",branch_desc:"b.branch_code DESC NULLS LAST,m.last_name ASC",role_asc:"u.role ASC NULLS LAST,m.last_name ASC",role_desc:"u.role DESC NULLS LAST,m.last_name ASC"})[sort]||"m.last_name ASC,m.first_name ASC";
 const values=[],where=["m.status<>'archived'","(u.role IS DISTINCT FROM 'system_admin')"];
 if(q){values.push("%"+q+"%");where.push("(m.first_name ILIKE $"+values.length+" OR m.last_name ILIKE $"+values.length+" OR COALESCE(m.preferred_name,'') ILIKE $"+values.length+" OR m.id::text ILIKE $"+values.length+" OR COALESCE(u.id::text,'') ILIKE $"+values.length+" OR COALESCE(m.member_number,'') ILIKE $"+values.length+" OR COALESCE(b.branch_code,'') ILIKE $"+values.length+" OR COALESCE(b.id::text,'') ILIKE $"+values.length+")");}
 if(branch){values.push(branch);where.push("m.branch_id=$"+values.length);}
 if(role){values.push(role);where.push("u.role=$"+values.length);}
 const result=await db.query(`SELECT m.id AS member_id,m.member_number,m.first_name,m.last_name,m.preferred_name,m.status,m.branch_id,b.branch_code,b.name AS branch_name,u.id AS user_id,u.role,u.is_active AS account_active
 FROM family_members m LEFT JOIN family_branches b ON b.id=m.branch_id LEFT JOIN user_accounts u ON u.member_id=m.id
 WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT 1000`,values);
 res.json(result.rows);
});
// Full read-only member-portal inspection for system administrators. Every access is audited.
app.get("/api/admin/members/:id/portal-preview",authenticate,allow("system_admin"),async(req,res)=>{
 const member=await db.query(`SELECT m.id,m.member_number,m.first_name,m.last_name,m.preferred_name,m.gender,m.date_of_birth,m.verified_email,m.verified_phone,m.branch_id,m.generation_number,m.parent_member_id,m.household_label,m.leadership_badge,m.status,m.created_at,m.updated_at,m.date_of_death,b.name AS branch_name,b.branch_code,u.id AS user_id,u.role,u.is_active AS account_active
  FROM family_members m LEFT JOIN family_branches b ON b.id=m.branch_id
  LEFT JOIN user_accounts u ON u.member_id=m.id WHERE m.id=$1`,[req.params.id]);
 if(!member.rowCount)return res.status(404).json({error:"Member not found"});
 const m=member.rows[0];
 const [permissions,contributions,branchTotal,familyTotal,payments,campaignRequests,messages,notifications,leadership]=await Promise.all([
  m.user_id?db.query(`SELECT DISTINCT permission FROM (
   SELECT permission FROM role_permissions WHERE role=$1 AND granted=true
   UNION SELECT permission FROM account_permissions WHERE user_id=$2 AND granted=true
  ) p EXCEPT SELECT permission FROM account_permissions WHERE user_id=$2 AND granted=false`,[m.role,m.user_id]):Promise.resolve({rows:[]}),
  db.query(`SELECT COALESCE(SUM(amount) FILTER(WHERE status='success'),0)::numeric AS total,COUNT(*) FILTER(WHERE status='success')::int AS successful_payments,
   COUNT(*) FILTER(WHERE status<>'success')::int AS other_payments FROM donations WHERE donor_member_id=$1`,[m.id]),
  db.query(`SELECT COALESCE(SUM(d.amount),0)::numeric AS total FROM donations d JOIN family_members fm ON fm.id=d.donor_member_id WHERE fm.branch_id=$1 AND d.status='success'`,[m.branch_id]),
  db.query(`SELECT COALESCE(SUM(amount),0)::numeric AS total FROM donations WHERE status='success'`),
  db.query(`SELECT id,category,amount_kes,currency,status,provider_reference,created_at FROM payments WHERE member_id=$1 ORDER BY created_at DESC LIMIT 100`,[m.id]),
  db.query(`SELECT id,title,description,target_amount,scope,status,review_notes,created_at,approved_at FROM contribution_campaigns WHERE requested_by_member_id=$1 ORDER BY created_at DESC LIMIT 100`,[m.id]),
  db.query(`SELECT im.id,im.subject,im.body,im.created_at,im.read_at,
    CASE WHEN sender.member_id=$1 THEN 'sent' ELSE 'received' END AS direction,
    sm.first_name AS sender_first_name,sm.last_name AS sender_last_name,
    rm.first_name AS recipient_first_name,rm.last_name AS recipient_last_name
    FROM internal_messages im JOIN user_accounts sender ON sender.id=im.sender_user_id
    JOIN family_members sm ON sm.id=sender.member_id
    LEFT JOIN user_accounts recipient ON recipient.member_id=im.recipient_member_id
    LEFT JOIN family_members rm ON rm.id=im.recipient_member_id
    WHERE sender.member_id=$1 OR im.recipient_member_id=$1 ORDER BY im.created_at DESC LIMIT 100`,[m.id]),
  db.query(`SELECT id,title,body,read_at,created_at FROM system_notifications WHERE member_id=$1 ORDER BY created_at DESC LIMIT 100`,[m.id]),
  db.query(`SELECT t.id,p.title AS office,t.office_level,b.name AS branch_name,
    fm.first_name,fm.last_name,t.term_start,t.term_end,t.status
    FROM leadership_terms t JOIN leadership_positions p ON p.id=t.position_id
    JOIN family_members fm ON fm.id=t.member_id LEFT JOIN family_branches b ON b.id=t.branch_id
    WHERE t.member_id=$1 ORDER BY t.term_start DESC LIMIT 50`,[m.id])
 ]);
 const contributionHistory=await db.query(`SELECT d.id,d.amount,d.category,d.status,d.created_at,d.receipt_number,c.title AS campaign_title
  FROM donations d LEFT JOIN contribution_campaigns c ON c.id=d.campaign_id
  WHERE d.donor_member_id=$1 ORDER BY d.created_at DESC LIMIT 100`,[m.id]);
 await audit(req.auth.sub,"ADMIN_MEMBER_PORTAL_PREVIEWED","family_member",m.id,{member_number:m.member_number,sections:["profile","permissions","contributions","payments","campaign_requests","messages","notifications","leadership"]});
 res.json({profile:m,permissions:permissions.rows.map(x=>x.permission),contributions:{summary:contributions.rows[0],branch_total:branchTotal.rows[0]?.total||0,family_total:familyTotal.rows[0]?.total||0,history:contributionHistory.rows},payments:payments.rows,campaign_requests:campaignRequests.rows,messages:messages.rows,notifications:notifications.rows,leadership:leadership.rows,read_only:true});
});
app.get("/api/official/member-directory/:id",authenticate,authorize("members.read"),async(req,res)=>{
 const result=await db.query(`SELECT m.id AS member_id,m.member_number,m.first_name,m.last_name,m.preferred_name,m.status,m.branch_id,b.branch_code,b.name AS branch_name,m.generation_number,m.household_label,u.id AS user_id,u.role,u.is_active AS account_active
 FROM family_members m LEFT JOIN family_branches b ON b.id=m.branch_id LEFT JOIN user_accounts u ON u.member_id=m.id WHERE m.id=$1`,[req.params.id]);
 if(!result.rowCount)return res.status(404).json({error:"Member not found"});
 res.json(result.rows[0]);
});
app.get("/api/admin/permissions",authenticate,allow("system_admin"),async(req,res)=>{
 const roles=await db.query("SELECT role,permission,granted FROM role_permissions ORDER BY role,permission");
 const accounts=await db.query("SELECT ap.user_id,ap.permission,ap.granted,u.role,m.first_name,m.last_name FROM account_permissions ap JOIN user_accounts u ON u.id=ap.user_id JOIN family_members m ON m.id=u.member_id ORDER BY m.last_name");
 res.json({catalog:PERMISSIONS,roles:roles.rows,accounts:accounts.rows});
});
app.put("/api/admin/accounts/:id/permissions",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({permissions:z.array(z.object({permission:z.string().min(3).max(100),granted:z.boolean()})).max(100)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});
 if(req.params.id===req.auth.sub)return res.status(400).json({error:"The primary superadmin cannot restrict their own account."});
 const account=await db.query("SELECT id,role FROM user_accounts WHERE id=$1",[req.params.id]);
 if(!account.rowCount)return res.status(404).json({error:"Account not found"});
 if(account.rows[0].role==="system_admin")return res.status(400).json({error:"Create a separate delegated official account; superadmin rights cannot be edited here."});
 const client=await db.pool.connect();
 try{await client.query("BEGIN");for(const item of p.data.permissions){
  if(!PERMISSIONS.includes(item.permission))throw new Error("Unknown permission: "+item.permission);
  await client.query(`INSERT INTO account_permissions(user_id,permission,granted,granted_by,updated_at) VALUES($1,$2,$3,$4,now())
   ON CONFLICT(user_id,permission) DO UPDATE SET granted=EXCLUDED.granted,granted_by=EXCLUDED.granted_by,updated_at=now()`,
   [req.params.id,item.permission,item.granted,req.auth.sub]);
 }await client.query("COMMIT");}catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
 await audit(req.auth.sub,"ACCOUNT_PERMISSIONS_UPDATED","user_account",req.params.id,{permissions:p.data.permissions});
 res.json({message:"Official permissions updated",count:p.data.permissions.length});
});
app.put("/api/admin/roles/:role/permissions",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({permissions:z.array(z.object({permission:z.string().min(3).max(100),granted:z.boolean()})).max(100)}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});
 if(req.params.role==="system_admin")return res.status(400).json({error:"The superadmin role is unrestricted and cannot be reduced."});
 for(const item of p.data.permissions){
  if(!PERMISSIONS.includes(item.permission))return res.status(400).json({error:"Unknown permission: "+item.permission});
  await db.query(`INSERT INTO role_permissions(role,permission,granted,updated_by,updated_at) VALUES($1,$2,$3,$4,now())
   ON CONFLICT(role,permission) DO UPDATE SET granted=EXCLUDED.granted,updated_by=EXCLUDED.updated_by,updated_at=now()`,
   [req.params.role,item.permission,item.granted,req.auth.sub]);
 }
 await audit(req.auth.sub,"ROLE_PERMISSIONS_UPDATED","role",null,{role:req.params.role,permissions:p.data.permissions});
 res.json({message:"Role defaults updated"});
});
// Shared family identity data. Authenticated officials with governance read access can view it.
app.get("/api/family/profile",authenticate,authorize("governance.read"),async(req,res)=>{
 const r=await db.query("SELECT * FROM general_family_profile WHERE id=1");res.json(r.rows[0]||null);
});
app.put("/api/admin/family/profile",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({family_name:z.string().min(2).max(180),family_motto:z.string().max(300).optional(),family_history:z.string().max(12000).optional(),founding_date:z.string().optional(),country:z.string().max(100).optional(),county:z.string().max(100).optional(),headquarters:z.string().max(300).optional(),official_email:z.string().email().max(254).optional(),official_phone:z.string().max(40).optional(),constitution_summary:z.string().max(12000).optional(),central_leader_member_id:z.string().uuid().nullable().optional()}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});const d=p.data;
 const r=await db.query(`INSERT INTO general_family_profile(id,family_name,family_motto,family_history,founding_date,country,county,headquarters,official_email,official_phone,constitution_summary,central_leader_member_id,updated_by,updated_at)
 VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
 ON CONFLICT(id) DO UPDATE SET family_name=EXCLUDED.family_name,family_motto=EXCLUDED.family_motto,family_history=EXCLUDED.family_history,founding_date=EXCLUDED.founding_date,country=EXCLUDED.country,county=EXCLUDED.county,headquarters=EXCLUDED.headquarters,official_email=EXCLUDED.official_email,official_phone=EXCLUDED.official_phone,constitution_summary=EXCLUDED.constitution_summary,central_leader_member_id=EXCLUDED.central_leader_member_id,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING *`,
 [d.family_name,d.family_motto||null,d.family_history||null,d.founding_date||null,d.country||"Kenya",d.county||null,d.headquarters||null,d.official_email||null,d.official_phone||null,d.constitution_summary||null,d.central_leader_member_id||null,req.auth.sub]);
 await audit(req.auth.sub,"GENERAL_FAMILY_PROFILE_UPDATED","general_family_profile",null);res.json(r.rows[0]);
});
app.get("/api/family/branches",authenticate,authorize("governance.read"),async(req,res)=>{
 const r=await db.query(`SELECT b.id,b.name,b.description,b.branch_code,b.region,b.location,b.leader_member_id,b.contact_email,b.contact_phone,b.established_on,
 m.first_name AS leader_first_name,m.last_name AS leader_last_name
 FROM family_branches b LEFT JOIN family_members m ON m.id=b.leader_member_id ORDER BY b.name`);res.json(r.rows);
});
app.put("/api/admin/family/branches/:id",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({name:z.string().min(2).max(180).optional(),description:z.string().max(3000).optional(),branch_code:z.string().max(40).optional(),region:z.string().max(120).optional(),location:z.string().max(300).optional(),leader_member_id:z.string().uuid().nullable().optional(),contact_email:z.string().email().max(254).nullable().optional(),contact_phone:z.string().max(40).nullable().optional(),established_on:z.string().nullable().optional()}).strict().safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});const keys=Object.keys(p.data);if(!keys.length)return res.status(400).json({error:"No branch changes supplied"});
 const sets=[],vals=[];for(const [k,v] of Object.entries(p.data)){vals.push(v);sets.push(k+"=$"+vals.length)}sets.push("updated_at=now()");vals.push(req.params.id);
 const r=await db.query("UPDATE family_branches SET "+sets.join(",")+" WHERE id=$"+vals.length+" RETURNING *",vals);
 if(!r.rowCount)return res.status(404).json({error:"Branch not found"});await audit(req.auth.sub,"FAMILY_BRANCH_UPDATED","family_branch",req.params.id,{fields:keys});res.json(r.rows[0]);
});
app.get("/api/leadership/positions",authenticate,authorize("governance.read"),async(req,res)=>{const r=await db.query("SELECT id,title,department FROM leadership_positions WHERE active=true ORDER BY sort_order,title");res.json(r.rows);});
app.get("/api/governance/vacancies",authenticate,async(req,res)=>{
 const privileged=req.auth.role==="system_admin"; const r=await db.query("SELECT v.*,p.title AS position_title,b.name AS branch_name FROM governance_vacancies v JOIN leadership_positions p ON p.id=v.position_id LEFT JOIN family_branches b ON b.id=v.branch_id WHERE ($1=true OR v.status='open') ORDER BY v.created_at DESC LIMIT 200",[privileged]);res.json(r.rows);
});
app.post("/api/governance/vacancies",authenticate,authorize("governance.vacancies.manage"),async(req,res)=>{
 const p=z.object({position_id:z.string().uuid(),office_level:z.enum(["central","branch"]),branch_id:z.string().uuid().optional(),seats:z.number().int().min(1).max(20).default(1),description:z.string().min(10).max(5000),eligibility_criteria:z.array(z.string().min(2).max(500)).default([]),opens_at:z.string().optional(),closes_at:z.string().optional(),status:z.enum(["draft","open"]).default("draft")}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});const d=p.data;
 if(d.office_level==="branch"&&!d.branch_id)return res.status(400).json({error:"Branch vacancy requires a branch."});
 const r=await db.query(`INSERT INTO governance_vacancies(position_id,office_level,branch_id,seats,description,eligibility_criteria,opens_at,closes_at,status,created_by,confirmed_by)
 VALUES($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz,now()),$8,$9,$10,CASE WHEN $9='open' THEN $10 ELSE NULL END) RETURNING *`,
 [d.position_id,d.office_level,d.branch_id||null,d.seats,d.description,JSON.stringify(d.eligibility_criteria),d.opens_at||null,d.closes_at||null,d.status,req.auth.sub]);
 if(d.status==="open"){const members=await db.query("SELECT id FROM family_members WHERE status='active'");for(const m of members.rows)await db.query("INSERT INTO system_notifications(member_id,title,body) VALUES($1,$2,$3)",[m.id,"Leadership vacancy confirmed","A leadership vacancy is now open for nominations. Sign in to review eligibility and submit a nomination."]);}await audit(req.auth.sub,"VACANCY_CREATED","governance_vacancy",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.patch("/api/governance/vacancies/:id/status",authenticate,authorize("governance.vacancies.manage"),async(req,res)=>{
 const p=z.object({status:z.enum(["draft","open","screening","assessment","recommendation","approval","filled","cancelled"])}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("UPDATE governance_vacancies SET status=$2,confirmed_by=CASE WHEN $2='open' THEN $3 ELSE confirmed_by END,updated_at=now() WHERE id=$1 RETURNING *",[req.params.id,p.data.status,req.auth.sub]);
 if(!r.rowCount)return res.status(404).json({error:"Vacancy not found"});
 if(p.data.status==="open"){
  const members=await db.query("SELECT id FROM family_members WHERE status='active'");
  for(const m of members.rows)await db.query("INSERT INTO system_notifications(member_id,title,body) VALUES($1,$2,$3)",[m.id,"Leadership vacancy confirmed","A leadership vacancy is now open for nominations. Sign in to review eligibility and submit a nomination."]);
 }
 await audit(req.auth.sub,"VACANCY_STATUS_CHANGED","governance_vacancy",req.params.id,{status:p.data.status});res.json(r.rows[0]);
});
app.get("/api/governance/nominations",authenticate,async(req,res)=>{
 if(req.auth.role!=="system_admin"){const access=await db.query("SELECT permission,granted FROM (SELECT rp.permission,COALESCE(ap.granted,rp.granted,false) AS granted FROM user_accounts u JOIN role_permissions rp ON rp.role=u.role AND rp.permission=ANY($2::text[]) LEFT JOIN account_permissions ap ON ap.user_id=u.id AND ap.permission=rp.permission WHERE u.id=$1 UNION SELECT ap.permission,ap.granted FROM account_permissions ap WHERE ap.user_id=$1 AND ap.permission=ANY($2::text[])) effective",[req.auth.sub,["governance.assessments.read","governance.nominations.manage","governance.appointments.propose"]]);if(!access.rows.some(x=>x.granted))return res.status(403).json({error:"Governance assessment access required"});}
 const r=await db.query(`SELECT n.*,p.title AS position_title,v.status AS vacancy_status,m.first_name,m.last_name
 FROM leadership_nominations n JOIN leadership_positions p ON p.id=n.position_id JOIN family_members m ON m.id=n.member_id
 LEFT JOIN governance_vacancies v ON v.id=n.vacancy_id ORDER BY n.created_at DESC LIMIT 300`);res.json(r.rows);
});
app.post("/api/governance/vacancies/:id/nominate",authenticate,async(req,res)=>{
 const p=z.object({statement:z.string().min(30).max(5000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const v=await db.query("SELECT * FROM governance_vacancies WHERE id=$1 AND status='open' AND (closes_at IS NULL OR closes_at>now())",[req.params.id]);if(!v.rowCount)return res.status(409).json({error:"Vacancy is not open for nominations."});
 const r=await db.query("INSERT INTO leadership_nominations(vacancy_id,position_id,member_id,branch_id,nominated_by,statement) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[v.rows[0].id,v.rows[0].position_id,req.auth.memberId,v.rows[0].branch_id,req.auth.sub,p.data.statement]);
 await audit(req.auth.sub,"SELF_NOMINATION_SUBMITTED","leadership_nomination",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.post("/api/governance/nominations",authenticate,authorize("governance.nominations.manage"),async(req,res)=>{
 const p=z.object({vacancy_id:z.string().uuid(),member_id:z.string().uuid(),statement:z.string().min(30).max(5000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const v=await db.query("SELECT * FROM governance_vacancies WHERE id=$1 AND status='open' AND (closes_at IS NULL OR closes_at>now())",[p.data.vacancy_id]);if(!v.rowCount)return res.status(409).json({error:"Vacancy is not open for nominations."});
 const r=await db.query("INSERT INTO leadership_nominations(vacancy_id,position_id,member_id,branch_id,nominated_by,statement) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[v.rows[0].id,v.rows[0].position_id,p.data.member_id,v.rows[0].branch_id,req.auth.sub,p.data.statement]);
 await audit(req.auth.sub,"NOMINATION_SUBMITTED","leadership_nomination",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.get("/api/governance/nominations/:id/assessments",authenticate,authorize("governance.assessments.read"),async(req,res)=>{const r=await db.query("SELECT a.id,a.nomination_id,a.assessor_user_id,a.eligibility_result,a.integrity_result,a.service_result,a.capability_result,a.reasons,a.conflict_declared,a.recusal_reason,a.submitted_at,m.first_name,m.last_name FROM integrity_assessments a JOIN user_accounts u ON u.id=a.assessor_user_id JOIN family_members m ON m.id=u.member_id WHERE a.nomination_id=$1 ORDER BY a.submitted_at",[req.params.id]);res.json(r.rows);});
app.post("/api/governance/nominations/:id/assessments",authenticate,authorize("governance.assessments.submit"),async(req,res)=>{
 const p=z.object({eligibility_result:z.enum(["pass","fail","pending"]),integrity_result:z.enum(["pass","concern","pending"]),service_result:z.enum(["pass","concern","pending"]),capability_result:z.enum(["pass","concern","pending"]),reasons:z.string().min(20).max(5000),conflict_declared:z.boolean(),recusal_reason:z.string().max(1000).optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 if(p.data.conflict_declared&&!p.data.recusal_reason)return res.status(400).json({error:"A conflict of interest requires a recusal reason; do not assess this nomination."});
 const r=await db.query(`INSERT INTO integrity_assessments(nomination_id,assessor_user_id,eligibility_result,integrity_result,service_result,capability_result,reasons,conflict_declared,recusal_reason)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(nomination_id,assessor_user_id) DO UPDATE SET eligibility_result=EXCLUDED.eligibility_result,integrity_result=EXCLUDED.integrity_result,service_result=EXCLUDED.service_result,capability_result=EXCLUDED.capability_result,reasons=EXCLUDED.reasons,conflict_declared=EXCLUDED.conflict_declared,recusal_reason=EXCLUDED.recusal_reason,submitted_at=now() RETURNING *`,
 [req.params.id,req.auth.sub,p.data.eligibility_result,p.data.integrity_result,p.data.service_result,p.data.capability_result,p.data.reasons,p.data.conflict_declared,p.data.recusal_reason||null]);
 await audit(req.auth.sub,"INTEGRITY_ASSESSMENT_SUBMITTED","leadership_nomination",req.params.id,{recused:p.data.conflict_declared});res.status(201).json(r.rows[0]);
});
app.post("/api/governance/nominations/:id/recommendation",authenticate,authorize("governance.recommend"),async(req,res)=>{
 const p=z.object({recommendation:z.enum(["recommend","return_for_review","do_not_recommend"]),rationale:z.string().min(30).max(5000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const count=await db.query("SELECT count(*) FILTER(WHERE conflict_declared=false)::int AS independent,count(*) FILTER(WHERE assessor_user_id=$2)::int AS coordinator_assessments FROM integrity_assessments WHERE nomination_id=$1",[req.params.id,req.auth.sub]);
 if(count.rows[0].independent<2||count.rows[0].coordinator_assessments>0)return res.status(409).json({error:"At least two non-recused independent assessors are required, and the Integrity Coordinator must not assess the same nomination."});
 const r=await db.query(`INSERT INTO integrity_recommendations(nomination_id,coordinator_user_id,recommendation,rationale) VALUES($1,$2,$3,$4)
 ON CONFLICT(nomination_id) DO UPDATE SET coordinator_user_id=EXCLUDED.coordinator_user_id,recommendation=EXCLUDED.recommendation,rationale=EXCLUDED.rationale,submitted_at=now() RETURNING *`,
 [req.params.id,req.auth.sub,p.data.recommendation,p.data.rationale]);
 await db.query("UPDATE leadership_nominations SET status='shortlisted',updated_at=now() WHERE id=$1",[req.params.id]);
 await audit(req.auth.sub,"INTEGRITY_RECOMMENDATION_RECORDED","leadership_nomination",req.params.id,{recommendation:p.data.recommendation});res.status(201).json(r.rows[0]);
});
app.post("/api/governance/nominations/:id/decision",authenticate,authorize("governance.appointments.propose"),async(req,res)=>{
 const p=z.object({decision:z.enum(["approve","return","reject"]),rationale:z.string().min(20).max(5000),resolution_reference:z.string().max(180).optional(),term_start:z.string().optional(),term_end:z.string().optional(),public_visible:z.boolean().default(false),consent_public:z.boolean().default(false)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const n=await db.query("SELECT n.*,v.office_level,v.branch_id,v.status AS vacancy_status FROM leadership_nominations n JOIN governance_vacancies v ON v.id=n.vacancy_id WHERE n.id=$1",[req.params.id]);if(!n.rowCount)return res.status(404).json({error:"Nomination not found"});
 if(p.data.decision==="approve"){
  if(n.rows[0].vacancy_status!=="approval")return res.status(409).json({error:"Vacancy must be in approval stage before appointment."});
  const rec=await db.query("SELECT recommendation FROM integrity_recommendations WHERE nomination_id=$1",[req.params.id]);
  if(!rec.rowCount||rec.rows[0].recommendation!=="recommend")return res.status(409).json({error:"A positive Integrity Coordinator recommendation is required before appointment."});
  if(!p.data.term_start)return res.status(400).json({error:"term_start is required for appointment"});
 }
 const client=await db.pool.connect();let term=null;
 try{await client.query("BEGIN");
  await client.query("INSERT INTO governance_decisions(nomination_id,decided_by,decision,resolution_reference,rationale) VALUES($1,$2,$3,$4,$5)",[req.params.id,req.auth.sub,p.data.decision,p.data.resolution_reference||null,p.data.rationale]);
  if(p.data.decision==="approve"){
   const created=await client.query(`INSERT INTO leadership_terms(position_id,member_id,office_level,branch_id,term_start,term_end,status,public_visible,consent_public,created_by)
    VALUES($1,$2,$3,$4,$5,$6,'current',$7,$8,$9) RETURNING id`,
    [n.rows[0].position_id,n.rows[0].member_id,n.rows[0].office_level,n.rows[0].branch_id,p.data.term_start,p.data.term_end||null,p.data.public_visible,p.data.consent_public,req.auth.sub]);
   term=created.rows[0].id;
   await client.query("UPDATE leadership_nominations SET status='approved',appointed_term_id=$2,updated_at=now() WHERE id=$1",[req.params.id,term]);
   await client.query("UPDATE governance_vacancies SET status='filled',updated_at=now() WHERE id=$1",[n.rows[0].vacancy_id]);
  }else await client.query("UPDATE leadership_nominations SET status=$2,updated_at=now() WHERE id=$1",[req.params.id,p.data.decision==="reject"?"rejected":"screening"]);
  await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
 await audit(req.auth.sub,"GOVERNANCE_APPOINTMENT_DECISION","leadership_nomination",req.params.id,{decision:p.data.decision,term_id:term});
 res.status(201).json({decision:p.data.decision,appointed_term_id:term});
});
app.get("/api/finance/transactions",authenticate,authorize("finance.read"),async(req,res)=>{const r=await db.query("SELECT * FROM financial_transactions ORDER BY created_at DESC LIMIT 300");res.json(r.rows);});
app.post("/api/finance/transactions",authenticate,authorize("finance.transactions.manage"),async(req,res)=>{
 const p=z.object({transaction_type:z.string().min(2).max(60),category:z.string().min(2).max(80),amount:z.number().positive().max(100000000),description:z.string().min(3).max(3000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO financial_transactions(transaction_type,category,amount,description,recorded_by) VALUES($1,$2,$3,$4,$5) RETURNING *",[p.data.transaction_type,p.data.category,p.data.amount,p.data.description,req.auth.sub]);
 await audit(req.auth.sub,"FINANCIAL_TRANSACTION_RECORDED","financial_transaction",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.post("/api/finance/transactions/:id/approval",authenticate,authorize("finance.approvals.submit"),async(req,res)=>{
 const p=z.object({decision:z.enum(["approved","rejected","returned"]),notes:z.string().min(3).max(2000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const transaction=await db.query("SELECT recorded_by FROM financial_transactions WHERE id=$1",[req.params.id]);if(!transaction.rowCount)return res.status(404).json({error:"Transaction not found"});if(transaction.rows[0].recorded_by===req.auth.sub)return res.status(409).json({error:"Separation of duties: the person who records a transaction cannot approve it."});
 const r=await db.query("INSERT INTO financial_approvals(transaction_id,approver_user_id,decision,notes) VALUES($1,$2,$3,$4) RETURNING *",[req.params.id,req.auth.sub,p.data.decision,p.data.notes]);
 await db.query("UPDATE financial_transactions SET approval_status=$2 WHERE id=$1",[req.params.id,p.data.decision==="approved"?"approved":p.data.decision==="rejected"?"rejected":"pending"]);
 await audit(req.auth.sub,"FINANCIAL_APPROVAL_RECORDED","financial_transaction",req.params.id,{decision:p.data.decision});res.status(201).json(r.rows[0]);
});
app.patch("/api/finance/contributions/:id",authenticate,authorize("finance.contributions.manage"),async(req,res)=>{
 const p=z.object({status:z.enum(["pledged","part_paid","paid","waived","overdue"]),notes:z.string().max(2000).optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("UPDATE member_contributions SET status=$2,notes=COALESCE($3,notes) WHERE id=$1 RETURNING *",[req.params.id,p.data.status,p.data.notes||null]);if(!r.rowCount)return res.status(404).json({error:"Contribution not found"});
 await audit(req.auth.sub,"MEMBER_CONTRIBUTION_UPDATED","member_contribution",req.params.id,{status:p.data.status});res.json(r.rows[0]);
});
app.get("/api/finance/contributions",authenticate,authorize("finance.read"),async(req,res)=>{const r=await db.query(`SELECT c.*,m.first_name,m.last_name,m.member_number FROM member_contributions c JOIN family_members m ON m.id=c.member_id ORDER BY c.created_at DESC LIMIT 500`);res.json(r.rows);});
app.post("/api/finance/contributions",authenticate,authorize("finance.contributions.manage"),async(req,res)=>{
 const p=z.object({member_id:z.string().uuid(),contribution_type:z.string().min(2).max(80),amount_kes:z.number().positive().max(10000000),due_date:z.string().optional(),period_label:z.string().max(80).optional(),notes:z.string().max(2000).optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO member_contributions(member_id,contribution_type,amount_kes,due_date,period_label,notes,recorded_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[p.data.member_id,p.data.contribution_type,p.data.amount_kes,p.data.due_date||null,p.data.period_label||null,p.data.notes||null,req.auth.sub]);
 await audit(req.auth.sub,"MEMBER_CONTRIBUTION_RECORDED","member_contribution",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.get("/api/welfare/requests",authenticate,authorize("welfare.read"),async(req,res)=>{const r=await db.query("SELECT * FROM welfare_requests ORDER BY created_at DESC LIMIT 300");res.json(r.rows);});
app.post("/api/welfare/requests",authenticate,async(req,res)=>{
 const p=z.object({category:z.string().min(2).max(80),description:z.string().min(10).max(5000),requested_amount:z.number().positive().max(10000000).optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO welfare_requests(member_id,category,description,requested_amount) VALUES($1,$2,$3,$4) RETURNING id,status,created_at",[req.auth.memberId,p.data.category,p.data.description,p.data.requested_amount||null]);
 await audit(req.auth.sub,"WELFARE_REQUEST_SUBMITTED","welfare_request",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.post("/api/welfare/requests/:id/review",authenticate,authorize("welfare.reviews.submit"),async(req,res)=>{
 const p=z.object({decision:z.enum(["approve","decline","return"]),approved_amount:z.number().positive().optional(),notes:z.string().min(10).max(3000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO welfare_reviews(request_id,reviewer_user_id,decision,approved_amount,notes) VALUES($1,$2,$3,$4,$5) RETURNING *",[req.params.id,req.auth.sub,p.data.decision,p.data.approved_amount||null,p.data.notes]);
 await db.query("UPDATE welfare_requests SET status=$2,assigned_to=$3 WHERE id=$1",[req.params.id,p.data.decision==="approve"?"approved":p.data.decision==="decline"?"declined":"under_review",req.auth.sub]);
 await audit(req.auth.sub,"WELFARE_REVIEW_RECORDED","welfare_request",req.params.id,{decision:p.data.decision});res.status(201).json(r.rows[0]);
});
app.get("/api/events",authenticate,authorize("events.read"),async(req,res)=>{const r=await db.query("SELECT * FROM family_events ORDER BY start_at DESC LIMIT 300");res.json(r.rows);});
app.put("/api/events/:id",authenticate,authorize("events.manage"),async(req,res)=>{
 const p=z.object({title:z.string().trim().min(3).max(180),description:z.string().max(5000).optional(),start_at:z.string(),end_at:z.string().optional(),venue:z.string().max(300).optional(),visibility:z.enum(["public","members","department","admin"]).default("members")}).safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("UPDATE family_events SET title=$2,description=$3,start_at=$4,end_at=$5,venue=$6,visibility=$7 WHERE id=$1 RETURNING *",[req.params.id,p.data.title,p.data.description||null,p.data.start_at,p.data.end_at||null,p.data.venue||null,p.data.visibility]);
 if(!r.rowCount)return res.status(404).json({error:"Event not found"});
 await audit(req.auth.sub,"FAMILY_EVENT_UPDATED","family_event",req.params.id);
 res.json(r.rows[0]);
});
app.post("/api/events",authenticate,authorize("events.manage"),async(req,res)=>{
 const p=z.object({title:z.string().min(3).max(180),description:z.string().max(5000).optional(),start_at:z.string(),end_at:z.string().optional(),venue:z.string().max(300).optional(),visibility:z.enum(["public","members","department","admin"]).default("members")}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO family_events(title,description,start_at,end_at,venue,visibility,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[p.data.title,p.data.description||null,p.data.start_at,p.data.end_at||null,p.data.venue||null,p.data.visibility,req.auth.sub]);
 const members=await db.query("SELECT id FROM family_members WHERE status='active'");
 for(const m of members.rows)await db.query("INSERT INTO system_notifications(member_id,title,body) VALUES($1,$2,$3)",[m.id,"New family event: "+p.data.title,"A new family event has been scheduled for "+p.data.start_at+"."]);
 await audit(req.auth.sub,"FAMILY_EVENT_CREATED","family_event",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.get("/api/events/:id/attendance",authenticate,authorize("events.attendance.manage"),async(req,res)=>{
 const r=await db.query("SELECT a.*,m.first_name,m.last_name,m.member_number FROM event_attendance a JOIN family_members m ON m.id=a.member_id WHERE a.event_id=$1 ORDER BY m.last_name,m.first_name",[req.params.id]);res.json(r.rows);
});
app.put("/api/events/:id/attendance",authenticate,authorize("events.attendance.manage"),async(req,res)=>{
 const p=z.object({member_id:z.string().uuid(),attendance_status:z.enum(["invited","attending","attended","declined","absent"])}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query(`INSERT INTO event_attendance(event_id,member_id,attendance_status,recorded_by) VALUES($1,$2,$3,$4)
 ON CONFLICT(event_id,member_id) DO UPDATE SET attendance_status=EXCLUDED.attendance_status,recorded_by=EXCLUDED.recorded_by,updated_at=now() RETURNING *`,[req.params.id,p.data.member_id,p.data.attendance_status,req.auth.sub]);
 await audit(req.auth.sub,"EVENT_ATTENDANCE_UPDATED","family_event",req.params.id,{member_id:p.data.member_id,status:p.data.attendance_status});res.json(r.rows[0]);
});
app.get("/api/notifications",authenticate,async(req,res)=>{const r=await db.query("SELECT id,title,body,read_at,created_at FROM system_notifications WHERE member_id=$1 ORDER BY created_at DESC LIMIT 100",[req.auth.memberId]);res.json(r.rows);});
app.patch("/api/notifications/:id/read",authenticate,async(req,res)=>{const r=await db.query("UPDATE system_notifications SET read_at=now() WHERE id=$1 AND member_id=$2 RETURNING id,read_at",[req.params.id,req.auth.memberId]);if(!r.rowCount)return res.status(404).json({error:"Notification not found"});res.json(r.rows[0]);});

app.get("/api/disciplinary/cases",authenticate,authorize("disciplinary.read"),async(req,res)=>{
 const r=await db.query("SELECT id,case_reference,respondent_member_id,allegation_summary,status,created_at FROM disciplinary_cases ORDER BY created_at DESC LIMIT 200");res.json(r.rows);
});
app.post("/api/disciplinary/cases",authenticate,authorize("disciplinary.cases.manage"),async(req,res)=>{
 const p=z.object({case_reference:z.string().min(3).max(80),complainant_member_id:z.string().uuid().optional(),respondent_member_id:z.string().uuid().optional(),allegation_summary:z.string().min(10).max(5000)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO disciplinary_cases(case_reference,complainant_member_id,respondent_member_id,allegation_summary,case_officer) VALUES($1,$2,$3,$4,$5) RETURNING id,case_reference,status,created_at",[p.data.case_reference,p.data.complainant_member_id||null,p.data.respondent_member_id||null,p.data.allegation_summary,req.auth.sub]);
 await audit(req.auth.sub,"DISCIPLINARY_CASE_OPENED","disciplinary_case",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.patch("/api/disciplinary/cases/:id",authenticate,authorize("disciplinary.cases.manage"),async(req,res)=>{
 const p=z.object({status:z.enum(["received","under_review","hearing","decided","appealed","closed"]),decision:z.string().max(5000).optional(),appeal_status:z.string().max(1000).optional()}).strict().safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("UPDATE disciplinary_cases SET status=$2,decision=COALESCE($3,decision),appeal_status=COALESCE($4,appeal_status) WHERE id=$1 RETURNING id,case_reference,status,decision,appeal_status",[req.params.id,p.data.status,p.data.decision||null,p.data.appeal_status||null]);if(!r.rowCount)return res.status(404).json({error:"Case not found"});
 await audit(req.auth.sub,"DISCIPLINARY_CASE_UPDATED","disciplinary_case",req.params.id,{status:p.data.status});res.json(r.rows[0]);
});
app.post("/api/admin/archives/snapshot/:year",authenticate,allow("system_admin"),async(req,res)=>{
 const year=Number(req.params.year);if(!Number.isInteger(year)||year<1900||year>2200)return res.status(400).json({error:"Invalid archive year"});
 const [terms,departures,minutes,decisions]=await Promise.all([
  db.query("SELECT * FROM leadership_terms WHERE EXTRACT(YEAR FROM term_start)=$1 OR EXTRACT(YEAR FROM term_end)=$1",[year]),
  db.query("SELECT d.* FROM leadership_departures d JOIN leadership_terms t ON t.id=d.term_id WHERE EXTRACT(YEAR FROM d.transfer_date)=$1",[year]),
  db.query("SELECT * FROM meeting_minutes WHERE EXTRACT(YEAR FROM meeting_date)=$1",[year]),
  db.query("SELECT * FROM governance_decisions WHERE EXTRACT(YEAR FROM decided_at)=$1",[year])
 ]);
 const manifest={year,leadership_terms:terms.rows,departures:departures.rows,meeting_minutes:minutes.rows,governance_decisions:decisions.rows};
 const serialized=JSON.stringify(manifest),hash=crypto.createHash("sha256").update(serialized).digest("hex"),count=terms.rowCount+departures.rowCount+minutes.rowCount+decisions.rowCount;
 const r=await db.query(`INSERT INTO annual_archives(archive_year,manifest,record_count,integrity_hash,archived_by) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(archive_year) DO UPDATE SET manifest=EXCLUDED.manifest,record_count=EXCLUDED.record_count,integrity_hash=EXCLUDED.integrity_hash,archived_at=now(),archived_by=EXCLUDED.archived_by RETURNING *`,
 [year,serialized,count,hash,req.auth.sub]);
 await audit(req.auth.sub,"ANNUAL_ARCHIVE_SNAPSHOT_CREATED","annual_archive",null,{year,record_count:count,integrity_hash:hash});res.status(201).json(r.rows[0]);
});
app.get("/api/admin/annual-archives",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT archive_year,record_count,integrity_hash,archived_at FROM annual_archives ORDER BY archive_year DESC");res.json(r.rows);});

app.get("/api/admin/archives",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT * FROM archive_items ORDER BY archive_year DESC,archived_at DESC LIMIT 500");res.json(r.rows);});
app.post("/api/admin/archives",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({archive_year:z.number().int().min(1900).max(2200),category:z.string().min(2).max(80),title:z.string().min(3).max(180),description:z.string().max(5000).optional(),visibility:z.enum(["public","restricted","confidential"]).default("restricted")}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const digest=crypto.createHash("sha256").update(JSON.stringify(p.data)).digest("hex");
 const r=await db.query("INSERT INTO archive_items(archive_year,category,title,description,visibility,checksum,archived_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[p.data.archive_year,p.data.category,p.data.title,p.data.description||null,p.data.visibility,digest,req.auth.sub]);
 await audit(req.auth.sub,"ARCHIVE_ITEM_CREATED","archive_item",r.rows[0].id,{checksum:digest});res.status(201).json(r.rows[0]);
});

app.get("/api/admin/backups",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT * FROM backup_records ORDER BY created_at DESC LIMIT 200");res.json(r.rows);});
app.post("/api/admin/backups",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({storage_location:z.string().min(3).max(500),backup_type:z.string().min(2).max(80),status:z.enum(["planned","running","completed","failed","verified"]),checksum:z.string().max(200).optional(),verified_at:z.string().optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO backup_records(storage_location,backup_type,status,checksum,verified_at) VALUES($1,$2,$3,$4,$5) RETURNING *",[p.data.storage_location,p.data.backup_type,p.data.status,p.data.checksum||null,p.data.verified_at||null]);
 await audit(req.auth.sub,"BACKUP_RECORD_CREATED","backup_record",r.rows[0].id,{status:p.data.status});res.status(201).json(r.rows[0]);
});
app.get("/api/admin/branches",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT b.*,m.first_name AS leader_first_name,m.last_name AS leader_last_name,m.member_number AS leader_member_number FROM family_branches b LEFT JOIN family_members m ON m.id=b.leader_member_id ORDER BY b.name");res.json(r.rows);});
app.post("/api/admin/branches",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({name:z.string().trim().min(2).max(120),description:z.string().max(2000).optional(),region:z.string().trim().max(120).optional(),location:z.string().trim().max(200).optional(),leader_member_id:z.string().uuid().nullable().optional()}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const d=p.data;if(d.leader_member_id){const head=await db.query("SELECT id FROM family_members WHERE id=$1 AND status='active'",[d.leader_member_id]);if(!head.rowCount)return res.status(400).json({error:"Select an active registered member as the branch head."});}
 try{const r=await db.query("INSERT INTO family_branches(name,description,region,location,leader_member_id) VALUES($1,$2,$3,$4,$5) RETURNING *",[d.name,d.description||null,d.region||null,d.location||null,d.leader_member_id||null]);await audit(req.auth.sub,"FAMILY_BRANCH_CREATED","family_branch",r.rows[0].id,{branch_code:r.rows[0].branch_code||null,leader_member_id:d.leader_member_id||null});res.status(201).json(r.rows[0]);}catch(e){if(e.code==="23505")return res.status(409).json({error:"That branch name is already in use."});throw e;}
});
app.get("/api/admin/leadership/positions",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT * FROM leadership_positions ORDER BY sort_order,title");res.json(r.rows);});
app.post("/api/admin/leadership/positions",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({title:z.string().min(2).max(160),department:z.string().max(100).optional(),sort_order:z.number().int().default(100)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO leadership_positions(title,department,sort_order) VALUES($1,$2,$3) RETURNING *",[p.data.title,p.data.department||null,p.data.sort_order]);await audit(req.auth.sub,"LEADERSHIP_POSITION_CREATED","leadership_position",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.patch("/api/admin/leadership/positions/:id",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({title:z.string().min(2).max(160).optional(),department:z.string().max(100).nullable().optional(),sort_order:z.number().int().optional(),active:z.boolean().optional()}).strict().safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const vals=[],sets=[];for(const [k,v] of Object.entries(p.data)){vals.push(v);sets.push(k+"=$"+vals.length)}if(!sets.length)return res.status(400).json({error:"No changes supplied"});vals.push(req.params.id);
 const r=await db.query("UPDATE leadership_positions SET "+sets.join(",")+" WHERE id=$"+vals.length+" RETURNING *",vals);if(!r.rowCount)return res.status(404).json({error:"Leadership position not found"});await audit(req.auth.sub,"LEADERSHIP_POSITION_UPDATED","leadership_position",req.params.id,{fields:Object.keys(p.data)});res.json(r.rows[0]);
});
app.put("/api/admin/leadership/profiles/:memberId",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({education:z.string().max(2000).optional(),profession:z.string().max(1000).optional(),career_history:z.string().max(5000).optional(),qualifications:z.string().max(5000).optional(),awards:z.string().max(5000).optional(),leadership_statement:z.string().max(5000).optional(),public_profile_consent:z.boolean().optional()}).strict().safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const d=p.data,fields=Object.keys(d);if(!fields.length)return res.status(400).json({error:"No profile fields supplied"});const columns=["education","profession","career_history","qualifications","awards","leadership_statement","public_profile_consent"];const vals=[req.params.memberId];const values=columns.map(k=>{if(Object.hasOwn(d,k)){vals.push(d[k]);return k+"=$"+vals.length}return null}).filter(Boolean);
 const r=await db.query("INSERT INTO leader_profiles(member_id,"+columns.filter(k=>Object.hasOwn(d,k)).join(",")+") VALUES($1,"+vals.slice(1).map((_,i)=>"$"+(i+2)).join(",")+") ON CONFLICT(member_id) DO UPDATE SET "+values.join(",")+",updated_at=now() RETURNING *",vals);await audit(req.auth.sub,"LEADER_BIOGRAPHY_UPDATED","leader_profile",req.params.memberId,{fields});res.json(r.rows[0]);
});
app.get("/api/pages",async(req,res)=>{const r=await db.query("SELECT slug,title,body,visibility,sort_order FROM website_pages WHERE published=true AND visibility='public' ORDER BY sort_order,title");res.json(r.rows);});
app.get("/api/leader-profiles/:memberId",async(req,res)=>{
 const r=await db.query("SELECT lp.member_id,lp.education,lp.profession,lp.career_history,lp.qualifications,lp.awards,lp.leadership_statement FROM leader_profiles lp JOIN family_members m ON m.id=lp.member_id WHERE lp.member_id=$1 AND lp.public_profile_consent=true AND m.public_profile_consent=true",[req.params.memberId]);if(!r.rowCount)return res.status(404).json({error:"Public leader biography unavailable"});res.json(r.rows[0]);
});
app.get("/api/admin/settings",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT setting_key,setting_value,updated_at FROM system_settings ORDER BY setting_key");res.json(r.rows);});
app.put("/api/admin/settings/:key",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({value:z.record(z.any())}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query(`INSERT INTO system_settings(setting_key,setting_value,updated_by,updated_at) VALUES($1,$2,$3,now())
 ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING *`,[req.params.key,JSON.stringify(p.data.value),req.auth.sub]);
 await audit(req.auth.sub,"SYSTEM_SETTING_UPDATED","system_setting",null,{key:req.params.key});res.json(r.rows[0]);
});


app.get("/api/admin/accounts",authenticate,allow("system_admin"),async(req,res)=>{
 const r=await db.query(`SELECT u.id,u.role,u.is_active,m.first_name,m.last_name,m.private_email,m.member_number FROM user_accounts u JOIN family_members m ON m.id=u.member_id ORDER BY m.last_name,m.first_name`);res.json(r.rows);
});
app.patch("/api/admin/members/:id/profile",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({first_name:z.string().min(1).max(100).optional(),last_name:z.string().min(1).max(100).optional(),preferred_name:z.string().max(100).nullable().optional(),public_bio:z.string().max(5000).nullable().optional(),profile_photo_url:z.string().url().nullable().optional(),public_profile_consent:z.boolean().optional(),photo_public_consent:z.boolean().optional(),generation_number:z.number().int().min(1).max(100).optional(),branch_id:z.string().uuid().nullable().optional()}).strict().safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});const d=p.data,keys=Object.keys(d);if(!keys.length)return res.status(400).json({error:"No profile changes supplied"});
 const sets=[],values=[];for(const [key,value] of Object.entries(d)){values.push(value);sets.push(key+"=$"+values.length)}
 values.push(req.params.id);const r=await db.query("UPDATE family_members SET "+sets.join(",")+",updated_at=now() WHERE id=$"+values.length+" RETURNING *",values);
 if(!r.rowCount)return res.status(404).json({error:"Member not found"});await audit(req.auth.sub,"MEMBER_PROFILE_UPDATED","family_member",req.params.id,{fields:keys});res.json(r.rows[0]);
});
app.get("/api/admin/pages",authenticate,allow("system_admin"),async(req,res)=>{const r=await db.query("SELECT * FROM website_pages ORDER BY sort_order,title");res.json(r.rows);});
app.post("/api/admin/pages",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({slug:z.string().regex(/^[a-z0-9-]{2,80}$/),title:z.string().min(2).max(180),body:z.string().max(50000),visibility:z.enum(["public","members","department","admin"]).default("public"),sort_order:z.number().int().default(100),published:z.boolean().default(false)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const r=await db.query("INSERT INTO website_pages(slug,title,body,visibility,sort_order,published,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[p.data.slug,p.data.title,p.data.body,p.data.visibility,p.data.sort_order,p.data.published,req.auth.sub]);
 await audit(req.auth.sub,"WEBSITE_PAGE_CREATED","website_page",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.patch("/api/admin/pages/:id",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({title:z.string().min(2).max(180).optional(),body:z.string().max(50000).optional(),visibility:z.enum(["public","members","department","admin"]).optional(),sort_order:z.number().int().optional(),published:z.boolean().optional()}).strict().safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const keys=Object.keys(p.data);if(!keys.length)return res.status(400).json({error:"No page changes supplied"});const vals=[],sets=[];for(const [k,v] of Object.entries(p.data)){vals.push(v);sets.push(k+"=$"+vals.length)}vals.push(req.auth.sub);sets.push("updated_by=$"+vals.length);sets.push("updated_at=now()");vals.push(req.params.id);
 const r=await db.query("UPDATE website_pages SET "+sets.join(",")+" WHERE id=$"+vals.length+" RETURNING *",vals);if(!r.rowCount)return res.status(404).json({error:"Page not found"});await audit(req.auth.sub,"WEBSITE_PAGE_UPDATED","website_page",req.params.id,{fields:keys});res.json(r.rows[0]);
});

app.get("/api/admin/overview",authenticate,allow("system_admin"),async(req,res)=>{
  const [members,pending,admins,donations,events,announcements]=await Promise.all([
    db.query("SELECT count(*)::int AS count FROM family_members WHERE status='active'"),
    db.query("SELECT count(*)::int AS count FROM family_members WHERE status='pending'"),
    db.query("SELECT count(*)::int AS count FROM user_accounts WHERE role='system_admin' AND is_active=true"),
    db.query("SELECT count(*)::int AS count,COALESCE(sum(amount),0)::numeric(14,2) AS total FROM donations WHERE status='success'"),
    db.query("SELECT count(*)::int AS count FROM family_events WHERE start_at>=now()"),
    db.query("SELECT count(*)::int AS count FROM announcements")
  ]);
  res.json({activeMembers:members.rows[0].count,pendingMembers:pending.rows[0].count,activeAdmins:admins.rows[0].count,successfulDonations:donations.rows[0].count,donationTotalKes:donations.rows[0].total,upcomingEvents:events.rows[0].count,announcements:announcements.rows[0].count});
});
app.post("/api/admin/members/register",authenticate,allow("system_admin"),async(req,res)=>{
 const today=new Date().toISOString().slice(0,10);
 const p=z.object({first_name:z.string().trim().min(1).max(100),last_name:z.string().trim().min(1).max(100),preferred_name:z.string().trim().max(100).optional(),date_of_birth:z.string().refine(isValidCalendarDate,"Use a real date in YYYY-MM-DD format").refine(v=>v<=today,"Date of birth cannot be in the future"),gender:z.enum(["female","male","other","undisclosed"]).default("undisclosed"),branch_id:z.string().uuid().nullable().optional(),generation_number:z.number().int().min(1).max(100).default(1),parent_member_id:z.string().uuid().nullable().optional(),household_label:z.string().trim().max(120).optional(),private_email:z.string().trim().email().max(254).optional().or(z.literal("")),private_phone:z.string().trim().max(40).optional(),create_account:z.boolean().default(false),role:z.enum(["member","patron","secretary","finance","organizing","disciplinary","welfare","integrity_coordinator","integrity_assessor"]).default("member")}).strict().safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.flatten()});const d=p.data;
 if(d.create_account&&!d.private_email)return res.status(400).json({error:"Add a valid email address before creating a login account."});
 if(d.branch_id){const b=await db.query("SELECT id FROM family_branches WHERE id=$1",[d.branch_id]);if(!b.rowCount)return res.status(400).json({error:"Select a valid family branch."});}
 if(d.parent_member_id){const m=await db.query("SELECT id FROM family_members WHERE id=$1",[d.parent_member_id]);if(!m.rowCount)return res.status(400).json({error:"Selected parent is not a registered member."});}
 const client=await db.pool.connect();try{await client.query("BEGIN");
 const m=await client.query(`INSERT INTO family_members(first_name,last_name,preferred_name,date_of_birth,gender,branch_id,generation_number,parent_member_id,household_label,private_email,private_phone,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active') RETURNING *`,[d.first_name,d.last_name,d.preferred_name||null,d.date_of_birth,d.gender,d.branch_id||null,d.generation_number,d.parent_member_id||null,d.household_label||null,d.private_email||null,d.private_phone||null]);
 let account=null;if(d.create_account){const a=await client.query("INSERT INTO user_accounts(member_id,role,is_active) VALUES($1,$2,true) RETURNING id,member_id,role,is_active",[m.rows[0].id,d.role]);account=a.rows[0];}
 await client.query("COMMIT");await audit(req.auth.sub,"SUPERADMIN_MEMBER_REGISTERED","family_member",m.rows[0].id,{member_number:m.rows[0].member_number||null,branch_id:d.branch_id||null,account_created:!!account,role:account?.role||null});res.status(201).json({member:m.rows[0],account,message:account?"Member registered and login account created.":"Member registered; a login account can be created later."});
 }catch(e){await client.query("ROLLBACK");if(e.code==="23505")return res.status(409).json({error:"A member or account with one of these unique details already exists."});throw e;}finally{client.release();}
});
app.get("/api/admin/members",authenticate,allow("system_admin"),async(req,res)=>{
  const r=await db.query(`SELECT m.id,m.member_number,m.first_name,m.last_name,m.verified_email,m.status,m.created_at,
    u.id AS account_id,u.role,u.is_active AS account_active
    FROM family_members m LEFT JOIN user_accounts u ON u.member_id=m.id
    ORDER BY CASE m.status WHEN 'pending' THEN 0 ELSE 1 END,m.created_at DESC LIMIT 500`);
  res.json(r.rows);
});
app.post("/api/admin/members/:id/account",authenticate,allow("system_admin"),async(req,res)=>{
 const p=z.object({role:z.enum(["member","patron","secretary","finance","organizing","disciplinary","welfare","integrity_coordinator","integrity_assessor"]),is_active:z.boolean().default(true)}).safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
 const member=await db.query("SELECT id,status,verified_email,private_email FROM family_members WHERE id=$1",[req.params.id]);if(!member.rowCount)return res.status(404).json({error:"Member not found"});
 if(member.rows[0].status!=="active")return res.status(409).json({error:"Activate the family member before creating a login account."});
 if(!member.rows[0].verified_email&&!member.rows[0].private_email)return res.status(409).json({error:"A registered email address is required before creating a login account."});
 const r=await db.query("INSERT INTO user_accounts(member_id,role,is_active) VALUES($1,$2,$3) ON CONFLICT(member_id) DO NOTHING RETURNING id,member_id,role,is_active",[req.params.id,p.data.role,p.data.is_active]);
 if(!r.rowCount)return res.status(409).json({error:"This member already has a login account."});
 await audit(req.auth.sub,"MEMBER_ACCOUNT_CREATED","user_account",r.rows[0].id,{member_id:req.params.id,role:p.data.role});res.status(201).json(r.rows[0]);
});
app.patch("/api/admin/members/:id/status",authenticate,allow("system_admin"),async(req,res)=>{
  const p=z.object({status:z.enum(["active","pending","suspended","archived"])}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const r=await db.query("UPDATE family_members SET status=$2,updated_at=now() WHERE id=$1 RETURNING id,status",[req.params.id,p.data.status]);
  if(!r.rowCount)return res.status(404).json({error:"Member record not found"});
  await audit(req.auth.sub,"MEMBER_STATUS_CHANGED","family_member",req.params.id,{status:p.data.status});
  res.json(r.rows[0]);
});
app.patch("/api/admin/accounts/:id/role",authenticate,allow("system_admin"),async(req,res)=>{
  const p=z.object({role:z.enum(["member","patron","secretary","finance","organizing","disciplinary","welfare","integrity_coordinator","integrity_assessor"]),is_active:z.boolean().optional()}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:p.error.flatten()});
  if(req.params.id===req.auth.sub)return res.status(400).json({error:"You cannot change your own system administrator account from this screen"});
  const r=await db.query("UPDATE user_accounts SET role=$2,is_active=COALESCE($3,is_active) WHERE id=$1 RETURNING id,role,is_active",[req.params.id,p.data.role,p.data.is_active??null]);
  if(!r.rowCount)return res.status(404).json({error:"User account not found"});
  await audit(req.auth.sub,"ACCOUNT_ROLE_CHANGED","user_account",req.params.id,{role:p.data.role,is_active:p.data.is_active});
  res.json(r.rows[0]);
});
app.post("/api/admin/announcements",authenticate,allow("system_admin"),async(req,res)=>{
  const p=z.object({title:z.string().min(3).max(180),body:z.string().min(3).max(12000),visibility:z.enum(["public","members","department","admin"]).default("public"),publish:z.boolean().default(true)}).safeParse(req.body);
  if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const r=await db.query("INSERT INTO announcements(title,body,visibility,status,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,title,body,visibility,status,created_at",
    [p.data.title,p.data.body,p.data.visibility,p.data.publish?"published":"draft",req.auth.sub]);
  await audit(req.auth.sub,"ADMIN_ANNOUNCEMENT_CREATED","announcement",r.rows[0].id);
  res.status(201).json(r.rows[0]);
});
app.get("/api/admin/audit",authenticate,allow("system_admin"),async(req,res)=>{
  const r=await db.query(`SELECT a.id,a.action,a.entity_type,a.entity_id,a.details,a.created_at,m.first_name,m.last_name
    FROM audit_logs a LEFT JOIN user_accounts u ON u.id=a.actor_user_id LEFT JOIN family_members m ON m.id=u.member_id
    ORDER BY a.created_at DESC LIMIT 200`);
  res.json(r.rows);
});

app.get("/api/department/:department/records",authenticate,async(req,res)=>{
  const permission = {finance:"finance.read",welfare:"welfare.read",disciplinary:"disciplinary.read",organizing:"events.read",secretary:"members.read"}[req.params.department];
  const table = {finance:"financial_transactions",welfare:"welfare_requests",disciplinary:"disciplinary_cases",organizing:"family_events",secretary:"meeting_minutes"}[req.params.department];
  if(!permission||!table)return res.status(404).json({error:"Department not found"});
  if(req.auth.role!=="system_admin"){
    const access=await db.query(`SELECT COALESCE(ap.granted,rp.granted,false) AS granted FROM user_accounts u LEFT JOIN role_permissions rp ON rp.role=u.role AND rp.permission=$2 LEFT JOIN account_permissions ap ON ap.user_id=u.id AND ap.permission=$2 WHERE u.id=$1`,[req.auth.sub,permission]);
    if(!access.rows[0]?.granted)return res.status(403).json({error:"Department access denied"});
  }
  const r=await db.query(`SELECT * FROM ${table} ORDER BY created_at DESC LIMIT 200`);
  res.json(r.rows);
});
app.post("/api/announcements",authenticate,authorize("announcements.manage"),async(req,res)=>{
  const s=z.object({title:z.string().min(3),body:z.string().min(3),visibility:z.enum(["public","members","department","admin"]).default("members")});
  const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.flatten()});
  const r=await db.query("INSERT INTO announcements(title,body,visibility,created_by) VALUES($1,$2,$3,$4) RETURNING *",[p.data.title,p.data.body,p.data.visibility,req.auth.sub]);
  await audit(req.auth.sub,"ANNOUNCEMENT_CREATED","announcement",r.rows[0].id);res.status(201).json(r.rows[0]);
});
app.get("/api/public/events",async(req,res)=>{
 const r=await db.query("SELECT id,title,description,start_at,end_at,venue FROM family_events WHERE visibility='public' ORDER BY start_at DESC LIMIT 60");
 res.json(r.rows);
});
app.get("/api/announcements",async(req,res)=>{
  const r=await db.query("SELECT id,title,body,created_at FROM announcements WHERE visibility='public' AND status='published' ORDER BY created_at DESC LIMIT 30");res.json(r.rows);
});
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Unexpected server error"});});
const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`Barkalmo Family System listening on ${port}`));