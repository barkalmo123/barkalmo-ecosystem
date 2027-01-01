import { createServer } from "node:http";
import { Readable } from "node:stream";
import { extname, resolve, sep } from "node:path";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { createEcosystemGateway } from "../gateway/ecosystem-gateway.js";
import { getEcosystemDispatcherCoverage } from "../gateway/ecosystem-routes.js";
import { buildPlatformReadiness } from "./readiness.js";
import { createPlatformPostgresPool, checkDatabaseReadiness } from "./postgres-pool.js";
import { createPostgresAuditRepository } from "../audit/postgres-audit-repository.js";
import { createAuditSecurityService } from "../audit/audit-security-service.js";
import { createPostgresProducerVerifier } from "../audit/postgres-producer-verifier.js";
import { createAuditSecurityDispatch } from "../audit/audit-security-http.js";
import { validatePlatformAdapters } from "./adapter-contract.js";
import { createCorsPolicy } from "./cors.js";
import { createInvitationDeliveryWorker, createWorkerSealer } from "../identity/invitation-delivery-worker.js";
import { createResendInvitationSender } from "../identity/resend-invitation-sender.js";
import { startInvitationDeliveryLoop } from "../identity/invitation-delivery-loop.js";
import { createResendCareersNotificationSender } from "../careers/resend-careers-notification-sender.js";
import { createCareersNotificationWorker } from "../careers/careers-notification-worker.js";
import { startCareersNotificationLoop } from "../careers/careers-notification-loop.js";
import { createCommerceNotificationWorker } from "../commerce/commerce-notification-worker.js";
import { startCommerceNotificationLoop } from "../commerce/commerce-notification-loop.js";
import { createResendCommerceNotificationSender } from "../commerce/resend-commerce-notification-sender.js";
import { createCommerceChannelDeliveryWorker } from "../commerce/commerce-channel-delivery-worker.js";
import { startCommerceChannelDeliveryLoop } from "../commerce/commerce-channel-delivery-loop.js";
import { createSharedNotificationWorker } from "../notifications/shared-notification-worker.js";
import { createResendSharedNotificationSender } from "../notifications/resend-shared-notification-sender.js";
import { startSharedNotificationLoop } from "../notifications/shared-notification-loop.js";
import { createInvestorNotificationScheduler } from "../investor-platform/investor-notification-scheduler.js";
import { createAfricaTalkingCommerceSmsSender } from "../commerce/africastalking-commerce-sms-sender.js";
import { createWhatsAppCommerceSender } from "../commerce/whatsapp-commerce-sender.js";
import { createPublishedWebsiteHandler } from "../builder/published-website-handler.js";
import { createProductSsoService } from "../auth/product-sso.js";
import { createCareersSsoSessionService } from "../careers/careers-sso-session-service.js";
import { createModulePathProxy, rewriteModuleText } from "./module-path-proxy.js";
import { isCentralModuleApiRoute } from "./central-module-api-paths.js";
import { resolveStaticModulePath } from "./static-module-paths.js";
import { isProtectedAdminDocument, canAccessAdminPage } from "../admin/admin-page-access.js";
import { startCinemaGenerationLoop } from "../cinema-studio/cinema-generation-loop.js";

const staticRoot=resolve(fileURLToPath(new URL("../../dist/",import.meta.url)));
async function readJsonBody(req,maxBytes=16*1024){let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw Object.assign(new Error("Request body too large."),{status:413,code:"PAYLOAD_TOO_LARGE"});chunks.push(chunk);}try{const value=JSON.parse(Buffer.concat(chunks).toString("utf8"));if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Invalid JSON object.");return value;}catch{throw Object.assign(new Error("A valid JSON object is required."),{status:400,code:"INVALID_JSON"});}}
function sendJson(res,status,payload,origin=null,cors=null){let response=new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});if(origin&&cors)response=cors.apply(response,origin);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(JSON.stringify(payload));}
const staticMimeTypes={
 ".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",
 ".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml",
 ".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".gif":"image/gif",
 ".ico":"image/x-icon",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",".pdf":"application/pdf",
 ".webmanifest":"application/manifest+json",".txt":"text/plain; charset=utf-8"
};
function rewriteStaticModuleHtml(source,prefix="/digital"){
 return String(source).replace(/(\b(?:href|src|action|poster|data-[\w-]+)\s*=\s*)(["'])\/(?!\/)([^"']*)\2/gi,(match,start,quote,path)=>{if(path===prefix.slice(1)||path.startsWith(prefix.slice(1)+"/")||path==="services"||path.startsWith("services/")||path==="pricing"||path.startsWith("pricing/"))return match;return start+quote+prefix+"/"+path+quote;}).replace(/<head\b[^>]*>/i,head=>/<base\b/i.test(source)?head:head+'<base href="'+prefix+'/">');
}
async function serveStaticFrontend(req,res,staticModuleRoute=null,authorizeAdminDocument=async()=>false,readOnlyAdmin=null,checkModuleAvailability=null){
 if(req.method!=="GET"&&req.method!=="HEAD")return false;
 let pathname;
 try{pathname=decodeURIComponent(new URL(req.url||"/","http://localhost").pathname);}
 catch{return false;}
 if(pathname.startsWith("/api/")||pathname==="/api"||pathname.startsWith("/auth/")||pathname.startsWith("/health/")||pathname.startsWith("/webhooks/"))return false;
 const moduleRoute=staticModuleRoute||resolveStaticModulePath(pathname);
 if(moduleRoute?.kind==="api")return false;
 let modulePreview=false;
 if(moduleRoute?.moduleId&&typeof checkModuleAvailability==="function"){
  let state;
  try{state=await checkModuleAvailability(req,moduleRoute.moduleId);}catch{state={allowed:false,mode:"off",returnAt:null};}
  if(state&&!state.allowed){
   const query=new URLSearchParams({module:moduleRoute.moduleId,returnTo:req.url||"/digital/"});
   if(state.returnAt)query.set("returnAt",state.returnAt);
   if(state.mode)query.set("mode",state.mode);
   res.writeHead(302,{"location":"/digital/module-maintenance.html?"+query.toString(),"cache-control":"no-store"});res.end();return true;
  }
  if(state?.experience==="preview"){modulePreview=true;res.setHeader("x-barkalmo-module-mode","preview");}
 }
 if(moduleRoute)pathname=moduleRoute.targetPath;
 if(isProtectedAdminDocument(pathname)&&!(await authorizeAdminDocument(req,pathname))){res.writeHead(404,{"content-type":"text/plain; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});res.end("Not found");return true;}
 let filePath=resolve(staticRoot,pathname.replace(/^\/+/, ""));
 if(filePath!==staticRoot&&!filePath.startsWith(staticRoot+sep))return false;
 let info;
 try{
  info=await stat(filePath);
  if(info.isDirectory()){filePath=resolve(filePath,"index.html");info=await stat(filePath);}
  if(!info.isFile())return false;
 }catch{
  if(!moduleRoute||moduleRoute.kind!=="file"||!moduleRoute.suffix||extname(moduleRoute.suffix)||/^\/(?:assets|images|static)\//.test(moduleRoute.suffix))return false;
  filePath=resolve(staticRoot,moduleRoute.entryPath.replace(/^\/+/, ""));
  try{info=await stat(filePath);if(info.isDirectory()){filePath=resolve(filePath,"index.html");info=await stat(filePath);}if(!info.isFile())return false;}catch{return false;}
 }
 const extension=extname(filePath).toLowerCase();
 const contentType=staticMimeTypes[extension]||"application/octet-stream";
 const immutable=/\/(assets|static)\//.test(pathname)||/\/(assets|static)\//.test(moduleRoute?.suffix||"");
 let body=await readFile(filePath);
 if(moduleRoute?.prefix?.startsWith("/digital")&&extension===".html")body=Buffer.from(rewriteStaticModuleHtml(body.toString("utf8"),"/digital"));
 if(moduleRoute?.prefix?.startsWith("/digital")&&[".css",".webmanifest"].includes(extension))body=Buffer.from(rewriteModuleText(body.toString("utf8"),staticMimeTypes[extension]||"text/plain","/digital"));
 if(modulePreview&&extension===".html"){const banner="<div role=\"status\" style=\"position:sticky;top:0;z-index:99999;padding:9px 14px;text-align:center;background:#fff4d8;color:#694b12;font:600 13px system-ui;border-bottom:1px solid #e7d39a\">Preview mode — read-only. Some actions are disabled.</div>";let html=body.toString("utf8");html=/<body[^>]*>/i.test(html)?html.replace(/<body[^>]*>/i,match=>match+banner):banner+html;body=Buffer.from(html);}
 const headers={"content-type":contentType,"content-length":String(body.length),"x-content-type-options":"nosniff","cache-control":extension===".html"?"no-cache":immutable?"public, max-age=31536000, immutable":"public, max-age=300"};
 res.writeHead(200,headers);
 if(req.method==="HEAD"){res.end();return true;}
 res.end(body);
 return true;
}
const adapterPath=process.env.BARKALMO_PLATFORM_ADAPTER_MODULE;
const adapterUrl=adapterPath?pathToFileURL(resolve(adapterPath)).href:new URL("./adapters.js",import.meta.url).href;
const imported=await import(adapterUrl);
if(typeof imported.createPlatformAdapters!=="function")throw new Error("Adapter module must export createPlatformAdapters({pool,env}).");
const pool=createPlatformPostgresPool({Pool:pg.Pool,env:process.env});
const cors=createCorsPolicy({publicAppUrl:process.env.BARKALMO_PUBLIC_APP_URL,allowedOrigins:process.env.BARKALMO_ALLOWED_ORIGINS});
try {
 const adapters=await imported.createPlatformAdapters({pool,env:process.env});
 validatePlatformAdapters(adapters);
 const productSso=createProductSsoService({pool,authenticate:adapters.authenticate,env:process.env});
 const careersSsoSession=createCareersSsoSessionService({authenticate:adapters.authenticate,productSso,clientSecret:process.env.BARKALMO_SSO_CLIENT_SECRET__CAREERS});
 let careersNotificationLoop=null;
 let commerceNotificationLoop=null;
 let commerceChannelDeliveryLoop=null;
 let sharedNotificationLoop=null;
 const careersNotificationEnv=["RESEND_API_KEY","RESEND_FROM_EMAIL","BARKALMO_PUBLIC_APP_URL"];
 const missingCareersNotificationEnv=careersNotificationEnv.filter(key=>!process.env[key]);
 if(missingCareersNotificationEnv.length===0){
  try{
   const careersWorker=createCareersNotificationWorker({pool,sender:createResendCareersNotificationSender()});
   const configuredInterval=Number(process.env.BARKALMO_CAREERS_NOTIFICATION_INTERVAL_MS||30000);
   careersNotificationLoop=startCareersNotificationLoop({worker:careersWorker,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
   console.info("Careers notification polling enabled",{intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
  }catch(error){console.error("Careers notification polling disabled; configuration is invalid",{code:typeof error?.code==="string"?error.code:"INVALID_WORKER_CONFIGURATION"});}
 }else console.warn("Careers notification polling disabled; missing configuration keys",{missing:missingCareersNotificationEnv});
 const missingCommerceNotificationEnv=careersNotificationEnv.filter(key=>!process.env[key]);
 if(missingCommerceNotificationEnv.length===0){
  try{
   const commerceWorker=createCommerceNotificationWorker({pool,sender:createResendCommerceNotificationSender()});
   const configuredInterval=Number(process.env.BARKALMO_COMMERCE_NOTIFICATION_INTERVAL_MS||30000);
   commerceNotificationLoop=startCommerceNotificationLoop({worker:commerceWorker,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
   console.info("Commerce order notification polling enabled",{intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
  }catch(error){console.error("Commerce notification polling disabled; configuration is invalid",{code:typeof error?.code==="string"?error.code:"INVALID_WORKER_CONFIGURATION"});}
 }else console.warn("Commerce notification polling disabled; missing configuration keys",{missing:missingCommerceNotificationEnv});
 const sharedNotificationEnv=["RESEND_API_KEY","RESEND_FROM_EMAIL","BARKALMO_PUBLIC_APP_URL"];
 const missingSharedNotificationEnv=sharedNotificationEnv.filter(key=>!process.env[key]);
 if(missingSharedNotificationEnv.length===0){
  try{
   const notificationSchema=await pool.query("select to_regclass('identity_private.notification_delivery_outbox') as outbox");
   if(notificationSchema.rows?.[0]?.outbox){
    const reminderScheduler=adapters.notificationPublisher?createInvestorNotificationScheduler({pool,publishNotification:adapters.notificationPublisher.publish}):null;
    const sharedWorker=createSharedNotificationWorker({pool,sender:createResendSharedNotificationSender(),beforeRun:reminderScheduler?()=>reminderScheduler.runOnce():null});
    const configuredInterval=Number(process.env.BARKALMO_SHARED_NOTIFICATION_INTERVAL_MS||30000);
    sharedNotificationLoop=startSharedNotificationLoop({worker:sharedWorker,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
    console.info("Shared Barkalmo notification polling enabled",{intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
   }else console.info("Shared notification polling disabled until the reviewed notification migration is applied.");
  }catch(error){console.error("Shared notification polling disabled; configuration is invalid",{code:typeof error?.code==="string"?error.code:"INVALID_WORKER_CONFIGURATION"});}
 }else console.warn("Shared notification polling disabled; missing configuration keys",{missing:missingSharedNotificationEnv});
 const invitationWorkerEnv=["BARKALMO_INVITATION_ENCRYPTION_KEY","RESEND_API_KEY","RESEND_FROM_EMAIL","BARKALMO_PUBLIC_APP_URL"];
 const missingInvitationWorkerEnv=invitationWorkerEnv.filter(key=>!process.env[key]);
 let invitationDeliveryLoop=null;
 let cinemaGenerationLoop=null;
 if(adapters.cinemaGenerationWorker){
  const configuredInterval=Number(process.env.BARKALMO_CINEMA_WORKER_INTERVAL_MS||15000);
  try{cinemaGenerationLoop=startCinemaGenerationLoop({worker:adapters.cinemaGenerationWorker,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:15000});console.info("Cinema Studio generation worker enabled");}
  catch(error){console.error("Cinema Studio generation worker disabled",{code:"CINEMA_WORKER_CONFIGURATION_INVALID"});}
 }else console.info("Cinema Studio generation worker disabled; provider credentials and private storage must both be configured.");
 if(missingInvitationWorkerEnv.length===0){
  try{
   const invitationWorker=createInvitationDeliveryWorker({pool,sealer:createWorkerSealer({env:process.env}),sender:createResendInvitationSender({appUrl:process.env.BARKALMO_PUBLIC_APP_URL})});
   const configuredInterval=Number(process.env.BARKALMO_INVITATION_WORKER_INTERVAL_MS||30000);
   invitationDeliveryLoop=startInvitationDeliveryLoop({worker:invitationWorker,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
   console.info("Invitation delivery polling enabled",{intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
  }catch(error){
   console.error("Invitation delivery polling disabled; configuration is invalid",{code:typeof error?.code==="string"?error.code:"INVALID_WORKER_CONFIGURATION"});
  }
 }else{
  console.warn("Invitation delivery polling disabled; missing configuration keys",{missing:missingInvitationWorkerEnv});
 }
 const smsConfigured=Boolean(process.env.AT_USERNAME&&process.env.AT_API_KEY);
 const whatsappConfigured=Boolean(process.env.WHATSAPP_CLOUD_ACCESS_TOKEN&&process.env.WHATSAPP_PHONE_NUMBER_ID);
 if(smsConfigured||whatsappConfigured){
  try{
   const channelWorker=createCommerceChannelDeliveryWorker({pool,smsSender:smsConfigured?createAfricaTalkingCommerceSmsSender():null,whatsappSender:whatsappConfigured?createWhatsAppCommerceSender():null});
   const configuredInterval=Number(process.env.BARKALMO_COMMERCE_CHANNEL_INTERVAL_MS||30000);
   commerceChannelDeliveryLoop=startCommerceChannelDeliveryLoop({worker:channelWorker,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
   console.info("Commerce SMS and WhatsApp delivery polling enabled",{smsConfigured,whatsappConfigured,intervalMs:Number.isInteger(configuredInterval)&&configuredInterval>=5000&&configuredInterval<=300000?configuredInterval:30000});
  }catch(error){console.error("Commerce channel delivery polling disabled; configuration is invalid",{code:typeof error?.code==="string"?error.code:"INVALID_WORKER_CONFIGURATION"});}
 }else console.info("Commerce SMS and WhatsApp delivery disabled; optional provider credentials are not configured.");
 const repository=createPostgresAuditRepository({pool});
 const verifyProducer=createPostgresProducerVerifier({pool,resolveSecret:adapters.resolveProducerSecret});
 const service=createAuditSecurityService({repository,verifyProducer,resolveAccess:adapters.resolveAccess,resolveDepartmentScope:adapters.resolveDepartmentScope});
 const dispatchers={...(adapters.dispatchers||{}),auditSecurity:createAuditSecurityDispatch({service})};
 const dispatcherCoverage=getEcosystemDispatcherCoverage(dispatchers);
 const gateway=createEcosystemGateway({authenticate:adapters.authenticate,authorize:adapters.authorize,rateLimit:adapters.rateLimit,dispatchers,audit:adapters.audit,moduleAvailabilityService:adapters.moduleAvailability});
 const publishedWebsite=createPublishedWebsiteHandler({pool,domain:process.env.BARKALMO_WEBSITE_DOMAIN||"sites.barkalmo.co.ke"});
 const modulePathProxy=createModulePathProxy({env:process.env});
 const authorizeAdminDocument=async(req,pathname)=>{
  try{
   const raw=String(req.headers.cookie||"");
   const match=raw.split(";").map(part=>part.trim()).find(part=>part.startsWith("barkalmo_admin_session="));
   const token=match?decodeURIComponent(match.slice("barkalmo_admin_session=".length)):"";
   if(!token)return false;
   const identity=await adapters.authenticate(token,{audience:"barkalmo-api"});
   if(!identity||typeof identity.subject!=="string"||!identity.subject)return false;
   const access=await adapters.resolveAccess({accountId:identity.subject});
   return canAccessAdminPage(pathname,access);
  }catch{return false;}
 };
 const resolveRequestIdentity=async(req)=>{
  const authorization=String(req.headers.authorization||"");
  const bearer=authorization.toLowerCase().startsWith("bearer ")?authorization.slice(7).trim():"";
  const cookie=String(req.headers.cookie||"").split(";").map(part=>part.trim()).find(part=>part.startsWith("barkalmo_admin_session="));
  let cookieToken="";try{cookieToken=cookie?decodeURIComponent(cookie.slice("barkalmo_admin_session=".length)):"";}catch{}
  const token=bearer||cookieToken;
  if(!token)return null;
  try{const identity=await adapters.authenticate(token);return identity&&typeof identity.subject==="string"?identity:null;}catch{return null;}
 };
 const checkModuleAvailability=async(req,moduleId)=>{
  const identity=await resolveRequestIdentity(req);
  return adapters.moduleAvailability.getPublicState({moduleId,accountId:identity?.subject??null,method:req.method});
 };
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url||"/","http://localhost");
  const requestOrigin=typeof req.headers.origin==="string"?req.headers.origin:null;
  if(req.method==="OPTIONS"){const preflight=cors.preflight(requestOrigin);if(preflight){res.writeHead(preflight.status,Object.fromEntries(preflight.headers));res.end();}else{res.writeHead(403,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify({error:{code:"ORIGIN_NOT_ALLOWED"}}));}return;}
  try {
  if(req.method==="POST"&&url.pathname==="/auth/admin-page-session"){
   try{
    const match=/^Bearer (\S+)$/i.exec(String(req.headers.authorization||""));
    if(!match){sendJson(res,404,{error:{code:"NOT_FOUND"}});return;}
    const body=await readJsonBody(req);
    const pathname=typeof body.path==="string"?body.path:"";
    if(!isProtectedAdminDocument(pathname)){sendJson(res,404,{error:{code:"NOT_FOUND"}});return;}
    const identity=await adapters.authenticate(match[1],{audience:"barkalmo-api"});
    if(!identity||typeof identity.subject!=="string"||!identity.subject){sendJson(res,404,{error:{code:"NOT_FOUND"}});return;}
    const access=await adapters.resolveAccess({accountId:identity.subject});
    if(!canAccessAdminPage(pathname,access)){sendJson(res,404,{error:{code:"NOT_FOUND"}});return;}
    res.writeHead(204,{"cache-control":"no-store","set-cookie":"barkalmo_admin_session="+encodeURIComponent(match[1])+"; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=300","vary":"Authorization"});
    res.end();return;
   }catch{sendJson(res,404,{error:{code:"NOT_FOUND"}});return;}
  }
   if(req.method==="POST"&&url.pathname==="/api/careers/sso/exchange"){
    if(requestOrigin&&!cors.isAllowed(requestOrigin)){sendJson(res,403,{error:{code:"ORIGIN_NOT_ALLOWED"}},requestOrigin,cors);return;}
    try{
     const body=await readJsonBody(req);
     const result=await careersSsoSession.exchange({authorization:String(req.headers.authorization||""),code:body.code,redirectUri:body.redirectUri,codeVerifier:body.codeVerifier});
     sendJson(res,200,{data:result},requestOrigin,cors);return;
    }catch(error){const status=Number.isInteger(error?.status)?error.status:500;sendJson(res,status,{error:{code:error?.code||"CAREERS_SSO_REQUEST_FAILED",message:status>=500?"The Careers sign-in could not be completed.":error.message}},requestOrigin,cors);return;}
   }
   if(req.method==="POST"&&(url.pathname==="/api/sso/authorize"||url.pathname==="/api/sso/exchange")){
    if(url.pathname==="/api/sso/authorize"&&requestOrigin&&!cors.isAllowed(requestOrigin)){sendJson(res,403,{error:{code:"ORIGIN_NOT_ALLOWED"}});return;}
    if(url.pathname==="/api/sso/exchange"&&requestOrigin){sendJson(res,403,{error:{code:"SERVER_TO_SERVER_ONLY"}});return;}
    try{
     const body=await readJsonBody(req);
     if(url.pathname==="/api/sso/authorize"){
      const match=/^Bearer (\S+)$/i.exec(String(req.headers.authorization||""));
      if(!match){sendJson(res,401,{error:{code:"AUTHENTICATION_REQUIRED"}});return;}
      const result=await productSso.authorize({accessToken:match[1],productId:body.productId,redirectUri:body.redirectUri,codeChallenge:body.codeChallenge,state:body.state});
      sendJson(res,200,{data:result},requestOrigin,cors);return;
     }
     const result=await productSso.exchange({authorization:String(req.headers.authorization||""),code:body.code,redirectUri:body.redirectUri,codeVerifier:body.codeVerifier});
     sendJson(res,200,{data:result});return;
    }catch(error){const status=Number.isInteger(error?.status)?error.status:500;sendJson(res,status,{error:{code:error?.code||"SSO_REQUEST_FAILED",message:status>=500?"The SSO request could not be completed.":error.message}});return;}
   }
   const staticModuleRoute=resolveStaticModulePath(url.pathname);
   // Serve first-party module documents and packaged assets before the migration proxy.
   if(staticModuleRoute && staticModuleRoute.kind!=="api" && await serveStaticFrontend(req,res,staticModuleRoute,authorizeAdminDocument,null,checkModuleAvailability))return;
   // Only explicitly registered first-party Careers API operations bypass the legacy bridge.
   // Unmigrated module endpoints continue to use their configured upstream until cutover is tested.
   if(staticModuleRoute?.kind==="api"&&staticModuleRoute.moduleId){let state;try{state=await checkModuleAvailability(req,staticModuleRoute.moduleId);}catch{state={allowed:false,mode:"off",message:"Module availability could not be verified.",returnAt:null};}if(!state.allowed){const maintenanceUrl="/digital/module-maintenance.html?"+new URLSearchParams({module:staticModuleRoute.moduleId,returnTo:req.url||"/digital/",...(state.returnAt?{returnAt:state.returnAt}:{})}).toString();sendJson(res,503,{error:{code:"MODULE_UNAVAILABLE",message:state.message||"This module is temporarily unavailable.",maintenanceUrl}});return;}}
   const centralModuleApiRoute=isCentralModuleApiRoute(staticModuleRoute,req.method);
   if(!centralModuleApiRoute && modulePathProxy.handleRequest(req,res))return;
   if(staticModuleRoute?.kind==="api"){
    url.pathname=staticModuleRoute.targetPath;
    req.url=url.pathname+url.search;
   }
   if(await serveStaticFrontend(req,res,staticModuleRoute?.kind==="api"?null:staticModuleRoute,authorizeAdminDocument,null,checkModuleAvailability))return;
   if((req.method==="GET"||req.method==="HEAD")&&url.pathname==="/"){res.writeHead(200,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});if(req.method==="HEAD")res.end();else res.end(JSON.stringify({service:"Barkalmo Ecosystem API",status:"online",version:"0.1.0",health:{live:"/health/live",ready:"/health/ready"},documentation:"API routes are available through their approved module endpoints."}));return;}
   if((req.method==="GET"||req.method==="HEAD")&&url.pathname==="/health/live"){res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});if(req.method==="HEAD")res.end();else res.end('{"status":"alive"}');return;}
   if(req.method==="GET"&&url.pathname==="/health/ready"){await checkDatabaseReadiness(pool);const report=buildPlatformReadiness({databaseReady:true,dispatcherCoverage});res.writeHead(report.ready?200:503,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(report));return;}
   const publicSite=await publishedWebsite(req);
   if(publicSite){res.writeHead(publicSite.status,Object.fromEntries(publicSite.headers));if(publicSite.body)Readable.fromWeb(publicSite.body).pipe(res);else res.end();return;}
   const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(typeof v==="string")headers.set(k,v);
   const init={method:req.method,headers};
   if(req.method!=="GET"&&req.method!=="HEAD"){init.body=Readable.toWeb(req);init.duplex="half";}
   const response=cors.apply(await gateway(new Request(new URL(req.url||"/","http://"+(req.headers.host||"localhost")),init)),requestOrigin);
   res.writeHead(response.status,Object.fromEntries(response.headers));
   if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
  } catch(error) {if(url.pathname==="/health/ready"){console.error("Platform readiness check failed",{name:error?.name||"Error",code:error?.code||"UNKNOWN",missingGatewayRoutes:dispatcherCoverage.missingRouteIds,staleGatewayMappings:dispatcherCoverage.staleMappingIds});}if(!res.headersSent){res.writeHead(503,{"content-type":"application/json","cache-control":"no-store"});res.end('{"error":{"code":"SERVICE_UNAVAILABLE"}}');}else res.destroy();}
 });
 server.on("upgrade",(req,socket,head)=>{if(!modulePathProxy.handleUpgrade(req,socket,head))socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");});
 const port=Number(process.env.PORT||10000);if(!Number.isInteger(port)||port<1||port>65535)throw new Error("PORT is invalid.");
 server.on("error",error=>{console.error("Ecosystem API server bind failed",{code:typeof error?.code==="string"?error.code:"UNKNOWN"});process.exit(1);});
 server.listen(port,"0.0.0.0",()=>console.info("Barkalmo Ecosystem API listening",{port}));
 let closing=false;async function shutdown(){if(closing)return;closing=true;server.close(async()=>{try{await invitationDeliveryLoop?.stop();await careersNotificationLoop?.stop();await commerceNotificationLoop?.stop();await commerceChannelDeliveryLoop?.stop();await sharedNotificationLoop?.stop();await cinemaGenerationLoop?.stop();adapters.cinemaStorageRuntime?.close?.();await pool.end();}finally{process.exit(0);}});setTimeout(()=>process.exit(1),10000).unref();}
 process.on("SIGTERM",shutdown);process.on("SIGINT",shutdown);
} catch(error) { await pool.end().catch(()=>{}); throw error; }
