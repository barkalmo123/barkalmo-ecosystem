import {randomUUID} from "node:crypto";
import {createWebsiteProjectService} from "./project-service.js";
import {createPostgresWebsiteProjectStore} from "./postgres-project-store.js";
import {createWebsiteAssetHandlers} from "./asset-handlers.js";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function parseBody(bytes){if(!(bytes instanceof Uint8Array))return null;try{const value=JSON.parse(new TextDecoder().decode(bytes));return isObject(value)?value:null;}catch{return null;}}
function parseLimit(search){const raw=new URLSearchParams((search||"").replace(/^\?/,"")).get("limit");if(raw===null)return 20;const n=Number(raw);return Number.isInteger(n)&&n>=1&&n<=100?n:null;}
export function createWebsiteBuilderDispatch({pool,idFactory=randomUUID,now,assetService}={}){
 const store=createPostgresWebsiteProjectStore({pool});
 const service=createWebsiteProjectService({store,idFactory,now});
 return async function dispatch(route,req){
  if(route.id==="website-builder-admin-publications"&&req.method==="GET"){
   if(typeof req.identity?.subject!=="string"||!req.identity.subject)return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage publications.");
   try{
    const result=await pool.query(`select p.project_id as "projectId",p.owner_account_id as "ownerAccountId",p.name,p.status,pub.site_slug as "siteSlug",pub.published_version as "publishedVersion",pub.published_at as "publishedAt"
     from builder.website_publications pub join builder.website_projects p on p.project_id=pub.project_id and p.owner_account_id=pub.owner_account_id
     order by pub.published_at desc limit 500`);
    return reply(200,{data:result.rows});
   }catch{return fail(503,"PUBLICATION_ADMIN_UNAVAILABLE","The publication directory could not be loaded.");}
  }
  if(route.id==="website-builder-admin-publication-action"&&req.method==="POST"){
   if(typeof req.identity?.subject!=="string"||!req.identity.subject)return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage publications.");
   const match=/^\/api\/admin\/builder\/publications\/([A-Za-z0-9_-]{12,160})\/(suspend|restore|unpublish)$/.exec(req.pathname||"");
   if(!match)return fail(400,"INVALID_PUBLICATION_ACTION","The publication action is invalid.");
   const [,projectId,action]=match;
   try{
    if(action==="unpublish"){
     const result=await pool.query(`with removed as (delete from builder.website_publications where project_id=$1 returning project_id,owner_account_id)
      update builder.website_projects p set status='draft',updated_at=now() from removed where p.project_id=removed.project_id and p.owner_account_id=removed.owner_account_id returning p.project_id`,[projectId]);
     return result.rowCount?reply(200,{data:{status:"unpublished"}}):fail(404,"PUBLICATION_NOT_FOUND","Published website not found.");
    }
    const status=action==="suspend"?"suspended":"published";
    const result=await pool.query(`update builder.website_projects p set status=$2,updated_at=now() where p.project_id=$1 and exists(select 1 from builder.website_publications pub where pub.project_id=p.project_id and pub.owner_account_id=p.owner_account_id) returning p.project_id,p.status`,[projectId,status]);
    return result.rowCount?reply(200,{data:result.rows[0]}):fail(404,"PUBLICATION_NOT_FOUND","Published website not found.");
   }catch{return fail(503,"PUBLICATION_ADMIN_UNAVAILABLE","The publication action could not be completed.");}
  }
  if(route.id==="website-builder-publication"&&req.method==="GET"){
   const match=/^\/api\/public\/sites\/([a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?)$/.exec(req.pathname||"");
   if(!match)return fail(400,"INVALID_SITE_SLUG","The public website address is invalid.");
   try{
    const published=await pool.query(`select p.name,v.snapshot,pub.published_version as "publishedVersion"
     from builder.website_publications pub
     join builder.website_projects p on p.project_id=pub.project_id and p.owner_account_id=pub.owner_account_id
     join builder.website_project_versions v on v.project_id=p.project_id and v.owner_account_id=p.owner_account_id and v.version_number=pub.published_version
     where pub.site_slug=$1 and p.status='published' limit 1`,[match[1]]);
    if(!published.rowCount)return fail(404,"PUBLISHED_SITE_NOT_FOUND","This website is not published or has been removed.");
    return reply(200,{data:{name:published.rows[0].name,snapshot:published.rows[0].snapshot,publishedVersion:published.rows[0].publishedVersion}});
   }catch(error){return fail(503,"PUBLICATION_UNAVAILABLE","The published website could not be loaded.");}
  }
  const subject=req.identity?.subject;
  if(typeof subject!=="string"||!subject)return fail(401,"AUTHENTICATION_REQUIRED","Sign in to access your website projects.");
  const identity={authenticated:true,subject};
  const path=req.pathname||"";
  const isProjectAssetRoute=/^\/api\/v1\/builder\/projects\/[^/]+\/assets\/?$/.test(path);
  const isAssetItemRoute=path.startsWith("/api/v1/builder/assets/");
  if(isProjectAssetRoute||isAssetItemRoute){
   if(!assetService)return fail(503,"WEBSITE_MEDIA_STORAGE_NOT_CONFIGURED","Cloud media storage is not configured yet. Your local media library remains available.");
   try{
    const handlers=createWebsiteAssetHandlers({service:assetService,verifyAccessToken:async()=>identity});
    const requestUrl="https://builder.internal"+path+(req.search||"");
    const init={method:req.method,headers:{"authorization":"Bearer gateway-verified"}};
    if(req.method!=="GET"&&req.method!=="HEAD")init.body=req.body instanceof Uint8Array?req.body:new Uint8Array();
    return await handlers.handle(new Request(requestUrl,init));
   }catch(error){return fail(500,"WEBSITE_MEDIA_ERROR","The media library operation could not be completed.");}
  }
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
   const match=/^\/([^/]+)(?:\/(versions(?:\/([^/]+))?|publish|unpublish))?$/.exec(suffix);
   if(!match)return fail(404,"NOT_FOUND","The requested builder resource was not found.");
   const projectId=decodeURIComponent(match[1]);
   if(!/^[A-Za-z0-9_-]{12,160}$/.test(projectId))return fail(400,"INVALID_PROJECT_ID","Project identifier is invalid.");
   if(match[2]==="publish"){
    if(req.method!=="POST")return fail(405,"METHOD_NOT_ALLOWED","Publishing uses POST.");
    const body=parseBody(req.body);const slug=body?.slug;
    if(typeof slug!=="string"||!/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(slug)||["www","api","admin","mail","ftp","sites","builder","support","status"].includes(slug))return fail(400,"INVALID_SITE_SLUG","Choose a lowercase subdomain using letters, numbers and hyphens.");
    const project=await service.get(identity,projectId);if(!project)return fail(404,"PROJECT_NOT_FOUND","Project not found.");
    const publishPricing=await pool.query("select pricing_mode,active from billing_private.service_pricing where service_key='builder.website-plan' limit 1");
    const publishPlan=publishPricing.rows[0];
    if(!publishPlan||!publishPlan.active||publishPlan.pricing_mode==="unset")return fail(409,"WEBSITE_PLAN_NOT_CONFIGURED","The administrator has not configured an active website-builder plan yet.");
    if(publishPlan.pricing_mode!=="free")return fail(publishPlan.pricing_mode==="fixed"?402:409,"WEBSITE_PLAN_NOT_AVAILABLE","Publishing requires an eligible plan or authorized payment. No charge has been made.");
    try{
     const saved=await pool.query(`with publication as (
      insert into builder.website_publications (project_id,owner_account_id,site_slug,published_version,published_at,updated_at)
       values ($1,$2,$3,$4,now(),now())
       on conflict (project_id) do update set site_slug=excluded.site_slug,published_version=excluded.published_version,published_at=now(),updated_at=now()
       returning site_slug,published_version,published_at,project_id,owner_account_id
      ) update builder.website_projects p set status='published',updated_at=now()
       from publication where p.project_id=publication.project_id and p.owner_account_id=publication.owner_account_id
       returning publication.site_slug,publication.published_version,publication.published_at`,[projectId,subject,slug,project.currentVersion]);
     return reply(200,{data:{...saved.rows[0],url:"https://barkalmo.co.ke/published-site.html?slug="+encodeURIComponent(slug)}});
    }catch(error){if(error?.code==="23505")return fail(409,"SITE_SLUG_TAKEN","That website address is already in use. Choose another subdomain.");throw error;}
   }
   if(match[2]==="unpublish"){
    if(req.method!=="POST")return fail(405,"METHOD_NOT_ALLOWED","Unpublishing uses POST.");
    const removed=await pool.query(`with removed as (delete from builder.website_publications where project_id=$1 and owner_account_id=$2 returning project_id,owner_account_id)
     update builder.website_projects p set status='draft',updated_at=now() from removed
     where p.project_id=removed.project_id and p.owner_account_id=removed.owner_account_id returning p.project_id`,[projectId,subject]);
    return removed.rowCount?reply(200,{data:{status:"unpublished"}}):fail(404,"PUBLICATION_NOT_FOUND","No published website was found.");
   }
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
