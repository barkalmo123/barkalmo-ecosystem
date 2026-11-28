const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createLmsSchoolAdminDispatch({env=process.env,fetchImpl=fetch,pool}={}){
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  if(typeof actor!=="string"||!UUID.test(actor))return fail(401,"AUTHENTICATION_REQUIRED","A verified ecosystem administrator account is required.");
  const base=String(env.BARKALMO_LMS_ADMIN_URL||"").replace(/\/+$/,"");
  const secret=env.BARKALMO_LMS_ADMIN_BRIDGE_SECRET;
  if(!base||!/^https:\/\//.test(base)||typeof secret!=="string"||secret.length<32)
   return fail(503,"LMS_ADMIN_BRIDGE_NOT_CONFIGURED","LMS School administration is not connected to the ecosystem yet. Configure the LMS admin bridge URL and shared secret.");
  let target;
  if(route.id==="lms-school-admin-directory"&&req.method==="GET")target="/api/internal/platform/schools";
  else if(route.id==="lms-school-admin-users"&&req.method==="GET")target="/api/internal/platform/school-users";
  else if(route.id==="lms-school-admin-user-approve"&&req.method==="POST"){const match=/^\/api\/admin\/lms-school-users\/([0-9a-f-]{36})\/approve$/.exec(req.pathname||"");if(!match||!UUID.test(match[1]))return fail(400,"INVALID_USER_ACTION","The school administrator approval action is invalid.");target="/api/internal/platform/school-users/"+match[1]+"/approve";}
  else if(route.id==="lms-school-admin-account-link"&&req.method==="POST"){
   const match=/^\/api\/admin\/lms-school-account-links\/([0-9a-f-]{36})$/.exec(req.pathname||"");
   if(!match||!UUID.test(match[1]))return fail(400,"INVALID_SCHOOL_ACCOUNT_LINK","The school account-link action is invalid.");
   const email=String(req.body?.account_email||"").trim().toLowerCase();
   if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return fail(400,"INVALID_ACCOUNT_EMAIL","Enter the email of an existing Barkalmo ecosystem account.");
   if(!pool||typeof pool.query!=="function")return fail(503,"ACCOUNT_DIRECTORY_UNAVAILABLE","The ecosystem account directory is unavailable.");
   const found=await pool.query("select id from identity_private.accounts where lower(email)=lower($1) and status='active' limit 1",[email]);
   if(!found.rows?.[0]?.id)return fail(404,"ACCOUNT_NOT_FOUND","No active Barkalmo ecosystem account uses that email.");
   target="/api/internal/platform/schools/"+match[1]+"/link-account";
   req={...req,body:{account_id:String(found.rows[0].id),confirm_relink:req.body?.confirm_relink===true}};
  }
  else if(route.id==="lms-school-admin-actions"&&req.method==="POST"){
   const match=/^\/api\/admin\/lms-schools\/([0-9a-f-]{36})\/(activate)$/.exec(req.pathname||"");
   if(!match||!UUID.test(match[1]))return fail(400,"INVALID_SCHOOL_ACTION","The school administration action is invalid.");
   target="/api/internal/platform/schools/"+match[1]+"/activate";
  }else return fail(404,"NOT_FOUND","The LMS School administration route was not found.");
  try{
   const headers={"accept":"application/json","x-barkalmo-lms-bridge-secret":secret,"x-barkalmo-actor-id":actor};
   const init={method:req.method,headers,signal:AbortSignal.timeout(12000)};
   if(req.method!=="GET"){headers["content-type"]="application/json";init.body=req.body instanceof Uint8Array?req.body:JSON.stringify(req.body||{});}
   const response=await fetchImpl(base+target,init);
   const payload=await response.json().catch(()=>({error:{message:"LMS administration returned an invalid response."}}));
   return reply(response.status,payload);
  }catch(error){return fail(503,"LMS_ADMIN_BRIDGE_UNAVAILABLE","The LMS administration service could not be reached.");}
 };
}
