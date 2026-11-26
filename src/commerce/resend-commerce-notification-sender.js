const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
export function createResendCommerceNotificationSender({apiKey=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL,appUrl=process.env.BARKALMO_PUBLIC_APP_URL,fetchImpl=fetch}={}){
 if(typeof apiKey!=="string"||apiKey.trim().length<10)throw new TypeError("RESEND_API_KEY is required.");
 if(typeof from!=="string"||!/^.{1,120}<[^<>\\s@]+@[^<>\\s@]+>$/.test(from.trim()))throw new TypeError("RESEND_FROM_EMAIL must be a verified sender.");
 const base=new URL(appUrl);if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw new TypeError("BARKALMO_PUBLIC_APP_URL must be a clean HTTPS URL.");
 return async function sendCommerceNotification({to,displayName,subject,textBody}={}){
  if(typeof to!=="string"||!/^\\S+@\\S+\\.\\S+$/.test(to)||typeof subject!=="string"||subject.length<3||subject.length>180||typeof textBody!=="string"||!textBody.trim()||textBody.length>5000)fail("INVALID_DELIVERY","Commerce notification content is invalid.");
  const escape=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const html=`<div style="font-family:Arial,sans-serif;line-height:1.6;color:#18263d"><h2>Barkalmo Marketplace</h2><p>Hello ${escape(displayName||"there")},</p><p>${escape(textBody).replace(/\\r?\\n/g,"<br>")}</p><p><a href="${escape(new URL("/customer-dashboard.html",base).href)}">View your orders</a></p></div>`;
  let response;try{response=await fetchImpl("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+apiKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({from:from.trim(),to:[to],subject:subject.trim(),html,text:textBody.trim()+"\\n\\nOrders: "+new URL("/customer-dashboard.html",base).href}),signal:AbortSignal.timeout(12000)});}catch{fail("RESEND_NETWORK_ERROR","Resend could not be reached.");}
  if(!response.ok)fail(response.status===429||response.status>=500?"RESEND_TEMPORARY_ERROR":"RESEND_REJECTED","Resend rejected the commerce notification.");
  const result=await response.json().catch(()=>({}));if(typeof result.id!=="string"||!result.id)fail("RESEND_INVALID_RESPONSE","Resend returned an invalid delivery response.");
  return{provider:"resend",messageId:result.id};
 };
}
