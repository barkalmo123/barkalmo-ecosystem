import "./supabase-browser.js";
const $=id=>document.getElementById(id);
const notice=(message,kind="")=>{$("notice").textContent=message;$("notice").className="notice"+(kind?" "+kind:"");};
function selectTab(tab){
 const signin=tab==="signin";
 $("signin-tab").setAttribute("aria-selected",String(signin));
 $("create-tab").setAttribute("aria-selected",String(!signin));
 $("signin-panel").hidden=!signin;$("create-panel").hidden=signin;
}
$("signin-tab").addEventListener("click",()=>selectTab("signin"));
$("create-tab").addEventListener("click",()=>selectTab("create"));
const requested=new URLSearchParams(location.search).get("mode");
if(requested==="create")selectTab("create");
const safeReturn=()=>{const value=new URLSearchParams(location.search).get("returnTo");return value&&value.startsWith("/")&&!value.startsWith("//")&&!value.includes("\\")?value:"/workspace.html";};
$("password-form").addEventListener("submit",async event=>{
 event.preventDefault();const button=$("password-submit");button.disabled=true;notice("Verifying your account…");
 try{const result=await window.barkalmoAuth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});if(result.error)throw result.error;location.replace(safeReturn());}
 catch(error){notice(error.message||"Sign-in failed. Check your details and try again.","error");}
 finally{button.disabled=false;}
});
$("signup-form").addEventListener("submit",async event=>{
 event.preventDefault();const button=$("signup-submit");button.disabled=true;
 const email=$("signup-email").value.trim(),password=$("signup-password").value,confirm=$("signup-confirm").value;
 const displayName=$("signup-name").value.trim(),accountType=$("signup-type").value;
 if(password!==confirm){notice("Your passwords do not match.","error");button.disabled=false;return;}
 if(password.length<8){notice("Use a password with at least 8 characters.","error");button.disabled=false;return;}
 if(!displayName){notice("Enter your name to continue.","error");button.disabled=false;return;}
 try{
  notice("Creating your secure Barkalmo account…");
  const result=await window.barkalmoAuth.signUp({email,password,displayName,accountType});
  if(result.error)throw result.error;
  if(result.data?.session){notice("Your account is ready. Opening your Barkalmo workspace…","success");location.replace(safeReturn());}
  else{notice("Account created. Check your email and confirm your address, then return here to sign in. Your account starts with customer access; staff and authority permissions can only be activated through a verified invitation.","success");$("signup-form").reset();}
 }catch(error){notice(error.message||"Account creation failed. Please try again.","error");}
 finally{button.disabled=false;}
});
$("magic-form").addEventListener("submit",async event=>{
 event.preventDefault();const button=$("magic-submit");button.disabled=true;
 try{const result=await window.barkalmoAuth.sendMagicLink({email:$("magic-email").value.trim()});if(result.error)throw result.error;notice("If this account is eligible, a secure sign-in link has been sent. Check your email.","success");}
 catch(error){notice(error.message||"Could not send a sign-in link.","error");}
 finally{button.disabled=false;}
});
(async()=>{
 if(!window.barkalmoAuth?.isConfigured){notice("Secure authentication is not configured. Please contact the platform administrator.","error");$("password-submit").disabled=true;$("magic-submit").disabled=true;$("signup-submit").disabled=true;return;}
 const token=await window.barkalmoAuth.getAccessToken();if(token)location.replace(safeReturn());else notice("Sign in or create a free customer or business client account.");
})();
