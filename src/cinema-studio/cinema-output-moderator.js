const text=v=>typeof v==="string"&&v.trim().length>0;
export function createCinemaOutputModerator({endpoint,apiKey,fetchImpl=fetch}={}) {
 if(!text(endpoint)||!text(apiKey))return Object.freeze({configured:false});
 let url;try{url=new URL(endpoint);}catch{return Object.freeze({configured:false});}
 if(url.protocol!=="https:"||url.username||url.password)return Object.freeze({configured:false});
 return Object.freeze({
  configured:true,
  async check({mediaUrl,contentType}={}) {
   let media;try{media=new URL(mediaUrl);}catch{throw Object.assign(new Error("Provider media URL is invalid."),{code:"MODERATION_INPUT_REJECTED"});}
   if(media.protocol!=="https:"||!(media.hostname==="fal.media"||media.hostname.endsWith(".fal.media")))throw Object.assign(new Error("Only trusted provider media can be submitted for moderation."),{code:"MODERATION_INPUT_REJECTED"});
   let response;
   try{response=await fetchImpl(url,{method:"POST",headers:{"authorization":"Bearer "+apiKey,"content-type":"application/json","accept":"application/json"},body:JSON.stringify({media_url:media.toString(),content_type:contentType}),signal:AbortSignal.timeout(90000)});}catch{throw Object.assign(new Error("The content moderation service is unavailable."),{code:"MODERATION_UNAVAILABLE"});}
   const data=await response.json().catch(()=>null);
   if(!response.ok||!["safe","review","blocked"].includes(data?.verdict))throw Object.assign(new Error("The content moderation service did not return a valid decision."),{code:"MODERATION_UNAVAILABLE"});
   if(data.verdict!=="safe")throw Object.assign(new Error("Generated media was blocked or requires human review."),{code:data.verdict==="blocked"?"OUTPUT_MODERATION_REJECTED":"OUTPUT_MODERATION_REVIEW"});
   return Object.freeze({verdict:"safe",provider:text(data.provider)?data.provider:"configured-moderator",reference:text(data.reference)?data.reference.slice(0,160):null});
  }
 });
}
