import "./supabase-browser.js";
const $=id=>document.getElementById(id);
const note=(v,k="")=>{$("notice").textContent=v;$("notice").className="notice"+(k?" "+k:"");};
const auth=window.barkalmoAuth;
async function init(){
 if(!auth?.isConfigured){note("Secure sign-in is not configured in this preview. No account information was loaded.","error");return;}
 const [sessionResult,userResult]=await Promise.all([auth.getSession(),auth.getUser()]);
 if(sessionResult.error||userResult.error)throw new Error("Your session could not be verified. Sign in again.");
 const session=sessionResult.data?.session,user=userResult.data?.user;
 if(!session||!user){note("You are signed out. Sign in to view your account security information.");return;}
 $("email").textContent=user.email||"No email returned";
 $("verified").textContent=user.email_confirmed_at?"Verified":"Not verified";
 $("verified").className=user.email_confirmed_at?"pill":"";
 $("session-status").textContent="Signed in";
 $("expiry").textContent=session.expires_at?new Date(session.expires_at*1000).toLocaleString():"Not provided";
 $("signout").disabled=false;
 note("Your current sign-in identity was verified. Only this browser's session details are shown.","good");
}
$("signout").addEventListener("click",async()=>{
 const b=$("signout");b.disabled=true;b.textContent="Signing out…";
 try{const result=await auth.signOut();if(result.error)throw result.error;location.replace("/login.html");}
 catch(e){b.disabled=false;b.textContent="Sign out this browser";note(e.message||"Sign-out failed. Retry.","error");}
});
init().catch(e=>note(e.message||"Could not load account security information.","error"));
