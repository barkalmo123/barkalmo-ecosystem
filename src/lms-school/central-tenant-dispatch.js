import {randomUUID} from "node:crypto";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;\nconst ACCOUNT_ID=/^[A-Za-z0-9._:-]{3,128}$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text=value=>typeof value==="string"?value.trim():"";
const slugify=value=>value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,48)||"school";
export function createLmsSchoolTenantDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,req){
  if(route.id!=="lms-school-tenant-api")return fail(404,"NOT_FOUND","The LMS school route was not found.");
  const accountId=text(req.identity?.subject);
  if(!ACCOUNT_ID.test(accountId))return fail(401,"AUTHENTICATION_REQUIRED","Sign in with your Barkalmo account to access LMS School.");
  const path=req.pathname||"",match=/^\/api\/lms\/schools(?:\/([0-9a-f-]{36}))?$/.exec(path);
  if(!match)return fail(404,"NOT_FOUND","The LMS school route was not found.");
  const schoolId=match[1]||null;
  try{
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
