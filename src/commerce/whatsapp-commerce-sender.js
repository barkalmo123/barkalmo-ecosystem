const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
export function createWhatsAppCommerceSender({token=process.env.WHATSAPP_CLOUD_ACCESS_TOKEN,phoneNumberId=process.env.WHATSAPP_PHONE_NUMBER_ID,template=process.env.WHATSAPP_ORDER_TEMPLATE||"barkalmo_order_update",language=process.env.WHATSAPP_TEMPLATE_LANGUAGE||"en",fetchImpl=fetch}={}){
 if(!token||!/^\d+$/.test(String(phoneNumberId||"")))throw new TypeError("WhatsApp Cloud access token and phone number ID are required.");
 if(!/^[a-z0-9_]{1,128}$/.test(template)||!/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language))throw new TypeError("WhatsApp template name or language is invalid.");
 return async function sendCommerceWhatsApp({to,orderId,eventLabel,storeName}={}){
  if(typeof to!=="string"||!/^\+[1-9][0-9]{7,14}$/.test(to))fail("INVALID_WHATSAPP_DESTINATION","WhatsApp destination is invalid.");
  const body={messaging_product:"whatsapp",recipient_type:"individual",to:to.replace(/^\+/,""),type:"template",template:{name:template,language:{code:language},components:[{type:"body",parameters:[{type:"text",text:String(eventLabel||"Order update").slice(0,80)},{type:"text",text:String(orderId||"").slice(0,80)},{type:"text",text:String(storeName||"Barkalmo store").slice(0,80)}]}]}};
  let response;try{response=await fetchImpl("https://graph.facebook.com/v22.0/"+phoneNumberId+"/messages",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});}catch{fail("WHATSAPP_NETWORK_ERROR","WhatsApp Cloud API could not be reached.");}
  if(!response.ok)fail(response.status===429||response.status>=500?"WHATSAPP_TEMPORARY_ERROR":"WHATSAPP_REJECTED","WhatsApp Cloud API rejected the message.");
  const payload=await response.json().catch(()=>({}));const id=payload.messages?.[0]?.id;if(typeof id!=="string"||!id)fail("WHATSAPP_INVALID_RESPONSE","WhatsApp Cloud API returned no message ID.");
  return{provider:"whatsapp-cloud",messageId:id};
 };
}
