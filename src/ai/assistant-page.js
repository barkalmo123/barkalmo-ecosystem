import "../auth/supabase-browser.js";
const $=id=>document.getElementById(id),messages=$("messages"),history=[];
const api="/api/ai/chat",conversationsApi="/api/ai/conversations";
const selectedFiles=()=>Array.from($("chat-files").files||[]);
$("chat-files").addEventListener("change",()=>{const files=selectedFiles();$("attachment-list").textContent=files.map(f=>f.name+" ("+Math.ceil(f.size/1024)+" KB)").join(" · ");if(files.length>5)notice("Select no more than five files.","error");});
async function uploadChatFiles(token){
 const files=selectedFiles();if(files.length>5)throw new Error("Select no more than five files.");
 const totalBytes=files.reduce((sum,file)=>sum+file.size,0);if(totalBytes>100*1024*1024)throw new Error("The combined attachment size exceeds 100 MB per message.");
 const refs=[];
 const readBase64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error("Could not read the selected file chunk."));reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.readAsDataURL(blob);});
 const sendAction=async body=>{const response=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({...body,consent:true}),cache:"no-store"});const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Private file transfer failed.");return payload?.data||{};};
 for(const file of files){
  const allowed=["text/plain","text/markdown","text/csv","application/json","application/pdf","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/jpeg","image/png","image/webp"];
  if(!allowed.includes(file.type)&&!(/\.(txt|md|csv|json|pdf|docx|jpg|jpeg|png|webp)$/i.test(file.name)))throw new Error(file.name+" is not a supported analysis format.");
  if(file.size>25*1024*1024)throw new Error(file.name+" exceeds the 25 MB per-file analysis limit.");
  if(file.type.startsWith("image/")&&file.size>3*1024*1024)throw new Error(file.name+" exceeds the 3 MB visual analysis limit.");
  const session=await sendAction({action:"create-upload-session",filename:file.name,mime_type:file.type||"application/octet-stream",size_bytes:file.size});
  if(!session.upload_id||!session.chunk_size||!session.total_chunks)throw new Error("The private upload session could not be created.");
  try{
   for(let index=0;index<session.total_chunks;index++){
    const chunk=file.slice(index*session.chunk_size,Math.min(file.size,(index+1)*session.chunk_size));
    await sendAction({action:"upload-chunk",upload_id:session.upload_id,index,data:await readBase64(chunk)});
   }
   const stored=await sendAction({action:"complete-upload-session",upload_id:session.upload_id});
   const path=stored.storage_path||stored.path;if(!path)throw new Error("Private file storage did not return a file reference.");
   refs.push({storage_path:path,filename:file.name,mime_type:file.type||"application/octet-stream"});
  }catch(error){try{await sendAction({action:"abort-upload-session",upload_id:session.upload_id});}catch{}throw error;}
 }
 return refs;
}
let conversationId=null;
const greeting="Hello! I’m Barkalmo AI. What would you like help with today?";
const notice=(value,kind="")=>{$("notice").textContent=value;$("notice").className="notice"+(kind?" "+kind:"");};

const billingFormat=(amountMinor,currency)=>{try{return new Intl.NumberFormat("en-KE",{style:"currency",currency}).format(amountMinor/100);}catch{return String(amountMinor)+" "+currency;}};
const billingStatus=(value)=>{$("billing-status").textContent=value;};
async function billingAction(body){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token)throw new Error("Sign in to manage your subscription.");
 const response=await fetch("/api/ai/subscriptions",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body),cache:"no-store"});
 const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Subscription request failed.");
 return payload?.data||{};
}
function billingNode(parent,textValue,className=""){
 const node=document.createElement("div");node.className=className;node.textContent=textValue;parent.append(node);return node;
}
function billingButton(parent,label,handler){
 const button=document.createElement("button");button.type="button";button.className="billing-action";button.textContent=label;button.addEventListener("click",async()=>{button.disabled=true;try{await handler();}catch(error){billingStatus(error.message);}finally{button.disabled=false;}});parent.append(button);return button;
}
function renderBilling(data){
 window.barkalmoBilling=data;
 const planSelect=$("billing-plan");planSelect.replaceChildren();
 for(const plan of data.plans||[]){
  const option=document.createElement("option");option.value=plan.id;const price=plan.month||plan.year;option.textContent=plan.name+" · "+(price?billingFormat(price.amountMinor,price.currency):"Price unavailable");planSelect.append(option);
 }
 if(!planSelect.options.length){const option=document.createElement("option");option.value="";option.textContent="No paid plans are configured";planSelect.append(option);}
 const active=(data.subscriptions||[]).some(s=>["pending","active","past_due","grace","suspended"].includes(s.status));
 $("billing-start").disabled=!planSelect.options.length||active;
 $("billing-auto-renew").disabled=!data.autoRenewChargesEnabled||active;
 if(!data.autoRenewChargesEnabled)$("billing-auto-renew").checked=false;
 billingStatus(data.autoRenewChargesEnabled?"Automatic card renewal is enabled for eligible, explicitly opted-in cards.":"Automatic renewal charging is currently disabled. No card will be charged automatically.");
 const subs=$("billing-subscriptions");subs.replaceChildren();
 if(!(data.subscriptions||[]).length)billingNode(subs,"No subscription yet.","billing-muted");
 for(const sub of data.subscriptions||[]){
  const item=billingNode(subs,sub.planId+" · "+sub.status+" · renews/ends "+new Date(sub.currentPeriodEnd).toLocaleDateString(),"billing-item");
  const actions=document.createElement("div");actions.className="billing-actions";item.append(actions);
  const consent=(data.renewalConsents||[]).find(x=>x.subscriptionId===sub.id&&x.status==="active");
  if(consent)billingButton(actions,"Disable auto-renew",async()=>{await billingAction({action:"disable_auto_renew",subscriptionId:sub.id});await loadBilling();});
  if(["active","past_due","grace","pending"].includes(sub.status))billingButton(actions,"Cancel subscription",async()=>{await billingAction({action:"cancel",subscriptionId:sub.id,atPeriodEnd:true});await loadBilling();});
 }
 const methods=$("billing-methods");methods.replaceChildren();
 if(!(data.cards||[]).length)billingNode(methods,"No reusable card has been saved with renewal consent.","billing-muted");
 for(const card of data.cards||[]){
  const item=billingNode(methods,(card.cardType||"Card").toUpperCase()+" ending "+(card.last4||"••••")+" · expires "+(card.expMonth||"—")+"/"+(card.expYear||"—"),"billing-item");
  const consent=(data.renewalConsents||[]).find(x=>x.authorizationId===card.authorizationId&&x.status==="active");
  billingNode(item,consent?"Automatic renewal consent active":"Not currently authorized for automatic renewal","billing-muted");
  billingButton(item,"Remove saved card",async()=>{
   if(!window.confirm("Remove this saved card authorization and revoke all linked automatic-renewal permissions?"))return;
   await billingAction({action:"remove_card",authorizationId:card.authorizationId});
   billingStatus("Saved card removed. Linked automatic-renewal permissions have been revoked.");
   await loadBilling();
  });
 }
 const attempts=$("billing-attempts");attempts.replaceChildren();
 if(!(data.renewalAttempts||[]).length)billingNode(attempts,"No renewal attempts recorded.","billing-muted");
 for(const attempt of data.renewalAttempts||[]){
  const item=billingNode(attempts,attempt.status+" · "+billingFormat(attempt.amountMinor,attempt.currency)+" · "+new Date(attempt.periodEnd).toLocaleDateString(),"billing-item");
  if(attempt.authorizationUrl){const link=document.createElement("a");link.href=attempt.authorizationUrl;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Complete Paystack verification";item.append(link);}
  if(attempt.failureCode)billingNode(item,"Reason: "+attempt.failureCode,"billing-muted");
 }
}
async function loadBilling(){
 $("billing-refresh").disabled=true;
 try{const data=await billingAction({action:"billing_overview"});renderBilling(data);}
 catch(error){billingStatus(error.message);$("billing-subscriptions").textContent="Unable to load subscriptions.";$("billing-methods").textContent="Unable to load saved cards.";$("billing-attempts").textContent="Unable to load renewal attempts.";}
 finally{$("billing-refresh").disabled=false;}
}
async function verifyCheckoutReturn(){
 const params=new URLSearchParams(location.search);
 const reference=params.get("reference")||params.get("trxref");
 if(!reference)return;
 billingStatus("Confirming your Paystack payment securely…");
 try{
  const result=await billingAction({action:"verify_reference",reference});
  if(!result.verified){
   billingStatus("Paystack has not confirmed this payment yet ("+(result.status||"pending")+"). Your subscription has not been activated. Refresh this page to check again.");
   return;
  }
  params.delete("reference");params.delete("trxref");
  const query=params.toString();
  history.replaceState(null,"",location.pathname+(query?"?"+query:"")+location.hash);
  billingStatus("Payment verified and your Barkalmo AI subscription is active.");
  await loadBilling();
 }catch(error){billingStatus("We could not confirm this payment yet: "+error.message+". Your payment has not been assumed successful; refresh this page to retry verification.");}
}
$("billing-refresh").addEventListener("click",loadBilling);
$("billing-start").addEventListener("click",async()=>{
 const planId=$("billing-plan").value,interval=$("billing-interval").value,autoRenewConsent=$("billing-auto-renew").checked;
 if(!planId){billingStatus("Choose an available plan first.");return;}
 $("billing-start").disabled=true;
 try{
  const data=await billingAction({action:"start",planId,interval,idempotencyKey:crypto.randomUUID(),autoRenewConsent,renewalConsentVersion:autoRenewConsent?"barkalmo-ai-recurring-v1":null});
  if(data.checkout?.authorizationUrl){location.assign(data.checkout.authorizationUrl);return;}
  if(data.checkout?.paymentDetected){billingStatus("An existing payment was found and is being verified.");}
  else billingStatus("Subscription checkout initialized.");
  await loadBilling();
 }catch(error){billingStatus(error.message);}
 finally{$("billing-start").disabled=false;}
});

function add(role,content){const node=document.createElement("div");node.className="msg "+role;node.textContent=content;messages.append(node);messages.scrollTop=messages.scrollHeight;}
async function resetConversation(){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(conversationId&&token){
  const response=await fetch(conversationsApi+"/"+encodeURIComponent(conversationId),{method:"DELETE",headers:{authorization:"Bearer "+token,accept:"application/json"},cache:"no-store"});
  if(!response.ok)throw new Error("The saved conversation could not be deleted. Please try again.");
 }
 conversationId=null;history.splice(0,history.length);messages.replaceChildren();add("assistant",greeting);notice("Conversation cleared. Saved history, if any, was deleted from your account.");
}
$("clear-chat").addEventListener("click",async()=>{if($("send").disabled)return;$("clear-chat").disabled=true;try{await resetConversation();}catch(e){notice(e.message,"error");}finally{$("clear-chat").disabled=false;}});
(async()=>{if(!window.barkalmoAuth?.isConfigured){$("connection").textContent="Account authentication is not configured." ;notice("Please contact the platform administrator.","error");$("send").disabled=true;return;}try{const token=await window.barkalmoAuth.getAccessToken();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}$("connection").textContent="Signed in · ready to connect";void loadBilling().then(verifyCheckoutReturn);}catch{$("connection").textContent="Unable to verify account session";notice("Please sign in again to use Barkalmo AI.","error");$("send").disabled=true;}})();
$("ai-capability").addEventListener("change",()=>{$("video-settings").hidden=$("ai-capability").value!=="video";});
$("form").addEventListener("submit",async event=>{
 event.preventDefault();const prompt=$("prompt").value.trim();if(!prompt||!$("consent").checked)return;
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}
 const button=$("send"),capability=$("ai-capability").value;button.disabled=true;$("clear-chat").disabled=true;add("user",prompt);notice(capability==="chat"?"Sending your message securely…":"Barkalmo AI is creating your "+capability.replaceAll("-"," ")+"…");
 try{
  if(capability!=="chat"&&selectedFiles().length)throw new Error("File attachments are currently supported with Barkalmo AI chat. Send your files in chat mode, then use Python or project generation in a separate request.");
  if(capability==="image"){
   const response=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action:"generate-image",prompt,consent:true}),cache:"no-store"});
   const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Image generation failed.");
   const data=payload?.data||{};if(!data.storage_path)throw new Error("Generated image was not saved to your private AI workspace.");
   const result=$("project-result");result.hidden=false;result.replaceChildren();
   const heading=document.createElement("strong");heading.textContent="Your image is ready";result.append(heading);
   const note=document.createElement("p");note.className="result-note";note.textContent="Generated with "+(data.provider||"Barkalmo AI")+" · Saved in your private AI workspace.";result.append(note);
   const imageResponse=await fetch("/api/ai/files/content?storage_path="+encodeURIComponent(data.storage_path),{method:"GET",headers:{authorization:"Bearer "+token},cache:"no-store"});if(!imageResponse.ok)throw new Error("The generated image could not be retrieved from private storage.");const imageBlob=await imageResponse.blob(),imageUrl=URL.createObjectURL(imageBlob);
   const preview=document.createElement("img");preview.alt="Image generated by Barkalmo AI";preview.style.cssText="display:block;max-width:100%;max-height:560px;margin:12px auto;border-radius:10px";preview.src=imageUrl;result.append(preview);
   const download=document.createElement("button");download.type="button";download.textContent="Download generated image";download.addEventListener("click",()=>{const url=URL.createObjectURL(imageBlob),a=document.createElement("a");a.href=url;a.download=data.filename||"barkalmo-ai-image";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});result.append(download);
   history.push({role:"user",content:prompt},{role:"assistant",content:"Generated and saved an image to the private AI workspace."});add("assistant","Your image has been generated and saved. Preview and download are available below.");$("prompt").value="";notice("Image generated and stored securely · "+(data.provider||"Barkalmo AI"),"success");
  }else if(capability==="video"){
   const response=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action:"generate-video",prompt,duration:Number($("video-duration").value||5),aspect_ratio:$("video-aspect").value||"16:9",consent:true}),cache:"no-store"});
   const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Video generation could not be queued.");
   let job=payload?.data||{};if(!job.job_token)throw new Error("fal did not return a valid video job token.");
   const result=$("project-result");result.hidden=false;result.replaceChildren();const heading=document.createElement("strong");heading.textContent="Your video is being generated";result.append(heading);
   const note=document.createElement("p");note.className="result-note";note.textContent="fal queue · "+(job.model||"video model")+" · " + $("video-duration").value + " seconds · " + $("video-aspect").value + ". You can keep this page open while the job runs.";result.append(note);
   let completed=null;
   for(;;){
    await new Promise(resolve=>setTimeout(resolve,3000));
    const poll=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action:"poll-video",job_token:job.job_token,consent:true}),cache:"no-store"});
    const state=await poll.json().catch(()=>null);if(!poll.ok)throw new Error(state?.error?.message||state?.error?.code||"Video status check failed.");
    job=state?.data||job;if(job.job_token)sessionStorage.setItem("barkalmo-ai-video-job",job.job_token);
    if(job.status==="COMPLETED"&&job.file?.storage_path){completed=job;break;}
    notice(job.status==="IN_QUEUE"?"Your video is waiting in fal's generation queue…":"fal is generating your video…");
   }
   if(!completed)throw new Error("Video generation did not return a completed file.");
   sessionStorage.removeItem("barkalmo-ai-video-job");
   const videoResponse=await fetch("/api/ai/files/content?storage_path="+encodeURIComponent(completed.file.storage_path),{method:"GET",headers:{authorization:"Bearer "+token},cache:"no-store"});if(!videoResponse.ok)throw new Error("The generated video could not be retrieved from private storage.");
   const videoBlob=await videoResponse.blob(),videoUrl=URL.createObjectURL(videoBlob),preview=document.createElement("video");preview.controls=true;preview.playsInline=true;preview.src=videoUrl;preview.style.cssText="display:block;width:100%;max-height:560px;margin:12px auto;border-radius:10px;background:#000";result.append(preview);
   const download=document.createElement("button");download.type="button";download.textContent="Download generated video";download.addEventListener("click",()=>{const url=URL.createObjectURL(videoBlob),a=document.createElement("a");a.href=url;a.download=completed.file.filename||"barkalmo-ai-video.mp4";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});result.append(download);
   history.push({role:"user",content:prompt},{role:"assistant",content:"Generated and saved a video to the private AI workspace."});add("assistant","Your video has been generated with fal and saved to your private AI workspace. Preview and download are available below.");$("prompt").value="";notice("Video generated and stored securely · fal","success");
  }else if(capability==="python"){
   const response=await fetch("/api/ai/python/execute",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({code:prompt,consent:true}),cache:"no-store"});
   const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Python execution failed.");
   const output=payload?.data??payload;const formatted=typeof output==="string"?output:JSON.stringify(output,null,2);
   const result=$("project-result");result.hidden=false;result.replaceChildren();
   const heading=document.createElement("strong");heading.textContent="Python execution result";result.append(heading);
   const details=document.createElement("pre");details.textContent=typeof output==="object"?"Exit code: "+(output.exit_code??"—")+"\n\n"+(output.stdout||"")+(output.stderr?"\n\nErrors:\n"+output.stderr:""):formatted;details.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;color:#eaf1ff;font:12px ui-monospace,monospace";result.append(details);
   const artifacts=Array.isArray(output?.artifacts)?output.artifacts:[];
   if(artifacts.length){const label=document.createElement("p");label.className="result-note";label.textContent="Generated files saved in your private AI workspace:";result.append(label);for(const artifact of artifacts){const button=document.createElement("button");button.type="button";button.textContent="Download "+(artifact.filename||"generated file");button.addEventListener("click",async()=>{button.disabled=true;try{const r=await fetch("/api/ai/files/content?storage_path="+encodeURIComponent(artifact.storage_path),{method:"GET",headers:{authorization:"Bearer "+token},cache:"no-store"});if(!r.ok)throw new Error("The generated file could not be downloaded.");const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=artifact.filename||"barkalmo-ai-output";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){notice(e.message,"error");}finally{button.disabled=false;}});result.append(button);}}
   add("assistant","Python execution completed. "+artifacts.length+" output file(s) were saved to your private AI workspace.");history.push({role:"user",content:"[Python code executed]\n"+prompt},{role:"assistant",content:"[Python result]\n"+formatted});$("prompt").value="";notice("Python execution completed through the isolated Barkalmo AI execution service.","success");
  }else if(capability!=="chat"){
   const response=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action:"generate-project-from-prompt",consent:true,idempotency_key:crypto.randomUUID(),name:$("project-name").value||"Barkalmo AI Project",project_type:capability,prompt}),cache:"no-store"});
   const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Project generation failed.");
   const data=payload?.data||{};if(!data.files||typeof data.files!=="object")throw new Error("The AI service returned no project files.");
   const result=$("project-result");result.hidden=false;result.replaceChildren();
   const heading=document.createElement("strong");heading.textContent="Your project is ready";result.append(heading);
   const note=document.createElement("p");note.className="result-note";note.textContent=(data.file_count||Object.keys(data.files).length)+" files · "+(data.size_bytes||0)+" bytes · "+(data.provider||"Barkalmo AI")+" · Saved in your private AI workspace.";result.append(note);
   const iframe=document.createElement("iframe");iframe.title="Generated project preview";iframe.setAttribute("sandbox","allow-scripts");result.append(iframe);
   const html=data.files["index.html"];if(typeof html==="string"){const csp='<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data: blob: https:; style-src &#39;unsafe-inline&#39; https:; script-src &#39;unsafe-inline&#39;; font-src data: https:; connect-src &#39;none&#39;; form-action &#39;none&#39;; base-uri &#39;none&#39;">';iframe.srcdoc=/<head[^>]*>/i.test(html)?html.replace(/<head[^>]*>/i,m=>m+csp):csp+html;}else iframe.hidden=true;
   const editor=document.createElement("textarea");editor.spellcheck=false;editor.setAttribute("aria-label","Generated project source files");editor.value=JSON.stringify(data.files,null,2);result.append(editor);
   const download=document.createElement("button");download.type="button";download.textContent="Download complete project ZIP";download.addEventListener("click",async()=>{download.disabled=true;try{const r=await fetch("/api/ai/files/content?storage_path="+encodeURIComponent(data.storage_path||data.path),{method:"GET",headers:{authorization:"Bearer "+token},cache:"no-store"});if(!r.ok)throw new Error("ZIP download failed.");const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(($("project-name").value||"barkalmo-project").replace(/[^A-Za-z0-9._-]/g,"-"))+".zip";a.click();URL.revokeObjectURL(url);}catch(e){notice(e.message,"error");}finally{download.disabled=false;}});
   if(data.storage_path||data.path)result.append(download);else{download.disabled=true;result.append(download);}
   const packageButton=document.createElement("button");packageButton.type="button";packageButton.textContent="Package edited source as ZIP";packageButton.addEventListener("click",async()=>{packageButton.disabled=true;try{const edited=JSON.parse(editor.value);const r=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({action:"package-project",consent:true,name:$("project-name").value||"Barkalmo AI Project",project_type:capability,files:edited}),cache:"no-store"});const p=await r.json().catch(()=>null);if(!r.ok)throw new Error(p?.error?.message||p?.error?.code||"ZIP packaging failed.");const path=p?.data?.storage_path||p?.data?.path;if(!path)throw new Error("The packaged ZIP path was not returned.");const d=await fetch("/api/ai/files/content?storage_path="+encodeURIComponent(path),{method:"GET",headers:{authorization:"Bearer "+token},cache:"no-store"});if(!d.ok)throw new Error("ZIP download failed.");const blob=await d.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="barkalmo-ai-edited-project.zip";a.click();URL.revokeObjectURL(url);notice("Edited project ZIP downloaded.","success");}catch(e){notice(e.message,"error");}finally{packageButton.disabled=false;}});
   result.append(packageButton);history.push({role:"user",content:prompt},{role:"assistant",content:"Generated a "+capability+" project with "+(data.file_count||Object.keys(data.files).length)+" files. A live preview and ZIP export are available in the result above."});add("assistant","I’ve created your "+capability.replaceAll("-"," ")+". Its preview, editable source and ZIP export are available below.");notice("Project generated and stored securely · "+(data.provider||"Barkalmo AI"),"success");
  }else{
   const attachments=await uploadChatFiles(token);
   const response=await fetch(api,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({message:prompt,history:history.slice(-12),product:"barkalmo-ai",consent:true,attachments}),cache:"no-store"});
   const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.message||"Barkalmo AI is temporarily unavailable.");
   const answer=payload?.data?.text??payload?.text??payload?.data?.output_text;if(typeof answer!=="string"||!answer.trim())throw new Error("The AI service did not return any text.");
   history.push({role:"user",content:prompt+(attachments.length?" [Attached files: "+attachments.map(f=>f.filename).join(", ")+"]":"")},{role:"assistant",content:answer});add("assistant",answer);$("prompt").value="";$("chat-files").value="";$("attachment-list").textContent="";
   if($("save-history").checked){try{if(!conversationId){const created=await fetch(conversationsApi,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({title:prompt.slice(0,100)}),cache:"no-store"});const d=await created.json().catch(()=>null);if(!created.ok)throw new Error("Could not create saved conversation.");conversationId=d?.data?.conversation?.id;if(!conversationId)throw new Error("Saved conversation ID was not returned.");}const saved=await fetch(conversationsApi+"/"+encodeURIComponent(conversationId)+"/messages",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({messages:[{role:"user",content:prompt},{role:"assistant",content:answer}]}),cache:"no-store"});if(!saved.ok)throw new Error("Could not save this exchange.");notice("Response received and saved to your account · 30-day retention · "+(payload.data.provider||"Barkalmo AI"),"success");}catch(e){notice("Response received, but chat history was not saved: "+e.message,"error");}}else notice("Response received · "+(payload.data.provider||"Barkalmo AI"),"success");
  }
 }catch(error){const message=error.message||"Could not reach Barkalmo AI.";add("assistant","I could not complete that request. "+message+" Your message has been kept in the input box so you can retry.");notice(message,"error");}
 finally{button.disabled=false;$("clear-chat").disabled=false;$("consent").checked=false;$("prompt").focus();}
});
