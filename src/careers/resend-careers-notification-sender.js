const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function createResendCareersNotificationSender({apiKey=process.env.RESEND_API_KEY,from=process.env.RESEND_FROM_EMAIL,appUrl=process.env.BARKALMO_PUBLIC_APP_URL,fetchImpl=fetch}={}){
 if(typeof apiKey!=="string"||apiKey.trim().length<10)throw new TypeError("RESEND_API_KEY is required.");
 if(typeof from!=="string"||!/^.{1,120}<[^<>\s@]+@[^<>\s@]+>$/.test(from.trim()))throw new TypeError("RESEND_FROM_EMAIL must be a verified sender in 'Name <email>' format.");
 const base=new URL(appUrl);if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw new TypeError("BARKALMO_PUBLIC_APP_URL must be a clean HTTPS URL.");
 if(typeof fetchImpl!=="function")throw new TypeError("A fetch implementation is required.");
 return async function sendCareersNotification({to,displayName,subject,textBody,workspacePath="/candidate-workspace.html",digitalPathEnabled=process.env.BARKALMO_DIGITAL_EDGE_ENABLED==="true"}={}){
  if(typeof to!=="string"||!/^\S+@\S+\.\S+$/.test(to)||typeof subject!=="string"||subject.trim().length<3||subject.length>180||typeof textBody!=="string"||!textBody.trim()||textBody.length>5000)fail("INVALID_DELIVERY","Careers notification content is invalid.");
  const name=escapeHtml(displayName||"there"),body=escapeHtml(textBody.trim()).replace(/\r?\n/g,"<br>");
  if(!["/candidate-workspace.html","/careers/recruiter/"].includes(workspacePath))fail("INVALID_WORKSPACE_PATH","Careers notification workspace path is invalid.");
  const publicWorkspacePath=digitalPathEnabled?(workspacePath==="/careers/recruiter/"?"/digital/careers/recruiter/":"/digital/careers/candidate-workspace.html"):workspacePath;
  const workspace=new URL(publicWorkspacePath,base).href;
  const recruiter=workspacePath==="/careers/recruiter/";
  const workspaceLabel=recruiter?"Open recruiter workspace":"Open candidate workspace";
  const footer=recruiter?"This is an automated Careers update. Sign in to Barkalmo to review recruitment activity.":"This is an automated Careers update. Sign in to Barkalmo to review your application.";
  const html=`<div style="font-family:Arial,sans-serif;line-height:1.6;color:#18263d"><h2>Barkalmo Careers</h2><p>Hello ${name},</p><p>${body}</p><p><a href="${escapeHtml(workspace)}">${workspaceLabel}</a></p><p style="color:#64748b;font-size:12px">${footer}</p></div>`;
  let response;try{response=await fetchImpl("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+apiKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({from:from.trim(),to:[to],subject:subject.trim(),html,text:textBody.trim()+"\n\n"+workspaceLabel+": "+workspace}),signal:AbortSignal.timeout(12000)});}catch{fail("RESEND_NETWORK_ERROR","Resend could not be reached.");}
  if(!response.ok)fail(response.status===429||response.status>=500?"RESEND_TEMPORARY_ERROR":"RESEND_REJECTED","Resend rejected the Careers notification.");
  const result=await response.json().catch(()=>({}));if(typeof result.id!=="string"||!result.id)fail("RESEND_INVALID_RESPONSE","Resend returned an invalid delivery response.");
  return {provider:"resend",messageId:result.id};
 };
}
