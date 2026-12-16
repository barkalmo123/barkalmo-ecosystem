const text=v=>typeof v==="string"&&v.trim().length>0;
const ALLOWED_MEDIA_TYPES=new Set(["video/mp4","video/webm","image/png","image/jpeg","image/webp","audio/mpeg","audio/mp4"]);
const MAX_DECISION_BYTES=16*1024;
const invalid=(message,code="MODERATION_INPUT_REJECTED")=>Object.assign(new Error(message),{code});
export function createCinemaOutputModerator({endpoint,apiKey,fetchImpl=fetch,timeoutMs=90000,maxDecisionBytes=MAX_DECISION_BYTES}={}) {
 if(!text(endpoint)||!text(apiKey))return Object.freeze({configured:false});
 let url;try{url=new URL(endpoint);}catch{return Object.freeze({configured:false});}
 if(url.protocol!=="https:"||url.username||url.password||url.hash||url.search||url.port&&url.port!=="443"||!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000||!Number.isSafeInteger(maxDecisionBytes)||maxDecisionBytes<256||maxDecisionBytes>MAX_DECISION_BYTES)return Object.freeze({configured:false});
 return Object.freeze({
  configured:true,
  async check({mediaUrl,contentType}={}) {
   if(!text(mediaUrl)||mediaUrl.length>4096||!ALLOWED_MEDIA_TYPES.has(contentType))throw invalid("Provider media URL or content type is not supported.");
   let media;try{media=new URL(mediaUrl);}catch{throw invalid("Provider media URL is invalid.");}
   const trustedHost=media.hostname==="fal.media"||media.hostname.endsWith(".fal.media")||media.hostname==="storage.googleapis.com";
   if(media.protocol!=="https:"||!trustedHost||media.username||media.password||media.hash||media.port&&media.port!=="443")throw invalid("Only trusted provider media can be submitted for moderation.");
   let response;
   try{
    response=await fetchImpl(url,{method:"POST",redirect:"error",cache:"no-store",headers:{"authorization":"Bearer "+apiKey,"content-type":"application/json","accept":"application/json"},body:JSON.stringify({media_url:media.toString(),content_type:contentType}),signal:AbortSignal.timeout(timeoutMs)});
   }catch{throw Object.assign(new Error("The content moderation service is unavailable."),{code:"MODERATION_UNAVAILABLE"});}
   const declaredLength=Number(response.headers?.get?.("content-length")||0);
   if(declaredLength>maxDecisionBytes)throw Object.assign(new Error("The content moderation decision exceeded the response limit."),{code:"MODERATION_UNAVAILABLE"});
   let raw;
   try{raw=await response.text();}catch{throw Object.assign(new Error("The content moderation service returned an unreadable response."),{code:"MODERATION_UNAVAILABLE"});}
   if(new TextEncoder().encode(raw).byteLength>maxDecisionBytes)throw Object.assign(new Error("The content moderation decision exceeded the response limit."),{code:"MODERATION_UNAVAILABLE"});
   let data;try{data=JSON.parse(raw);}catch{data=null;}
   if(!response.ok||!data||typeof data!=="object"||Array.isArray(data)||!["safe","review","blocked"].includes(data.verdict))throw Object.assign(new Error("The content moderation service did not return a valid decision."),{code:"MODERATION_UNAVAILABLE"});
   if(data.verdict!=="safe")throw Object.assign(new Error("Generated media was blocked or requires human review."),{code:data.verdict==="blocked"?"OUTPUT_MODERATION_REJECTED":"OUTPUT_MODERATION_REVIEW"});
   return Object.freeze({verdict:"safe",provider:text(data.provider)?data.provider.slice(0,120):"configured-moderator",reference:text(data.reference)?data.reference.slice(0,160):null});
  }
 });
}
