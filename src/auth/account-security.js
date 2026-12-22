import "./supabase-browser.js";
import { createFaceCameraController } from "./face-camera.js";
const $=id=>document.getElementById(id);
const note=(v,k="")=>{$("notice").textContent=v;$("notice").className="notice"+(k?" "+k:"");};
const faceNote=(v,k="")=>{$("face-camera-notice").textContent=v;$("face-camera-notice").className="notice"+(k?" "+k:"");};
const auth=window.barkalmoAuth;
const camera=createFaceCameraController({videoElement:$("face-camera-preview")});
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
$("face-camera-start").addEventListener("click",async()=>{
 const start=$("face-camera-start"),stop=$("face-camera-stop");start.disabled=true;
 try{
  const dimensions=await camera.start();
  $("face-camera-preview").classList.add("active");stop.disabled=false;
  faceNote(dimensions.width&&dimensions.height?"Camera preview is active. No image is being captured or sent. Face sign-in remains unavailable.":"Camera opened; waiting for video dimensions. Face sign-in remains unavailable.","good");
 }catch(error){faceNote(error?.message||"Camera access could not be started.","error");}
 finally{start.disabled=false;}
});
$("face-camera-stop").addEventListener("click",()=>{camera.stop();$("face-camera-preview").classList.remove("active");$("face-camera-stop").disabled=true;faceNote("Camera stopped. No image was captured or uploaded.");});
window.addEventListener("pagehide",()=>camera.stop());
$("signout").addEventListener("click",async()=>{
 const b=$("signout");b.disabled=true;b.textContent="Signing out…";
 try{const result=await auth.signOut();if(result.error)throw result.error;location.replace("/login.html");}
 catch(e){b.disabled=false;b.textContent="Sign out this browser";note(e.message||"Sign-out failed. Retry.","error");}
});
init().catch(e=>note(e.message||"Could not load account security information.","error"));
