import "../auth/supabase-browser.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
import {createApiClient} from "../api/client.js";
mountBarkalmoSignOut();

const $=id=>document.getElementById(id);let token=null,client=null,nextCursor=null;
const node=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=String(value);return e;};
function notice(value,error=false){$("notice").textContent=value;$("notice").className="notice"+(error?" error":"");}
async function api(path,{method="GET",body}={}){if(!client)throw new Error("The Barkalmo API base URL is not configured for this environment.");const d=await client.request(path,{method,body});return d.data;}
async function loadRoles(accountId,container,button){
 button.disabled=true;container.hidden=false;container.replaceChildren(node("div","empty","Loading role assignments…"));
 try{
  const result=await api("/v1/admin/accounts/"+encodeURIComponent(accountId)+"/roles");
  const roles=result.roles||[];container.replaceChildren();
  if(!roles.length){container.append(node("div","empty","No role assignments found."));return;}
  for(const role of roles){
   const item=node("div","role-assignment"),summary=node("div","small",role.roleKey+(role.departmentId?" · department "+role.departmentId:"")+" · "+(role.active?"Active":"Revoked"));
   item.append(summary);
   if(role.active&&role.canRevoke){
    const form=node("form","role-revoke-form"),reasonInput=node("input"),revoke=node("button","warn","Revoke role");
    reasonInput.required=true;reasonInput.maxLength=500;reasonInput.placeholder="Reason for revoking "+role.roleKey;revoke.type="submit";form.append(reasonInput,revoke);
    form.addEventListener("submit",async event=>{event.preventDefault();const reason=reasonInput.value.trim();if(!reason||!window.confirm("Revoke the "+role.roleKey+" role from this account?"))return;revoke.disabled=true;try{await api("/v1/admin/accounts/"+encodeURIComponent(accountId)+"/roles/"+encodeURIComponent(role.assignmentId)+"/revoke",{method:"POST",body:{reason}});notice("Role revoked and security audit recorded. The account and other roles remain unchanged.");await loadRoles(accountId,container,button);}catch(error){notice(error.message||"Role revocation failed.",true);revoke.disabled=false;}});
    item.append(form);
   }else if(role.active){item.append(node("div","small","Active · role changes require permissions-management authority."));}
   container.append(item);
  }
 }catch(error){container.replaceChildren(node("div","empty",error.message||"Role assignments could not be loaded."));}
 finally{button.disabled=false;}
}
async function load({cursor=null,append=false}={}){
 const q=new URLSearchParams();if($("search").value.trim())q.set("q",$("search").value.trim());if($("filter-status").value)q.set("status",$("filter-status").value);q.set("limit","50");if(cursor)q.set("cursor",cursor);
 const d=await api("/v1/admin/accounts?"+q.toString());const root=$("accounts");if(!append)root.replaceChildren();
 const accounts=d.accounts||[];nextCursor=d.nextCursor||null;$("load-more").hidden=!nextCursor;$("load-more").disabled=false;
 if(!accounts.length&&!append){root.append(node("div","empty","No matching accounts."));return;}
 for(const a of accounts){
  const item=node("article","account"),row=node("div","row"),left=node("div"),name=node("strong","",a.displayName||"Unnamed account"),email=node("div","small",a.email||"No email"),meta=node("div","small","ID: "+a.id+" · Created: "+(a.createdAt||"Unknown")),right=node("div"),status=node("span","pill",a.status);
  left.append(name,email,meta);
  const select=node("button","","Select");select.type="button";select.addEventListener("click",()=>{$("account-id").value=a.id;});
  const history=node("button","","Security history");history.type="button";history.addEventListener("click",async()=>{try{const h=await api("/v1/admin/accounts/"+encodeURIComponent(a.id)+"/security-history");const events=h.events||[];notice(events.length?events.map(e=>e.occurredAt+" · "+e.action+" · "+(e.actorId||"system")).join(" | "):"No security events returned.");}catch(e){notice(e.message,true);}});
  const rolesButton=node("button","","Roles & access");rolesButton.type="button";const rolesPanel=node("div","role-assignments");rolesPanel.hidden=true;
  rolesButton.addEventListener("click",()=>{if(rolesPanel.hidden)loadRoles(a.id,rolesPanel,rolesButton);else rolesPanel.hidden=true;});
  right.append(status,select,history,rolesButton);row.append(left,right);item.append(row,rolesPanel);root.append(item);
 }
}
$("search-button").addEventListener("click",async()=>{nextCursor=null;$("load-more").hidden=true;try{await load();notice("Account directory refreshed.");}catch(e){notice(e.message,true);}});
$("load-more").addEventListener("click",async()=>{if(!nextCursor)return;$("load-more").disabled=true;try{await load({cursor:nextCursor,append:true});}catch(e){$("load-more").disabled=false;notice(e.message,true);}});
$("search").addEventListener("keydown",e=>{if(e.key==="Enter")$("search-button").click();});
$("invite-form").addEventListener("submit",async e=>{e.preventDefault();try{const departmentId=$("invite-department").value.trim();const result=await api("/v1/admin/accounts/role-invitations",{method:"POST",body:{email:$("email").value.trim(),roleKey:$("role-key").value.trim(),...(departmentId?{departmentId}:{}),reason:$("invite-reason").value.trim()}});notice("Role invitation queued for existing account "+result.account.email+" ("+result.invitation.roleKey+"). Delivery is pending the invitation worker.");e.target.reset();await load();}catch(error){notice(error.message,true);}});
$("status-form").addEventListener("submit",async e=>{e.preventDefault();const id=$("account-id").value.trim(),status=$("status").value;if(!window.confirm("Apply "+status+" to account "+id+"?"))return;try{await api("/v1/admin/accounts/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:{status,reason:$("status-reason").value.trim()}});notice("Account status updated and audited.");e.target.reset();await load();}catch(error){notice(error.message,true);}});
async function init(){try{const provider=window.barkalmoAuth?.getAccessToken;if(typeof provider!=="function")throw new Error("Secure identity provider is not connected. Host must provide barkalmoAuth.getAccessToken().");token=await provider();if(typeof token!=="string"||!token)throw new Error("Sign in to administer accounts.");const baseUrl=import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com";client=createApiClient({baseUrl,getAccessToken:()=>window.barkalmoAuth.getAccessToken()});await load();notice("Authenticated. Account directory loaded from the identity administration API.");}catch(e){notice(e.message,true);$("accounts").replaceChildren(node("div","empty",e.message));}}
init();
