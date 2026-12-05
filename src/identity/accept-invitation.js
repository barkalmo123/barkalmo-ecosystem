import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const $=id=>document.getElementById(id);
const TOKEN_KEY="barkalmo.pending-invitation.v1";
const note=(message,kind="")=>{$("notice").textContent=message;$("notice").className="notice"+(kind?" "+kind:"");};
function takeToken(){
 const params=new URLSearchParams(location.search);
 const fragment=new URLSearchParams(location.hash.replace(/^#/,""));
 const token=params.get("token")||fragment.get("token");
 if(token){
  try{sessionStorage.setItem(TOKEN_KEY,token);}catch{}
  history.replaceState(null,"",location.pathname);
  params.delete("token");
 }
 try{return sessionStorage.getItem(TOKEN_KEY)||"";}catch{return "";}
}
const token=takeToken();
const auth=window.barkalmoAuth;
const env=import.meta.env||{};
let api=null;
try{
 api=createApiClient({baseUrl:env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>auth?.getAccessToken()});
}catch{}
function showSignIn(){
 $("signin").hidden=false;
 $("signin").href="/account.html?returnTo="+encodeURIComponent("/accept-invitation.html");
}
async function start(){
 if(!token){note("This invitation link is missing its secure token. Open the original invitation email and use its link.","error");return;}
 if(!auth?.isConfigured){note("Secure sign-in is not configured in this preview yet. Please try again after the platform configuration is completed.","error");return;}
 const sessionToken=await auth.getAccessToken();
 if(!sessionToken){note("Sign in with the email address that received this invitation. Your invitation will remain available in this browser session.");showSignIn();return;}
 const userResult=await auth.getUser();
 if(userResult.error||!userResult.data?.user){note("We could not verify your signed-in identity. Sign in again and retry.","error");showSignIn();return;}
 const user=userResult.data.user;
 if(!user.email_confirmed_at){note("Your email address must be verified before this invitation can be accepted. Complete the verification link sent by Supabase, then return here.","error");return;}
 if(!api){note("The ecosystem API address is not configured for this preview. The invitation has not been consumed.","error");return;}
 $("accept").hidden=false;
 note("Signed in as "+(user.email||"your verified email")+". Select Accept invitation to complete account activation.");
}
$("accept").addEventListener("click",async()=>{
 const button=$("accept");button.disabled=true;note("Verifying and accepting your invitation…");
 try{
  const result=await api.request("/v1/identity/invitations/accept",{method:"POST",body:{token}});
  try{sessionStorage.removeItem(TOKEN_KEY);}catch{}
  button.hidden=true;note("Your Barkalmo account is active. You can now continue to the ecosystem.","success");
  const next=document.createElement("a");next.className="action";next.href="/workspace.html";next.textContent="Continue to Barkalmo";button.after(next);
 }catch(error){
  if(error.code==="INVITATION_INVALID_OR_EXPIRED")note("This invitation is invalid, expired, already used, or was sent to a different verified email address. Ask an administrator to issue a new invitation.","error");
  else if(error.code==="AUTHENTICATION_REQUIRED"||error.code==="VERIFIED_EMAIL_REQUIRED"){note("Your sign-in session or email verification is no longer valid. Sign in again and retry.","error");showSignIn();}
  else note((error.message||"The invitation could not be accepted. Please retry or contact an administrator.")+(error.requestId?" Reference: "+error.requestId:""),"error");
 }finally{button.disabled=false;}
});
start().catch(()=>note("The invitation could not be checked. Refresh the page and try again.","error"));
