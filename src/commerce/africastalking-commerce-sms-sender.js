const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
export function createAfricaTalkingCommerceSmsSender({username=process.env.AT_USERNAME,apiKey=process.env.AT_API_KEY,from=process.env.AT_SENDER_ID,fetchImpl=fetch}={}){
 if(!username||!apiKey)throw new TypeError("AT_USERNAME and AT_API_KEY are required.");
 const senderId=typeof from==="string"&&from.trim()?from.trim():null;
 return async function sendCommerceSms({to,text}={}){
  if(typeof to!=="string"||!/^\+[1-9][0-9]{7,14}$/.test(to)||typeof text!=="string"||!text.trim()||text.length>1200)fail("INVALID_SMS","SMS destination or message is invalid.");
  const form=new URLSearchParams({username, to, message:text.trim()});if(senderId)form.set("from",senderId);
  let response;try{response=await fetchImpl("https://api.africastalking.com/version1/messaging",{method:"POST",headers:{apiKey,"content-type":"application/x-www-form-urlencoded",accept:"application/json"},body:form.toString(),signal:AbortSignal.timeout(12000)});}catch{fail("AFRICASTALKING_NETWORK_ERROR","SMS provider could not be reached.");}
  if(!response.ok)fail(response.status===429||response.status>=500?"AFRICASTALKING_TEMPORARY_ERROR":"AFRICASTALKING_REJECTED","SMS provider rejected the message.");
  const payload=await response.json().catch(()=>({}));const recipient=payload.SMSMessageData?.Recipients?.[0];
  if(!recipient||!["Success","Sent"].includes(recipient.status))fail("AFRICASTALKING_DELIVERY_REJECTED","SMS provider did not accept the message.");
  return{provider:"africastalking",messageId:recipient.messageId||null};
 };
}
