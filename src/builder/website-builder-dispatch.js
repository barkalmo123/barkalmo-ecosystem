import {randomUUID} from "node:crypto";
import {createWebsiteProjectService} from "./project-service.js";
import {createPostgresWebsiteProjectStore} from "./postgres-project-store.js";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function parseBody(bytes){if(!(bytes instanceof Uint8Array))return null;try{const value=JSON.parse(new TextDecoder().decode(bytes));return isObject(value)?value:null;}catch{return null;}}
function parseLimit(search){const raw=new URLSearchParams((search||"").replace(/^\?/,"")).get("limit");if(raw===null)return 20;const n=Number(raw);return Number.isInteger(n)&&n>=1&&n<=100?n:null;}
export function createWebsiteBuilderDispatch({pool,idFactory=randomUUID,now}={}){
 const store=createPostgresWebsiteProjectStore({pool});
 const service=createWebsiteProjectService({store,idFactory,now});
 return async function dispatch(route,req){
  const subject=req.identity?.subject;
  if(typeof subject!=="string"||!subject)return fail(401,"AUTHENTICATION_REQUIRED","Sign in to access your website projects.");
  const identity={authenticated:true,subject};
  const path=req.pathname||"";
  const prefix="/api/v1/builder/projects";
  if(!path.startsWith(prefix))return fail(404,"NOT_FOUND","The requested builder resource was not found.");
  const suffix=path.slice(prefix.length).replace(/\/$/,"");
  try{
   if(!suffix&&req.method==="GET"){
    const limit=parseLimit(req.search);if(limit===null)return fail(400,"INVALID_LIMIT","Limit must be between 1 and 100.");
    const data=await service.list(identity,{limit});return reply(200,{data});
   }
   if(!suffix&&req.method==="POST"){
    const body=parseBody(req.body);if(!body)return fail(400,"INVALID_BODY","A valid JSON project is required.");
    const pricing=await pool.query("select pricing_mode,amount,currency,active from billing_private.service_pricing where service_key='builder.website-plan' limit 1");
    const plan=pricing.rows[0];
    if(!plan||!plan.active||plan.pricing_mode==="unset")return fail(409,"WEBSITE_PLAN_NOT_CONFIGURED","The administrator has not configured an active website-builder plan yet.");
    if(plan.pricing_mode!=="free")return fail(plan.pricing_mode==="fixed"?402:409,"WEBSITE_PLAN_NOT_AVAILABLE","This website-builder plan requires a payment or quote workflow that is not yet connected. No charge has been made.");
    const data=await service.create(identity,body);return reply(201,{data});
   }
   const match=/^\/([^/]+)(\/versions(?:\/([^/]+))?)?$/.exec(suffix);
   if(!match)return fail(404,"NOT_FOUND","The requested builder resource was not found.");
   const projectId=decodeURIComponent(match[1]);
   if(!/^[A-Za-z0-9_-]{12,160}$/.test(projectId))return fail(400,"INVALID_PROJECT_ID","Project identifier is invalid.");
   if(match[2]){
    if(req.method!=="GET")return fail(405,"METHOD_NOT_ALLOWED","This operation is read-only.");
    if(!match[3]){
     const limit=parseLimit(req.search);if(limit===null)return fail(400,"INVALID_LIMIT","Limit must be between 1 and 100.");
     const data=await service.versions(identity,projectId,{limit});return data?reply(200,{data}):fail(404,"PROJECT_NOT_FOUND","Project not found.");
    }
    const versionNumber=Number(match[3]);if(!Number.isInteger(versionNumber)||versionNumber<1)return fail(400,"INVALID_VERSION","Version number is invalid.");
    const data=await service.getVersion(identity,projectId,versionNumber);return data?reply(200,{data}):fail(404,"VERSION_NOT_FOUND","Version not found.");
   }
   if(req.method==="GET"){
    const data=await service.get(identity,projectId);return data?reply(200,{data}):fail(404,"PROJECT_NOT_FOUND","Project not found.");
   }
   if(req.method==="PUT"){
    const body=parseBody(req.body);if(!body)return fail(400,"INVALID_BODY","A valid project snapshot is required.");
    const data=await service.save(identity,{...body,projectId});return reply(200,{data});
   }
   return fail(405,"METHOD_NOT_ALLOWED","This operation is not supported.");
  }catch(error){
   const status=Number.isInteger(error?.status)?error.status:error instanceof TypeError?400:500;
   return fail(status,error?.code||"WEBSITE_BUILDER_ERROR",status>=500?"The website project operation could not be completed.":error.message);
  }
 };
}
