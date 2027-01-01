import "./supabase-browser.js";
const $=id=>document.getElementById(id);
const notice=(message,kind="")=>{$("notice").textContent=message;$("notice").className="notice"+(kind?" "+kind:"");};
const panels=["signin-panel","create-panel","verify-panel","reset-panel"];
function showPanel(name){panels.forEach(id=>$(id).hidden=id!==name);$("signin-tab").setAttribute("aria-selected",String(name==="signin-panel"));$("create-tab").setAttribute("aria-selected",String(name==="create-panel"));$("signin-tab").hidden=name==="verify-panel"||name==="reset-panel";$("create-tab").hidden=$("signin-tab").hidden;}
function selectTab(tab){showPanel(tab==="create"?"create-panel":"signin-panel");}
$("signin-tab").addEventListener("click",()=>selectTab("signin"));$("create-tab").addEventListener("click",()=>selectTab("create"));
$("forgot-open").addEventListener("click",()=>{showPanel("reset-panel");$("reset-request-form").hidden=false;$("new-password-form").hidden=true;notice("Enter your account email. We will send a secure password recovery link.");});
$("resend-confirmation-form").addEventListener("submit",async e=>{e.preventDefault();try{const r=await window.barkalmoAuth.resendConfirmation({email:$("resend-email").value.trim()});if(r.error)throw r.error;notice("If the address has a pending registration, a fresh activation email has been requested.","success");}catch(error){notice(error.message||"Could not resend activation email.","error");}});
$("back-signin").addEventListener("click",()=>{showPanel("signin-panel");notice("Sign in with your verified Barkalmo account.");});
const params=new URLSearchParams(location.search),requested=params.get("mode");
if(requested==="create")selectTab("create");
if(requested==="reset"){showPanel("reset-panel");$("reset-request-form").hidden=true;$("new-password-form").hidden=false;}
const safeReturn=()=>{const value=params.get("returnTo");return value&&value.startsWith("/")&&!value.startsWith("//")&&!value.includes("\\")?value:(location.pathname.startsWith("/digital/")?"/digital/workspace.html":"/workspace.html");};
const productSsoRequested=["client_id","redirect_uri","state","code_challenge"].some(key=>params.has(key));
async function continueAfterAuthentication(){
 if(!productSsoRequested){location.replace(safeReturn());return;}
 const productId=params.get("client_id"),redirectUri=params.get("redirect_uri"),state=params.get("state"),codeChallenge=params.get("code_challenge");
 if(!["community-hub","lms-school","code-studio","careers","connect"].includes(productId)||!redirectUri||!state||!/^[A-Za-z0-9_-]{43}$/.test(codeChallenge||"")||!/^[A-Za-z0-9_-]{16,128}$/.test(state)){notice("The product sign-in request is incomplete or invalid. Return to the product and try again.","error");return;}
 const token=await window.barkalmoAuth.getAccessToken();
 if(!token){notice("Your Barkalmo session has expired. Please sign in again.","error");return;}
 // The Account Centre is a hosted static app. Never allow a build-time localhost
 // API override to escape into a customer browser; always use the deployed central API.
 const authorizeUrl="https://barkalmo-ecosystem-api.onrender.com/api/sso/authorize";
 notice("Connecting securely to your product…");
 const response=await fetch(authorizeUrl,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify({productId,redirectUri,codeChallenge,state})});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok||!payload.data?.code)throw new Error(payload.error?.message||"The product sign-in could not be completed.");
 const callback=new URL(redirectUri);callback.searchParams.set("code",payload.data.code);callback.searchParams.set("state",payload.data.state);location.replace(callback.href);
}
$("password-form").addEventListener("submit",async e=>{e.preventDefault();const b=$("password-submit");b.disabled=true;notice("Verifying your account…");try{const r=await window.barkalmoAuth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(r.error)throw r.error;await continueAfterAuthentication();}catch(error){notice(error.message||"Sign-in failed. Check your details and try again.","error");}finally{b.disabled=false;}});
$("signup-form").addEventListener("submit",async e=>{e.preventDefault();const b=$("signup-submit"),email=$("signup-email").value.trim(),password=$("signup-password").value,confirm=$("signup-confirm").value,displayName=$("signup-name").value.trim(),accountType=$("signup-type").value;if(password!==confirm){notice("Your passwords do not match.","error");return;}if(password.length<8||!displayName){notice("Enter your name and use a password with at least 8 characters.","error");return;}b.disabled=true;try{notice("Creating your account and sending email confirmation…");const r=await window.barkalmoAuth.signUp({email,password,displayName,accountType});if(r.error)throw r.error;if(r.data?.session){notice("Account created and verified. Opening your workspace…","success");await continueAfterAuthentication();return;}$("verify-email").value=email;showPanel("verify-panel");notice("Account created. Check your inbox for an activation link or enter the one-time code below.","success");}catch(error){notice(error.message||"Account creation failed.","error");}finally{b.disabled=false;}});
$("verify-form").addEventListener("submit",async e=>{e.preventDefault();const b=$("verify-submit");b.disabled=true;try{const r=await window.barkalmoAuth.verifyEmailCode({email:$("verify-email").value.trim(),token:$("verify-code").value.trim()});if(r.error)throw r.error;notice("Email confirmed. Your account is active; opening your workspace…","success");await continueAfterAuthentication();}catch(error){notice(error.message||"The activation code could not be verified. Request a new email and try again.","error");}finally{b.disabled=false;}});
$("resend-code").addEventListener("click",async()=>{try{const r=await window.barkalmoAuth.resendConfirmation({email:$("verify-email").value.trim()});if(r.error)throw r.error;notice("A new confirmation email has been requested. Check your inbox and spam folder.","success");}catch(error){notice(error.message||"Could not resend confirmation email.","error");}});
$("magic-form").addEventListener("submit",async e=>{e.preventDefault();const b=$("magic-submit");b.disabled=true;try{const r=await window.barkalmoAuth.sendMagicLink({email:$("magic-email").value.trim()});if(r.error)throw r.error;notice("If the account is eligible, a secure sign-in link has been sent.","success");}catch(error){notice(error.message||"Could not send sign-in link.","error");}finally{b.disabled=false;}});
$("reset-request-form").addEventListener("submit",async e=>{e.preventDefault();try{const r=await window.barkalmoAuth.requestPasswordReset({email:$("reset-email").value.trim()});if(r.error)throw r.error;notice("If an account exists for that address, a password recovery email has been sent. Open its link to choose a new password.","success");}catch(error){notice(error.message||"Could not send recovery email.","error");}});
$("new-password-form").addEventListener("submit",async e=>{e.preventDefault();const password=$("new-password").value;if(password!==$("new-password-confirm").value){notice("Your passwords do not match.","error");return;}try{const r=await window.barkalmoAuth.updatePassword({password});if(r.error)throw r.error;notice("Password updated. You can now sign in with your new password.","success");showPanel("signin-panel");}catch(error){notice(error.message||"Password could not be updated.","error");}});
(async()=>{
 if(!window.barkalmoAuth?.isConfigured){
  notice("Secure authentication is not configured. Please contact the platform administrator.","error");
  ["password-submit","magic-submit","signup-submit","verify-submit"].forEach(id=>{const el=$(id);if(el)el.disabled=true;});
  return;
 }
 try{
  if(requested==="reset"||location.hash.includes("type=recovery")){
   showPanel("reset-panel");$("reset-request-form").hidden=true;$("new-password-form").hidden=false;
   notice("Recovery link accepted. Choose a new password.");
   return;
  }
  const session=await Promise.race([
   window.barkalmoAuth.getSession(),
   new Promise((_,reject)=>setTimeout(()=>reject(new Error("The secure session check timed out.")),8000))
  ]);
  if(session?.error)throw session.error;
  if(session?.data?.session){
   await continueAfterAuthentication();
   return;
  }
  if(location.hash.includes("type=signup")){
   notice("Your email activation link has been accepted. Your account is verified; sign in to continue.","success");
   showPanel("signin-panel");
   return;
  }
  notice("Preview services freely, then sign in or create your free account.");
 }catch(error){
  notice("We could not restore an existing session. You can still sign in or create an account. "+(error?.message||""),"error");
 }
})();
