const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function createResendInvitationSender({apiKey=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL,appUrl=process.env.BARKALMO_PUBLIC_APP_URL,fetchImpl=fetch}={}){
 if(typeof apiKey!=="string"||apiKey.trim().length<10)throw new TypeError("RESEND_API_KEY is required.");
 if(typeof from!=="string"||!/^.{1,120}<[^<>\s@]+@[^<>\s@]+>$/.test(from.trim()))throw new TypeError("RESEND_FROM_EMAIL must be a verified sender in 'Name <email>' format.");
 const base=new URL(appUrl);if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw new TypeError("BARKALMO_PUBLIC_APP_URL must be a clean HTTPS URL.");
 if(typeof fetchImpl!=="function")throw new TypeError("A fetch implementation is required.");
 return async function sendInvitation({to,displayName,invitationUrl,expiresAt}={}){
  if(typeof to!=="string"||!/^\S+@\S+\.\S+$/.test(to)||typeof invitationUrl!=="string")fail("INVALID_DELIVERY","Invitation recipient or URL is invalid.");
  const link=new URL(invitationUrl);if(link.origin!==base.origin)fail("INVALID_DELIVERY","Invitation URL origin is not trusted.");
  const name=escapeHtml(displayName||"there"),href=escapeHtml(link.href),expiry=escapeHtml(new Date(expiresAt).toUTCString());
  const html=`<div style="font-family:Arial,sans-serif;line-height:1.6"><h2>You are invited to Barkalmo</h2><p>Hello ${name},</p><p>Your account invitation is ready. Use the secure link below to accept it:</p><p><a href="${href}">Accept invitation</a></p><p>This link expires on ${expiry}. If you were not expecting this invitation, you can ignore this email.</p></div>`;
  const textBody=`Hello ${displayName||"there"},\n\nYou are invited to Barkalmo. Accept your invitation: ${link.href}\n\nThis link expires on ${new Date(expiresAt).toUTCString()}. If you were not expecting this invitation, ignore this email.`;
  let response;try{response=await fetchImpl("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+apiKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({from:from.trim(),to:[to],subject:"Your Barkalmo account invitation",html,text:textBody}),signal:AbortSignal.timeout(12000)});}catch{fail("RESEND_NETWORK_ERROR","Resend could not be reached.");}
  if(!response.ok){const status=response.status;fail(status===429||status>=500?"RESEND_TEMPORARY_ERROR":"RESEND_REJECTED","Resend rejected the invitation delivery.");}
  const result=await response.json().catch(()=>({}));if(typeof result.id!=="string"||!result.id)fail("RESEND_INVALID_RESPONSE","Resend returned an invalid delivery response.");
  return {provider:"resend",messageId:result.id};
 };
}
