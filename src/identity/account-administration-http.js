const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
async function read(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(new Error("JSON body required."),{code:"INVALID_BODY"});let v;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Malformed JSON."),{code:"INVALID_BODY"});}if(!object(v))throw Object.assign(new Error("JSON object required."),{code:"INVALID_BODY"});return v;}
const errors={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],VERIFIED_EMAIL_REQUIRED:[403,"VERIFIED_EMAIL_REQUIRED"],INVITATION_INVALID_OR_EXPIRED:[400,"INVITATION_INVALID_OR_EXPIRED"],INVALID_INVITATION_TOKEN:[400,"INVALID_INVITATION"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_QUERY:[400,"INVALID_QUERY"],INVALID_BODY:[400,"INVALID_BODY"],INVALID_INVITATION:[400,"INVALID_INVITATION"],INVALID_REASON:[400,"INVALID_REASON"],ACCOUNT_EXISTS:[409,"ACCOUNT_EXISTS"],ACCOUNT_NOT_ACTIVE:[409,"ACCOUNT_NOT_ACTIVE"],PUBLIC_REGISTRATION_REQUIRED:[410,"PUBLIC_REGISTRATION_REQUIRED"],ROLE_NOT_ASSIGNABLE:[400,"ROLE_NOT_ASSIGNABLE"],INVITATION_DELIVERY_FAILED:[502,"INVITATION_DELIVERY_FAILED"],INVITATION_TOKEN_UNAVAILABLE:[503,"INVITATION_TOKEN_UNAVAILABLE"],INVITATION_DELIVERY_UNAVAILABLE:[503,"INVITATION_DELIVERY_UNAVAILABLE"],INVALID_STATUS:[400,"INVALID_STATUS"],SELF_LOCKOUT_BLOCKED:[409,"SELF_LOCKOUT_BLOCKED"],ACCOUNT_NOT_FOUND:[404,"ACCOUNT_NOT_FOUND"],ACCOUNT_CLOSED:[409,"ACCOUNT_CLOSED"],INVALID_IDENTITY_LINK:[400,"INVALID_IDENTITY_LINK"],INVALID_ROLE_ASSIGNMENT:[400,"INVALID_ROLE_ASSIGNMENT"],ROLE_ASSIGNMENT_NOT_FOUND:[404,"ROLE_ASSIGNMENT_NOT_FOUND"],LAST_ROOT_ADMIN:[409,"LAST_ROOT_ADMIN"],PROVIDER_SUBJECT_UNVERIFIED:[403,"PROVIDER_SUBJECT_UNVERIFIED"],IDENTITY_ALREADY_LINKED:[409,"IDENTITY_ALREADY_LINKED"],IDENTITY_LINK_NOT_FOUND:[404,"IDENTITY_LINK_NOT_FOUND"],IDENTITY_ADAPTER_UNAVAILABLE:[503,"IDENTITY_ADAPTER_UNAVAILABLE"],AUDIT_UNAVAILABLE:[503,"AUDIT_UNAVAILABLE"]};
function failure(e,id){
 const [status,code]=errors[e?.code]??[500,"ACCOUNT_ADMINISTRATION_FAILED"];
 if(status>=500){
  const databaseCode=typeof e?.code==="string"&&/^[0-9A-Z]{5}$/.test(e.code)?e.code:null;
  const constraint=typeof e?.constraint==="string"&&/^[A-Za-z0-9_.-]{1,120}$/.test(e.constraint)?e.constraint:null;
  console.error("Identity account operation failed",{requestId:id,errorCode:typeof e?.code==="string"?e.code:"UNCLASSIFIED",errorName:typeof e?.name==="string"?e.name:"Error",databaseCode,constraint});
 }
 return reply(status,{error:{code,message:status===500?"The account operation could not be completed.":e.message,requestId:id}});
}
export function createAccountAdministrationDispatch({service}={}){if(!service)throw new TypeError("Account administration service required.");return async function dispatch(route,req){
 const actor={accountId:req.identity?.subject,verifiedIdentity:req.verifiedIdentity??null};if(!actor.accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:req.requestId}});
 const path=req.pathname,method=req.method;
 if(route.id==="identity-invitation-accept"&&route.productId==="identity"&&method==="POST"&&path==="/v1/identity/invitations/accept"){
  try{const b=await read(req.body);if(Object.keys(b).some(k=>k!=="token"))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:await service.acceptInvitation({actor,token:b.token})});}
  catch(e){return failure(e,req.requestId);}
 }
 if(!["admin-account-directory","admin-account-administration"].includes(route.id)||route.productId!=="admin")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
 if(route.id==="admin-account-directory"&&method!=="GET"||route.id==="admin-account-administration"&&!["POST","PATCH","DELETE"].includes(method))return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
 try{
 const roleList=path.match(/^[/]v1[/]admin[/]accounts[/]([A-Za-z0-9_-]{3,100})[/]roles$/);if(method==="GET"&&roleList){return reply(200,{data:{roles:await service.listAccountRoles({actor,accountId:roleList[1]})}});}
 const revoke=path.match(/^[/]v1[/]admin[/]accounts[/]([A-Za-z0-9_-]{3,100})[/]roles[/]([0-9a-f-]{36})[/]revoke$/i);if(method==="POST"&&revoke){const b=await read(req.body);if(Object.keys(b).some(k=>k!=="reason"))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:{role:await service.revokeAccountRole({actor,accountId:revoke[1],assignmentId:revoke[2],reason:b.reason})}});}
 if(method==="POST"&&path==="/v1/admin/accounts/role-invitations"){const b=await read(req.body);if(Object.keys(b).some(k=>!["email","roleKey","departmentId","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(201,{data:await service.inviteExistingAccountRole({actor,...b})});}
 const account=path.match(/^\/v1\/admin\/accounts\/([A-Za-z0-9_-]{3,100})\/status$/);if(method==="PATCH"&&account){const b=await read(req.body);if(Object.keys(b).some(k=>!["status","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:{account:await service.setAccountStatus({actor,accountId:account[1],...b})}});}
 const history=path.match(/^\/v1\/admin\/accounts\/([A-Za-z0-9_-]{3,100})\/security-history$/);if(method==="GET"&&history){const q=new URLSearchParams(req.search??"");if([...q.keys()].some(k=>k!=="limit"))return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});return reply(200,{data:{events:await service.getAccountSecurityHistory({actor,accountId:history[1],limit:q.has("limit")?Number(q.get("limit")):50})}});}
 const links=path.match(/^\/v1\/admin\/accounts\/([A-Za-z0-9_-]{3,100})\/identities$/);if(method==="POST"&&links){const b=await read(req.body);if(Object.keys(b).some(k=>!["provider","providerAssertion","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(201,{data:{identity:await service.linkExternalIdentity({actor,accountId:links[1],...b})}});}
 const unlink=path.match(/^\/v1\/admin\/accounts\/([A-Za-z0-9_-]{3,100})\/identities\/([A-Za-z0-9_-]{3,100})$/);if(method==="DELETE"&&unlink){const b=await read(req.body);if(Object.keys(b).some(k=>k!=="reason"))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});return reply(200,{data:{identity:await service.unlinkExternalIdentity({actor,accountId:unlink[1],linkId:unlink[2],reason:b.reason})}});}
 return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
 }catch(e){return failure(e,req.requestId);}
};}
