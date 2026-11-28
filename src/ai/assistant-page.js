import "../auth/supabase-browser.js";
const $=id=>document.getElementById(id),messages=$("messages"),history=[];
const api="/api/ai/chat",conversationsApi="/api/ai/conversations";
let conversationId=null;
const greeting="Hello! I’m Barkalmo AI. What would you like help with today?";
const notice=(value,kind="")=>{$("notice").textContent=value;$("notice").className="notice"+(kind?" "+kind:"");};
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
(async()=>{if(!window.barkalmoAuth?.isConfigured){$("connection").textContent="Account authentication is not configured." ;notice("Please contact the platform administrator.","error");$("send").disabled=true;return;}try{const token=await window.barkalmoAuth.getAccessToken();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}$("connection").textContent="Signed in · ready to connect";}catch{$("connection").textContent="Unable to verify account session";notice("Please sign in again to use Barkalmo AI.","error");$("send").disabled=true;}})();
$("form").addEventListener("submit",async event=>{
 event.preventDefault();const prompt=$("prompt").value.trim();if(!prompt||!$("consent").checked)return;
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}
 const button=$("send");button.disabled=true;$("clear-chat").disabled=true;add("user",prompt);notice("Sending your message securely…");
 try{
  const response=await fetch(api,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({message:prompt,history:history.slice(-12),product:"assistant",consent:true}),cache:"no-store"});
  const payload=await response.json().catch(()=>null);
  if(!response.ok){const reason=payload?.error?.message||payload?.message||"Barkalmo AI is temporarily unavailable.";throw new Error(reason);}
  const answer=payload?.data?.text??payload?.text??payload?.data?.output_text;
  if(typeof answer!=="string"||!answer.trim())throw new Error("The AI service did not return any text. Your message is still available below so you can retry.");
  history.push({role:"user",content:prompt},{role:"assistant",content:answer});add("assistant",answer);$("prompt").value="";
  if($("save-history").checked){
   try{
    if(!conversationId){const created=await fetch(conversationsApi,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({title:prompt.slice(0,100)}),cache:"no-store"});const createdData=await created.json().catch(()=>null);if(!created.ok)throw new Error("Could not create saved conversation.");conversationId=createdData?.data?.conversation?.id;if(!conversationId)throw new Error("Saved conversation ID was not returned.");}
    const saved=await fetch(conversationsApi+"/"+encodeURIComponent(conversationId)+"/messages",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({messages:[{role:"user",content:prompt},{role:"assistant",content:answer}]}),cache:"no-store"});
    if(!saved.ok)throw new Error("Could not save this exchange.");
    notice("Response received and saved to your account · 30-day retention · "+(payload.data.provider||"Barkalmo AI"),"success");
   }catch(saveError){notice("Response received, but chat history was not saved: "+saveError.message,"error");}
  }else notice("Response received · "+(payload.data.provider||"Barkalmo AI"),"success");
 }catch(error){const message=error.message||"Could not reach Barkalmo AI.";add("assistant","I could not complete that response. "+message+" Your message has been kept in the input box so you can retry.");notice(message,"error");}
 finally{button.disabled=false;$("clear-chat").disabled=false;$("consent").checked=false;$("prompt").focus();}
});
