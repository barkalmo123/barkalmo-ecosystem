const API_ROOT="https://queue.fal.run/";
const text=value=>typeof value==="string"&&value.trim().length>0;
function safeQueueUrl(value) {
  let url;
  try { url=new URL(value); } catch { throw Object.assign(new Error("Provider returned an invalid queue URL."),{code:"INVALID_PROVIDER_RESPONSE"}); }
  if (url.protocol!=="https:"||url.hostname!=="queue.fal.run"||url.username||url.password) throw Object.assign(new Error("Provider returned an untrusted queue URL."),{code:"INVALID_PROVIDER_RESPONSE"});
  return url.toString();
}
export function createFalQueueProvider({apiKey,modelId,fetchImpl=fetch,timeoutMs=30000,fieldMap={}}={}) {
  if (!text(apiKey)||!text(modelId)||!/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/[a-z0-9._-]+)*$/i.test(modelId)) return Object.freeze({configured:false});
  if (typeof fetchImpl!=="function") throw new TypeError("A fetch implementation is required.");
  const modelUrl=new URL(modelId,API_ROOT);
  const names={prompt:fieldMap.prompt||"prompt",duration:fieldMap.duration===null||fieldMap.duration===""?null:(fieldMap.duration||"duration"),aspectRatio:fieldMap.aspectRatio===null||fieldMap.aspectRatio===""?null:(fieldMap.aspectRatio||"aspect_ratio"),referenceImage:fieldMap.referenceImage||null,resolution:fieldMap.resolution||null,audio:fieldMap.audio||null,generateAudio:fieldMap.generateAudio||null,safetyChecker:fieldMap.safetyChecker||null,safetyTolerance:fieldMap.safetyTolerance||null};
  for (const value of Object.values(names).filter(Boolean)) if (!/^[a-z][a-z0-9_]{0,63}$/i.test(value)) throw new TypeError("Provider input field mapping is invalid.");
  async function request(url,init={}) {
    const target=safeQueueUrl(url);
    let response;
    try { response=await fetchImpl(target,{...init,headers:{authorization:"Key "+apiKey,accept:"application/json",...(init.headers||{})},signal:AbortSignal.timeout(timeoutMs)}); }
    catch { throw Object.assign(new Error("The generation provider could not be reached."),{code:"PROVIDER_NETWORK_ERROR"}); }
    const data=await response.json().catch(()=>null);
    if (!response.ok) throw Object.assign(new Error("The generation provider rejected the request."),{code:response.status===429?"PROVIDER_RATE_LIMITED":"PROVIDER_REQUEST_FAILED",status:response.status});
    return data;
  }
  return Object.freeze({
    configured:true,
    async submit({prompt,durationSeconds,aspectRatio="16:9",referenceImageUrl=null,resolution=null,audioUrl=null,generateAudio=true}={}) {
      if (!text(prompt)||prompt.length>5000||!Number.isInteger(durationSeconds)||durationSeconds<1||durationSeconds>7200) throw new TypeError("A valid generation prompt and duration are required.");
      const payload={[names.prompt]:prompt};
      if(names.duration)payload[names.duration]=durationSeconds;
      if(names.audio&&text(audioUrl)){let audio;try{audio=new URL(audioUrl)}catch{throw new TypeError("Driving audio must be a valid HTTPS URL.");}if(audio.protocol!=="https:")throw new TypeError("Driving audio must use HTTPS.");payload[names.audio]=audio.toString();}
      if(names.generateAudio)payload[names.generateAudio]=generateAudio===true;
      if(names.safetyChecker)payload[names.safetyChecker]=true;
      if(names.safetyTolerance)payload[names.safetyTolerance]=String(fieldMap.safetyToleranceValue||"2");
      if(names.aspectRatio)payload[names.aspectRatio]=names.aspectRatio==="image_size"?({"16:9":"landscape_16_9","9:16":"portrait_16_9","1:1":"square_hd","4:5":"portrait_4_3","2.39:1":"landscape_16_9","4:3":"landscape_4_3"}[aspectRatio]||"landscape_16_9"):aspectRatio;
      if(resolution&&names.resolution)payload[names.resolution]=resolution;else if(resolution&&resolution!=="720p")throw Object.assign(new Error("The configured model does not accept the requested resolution field."),{code:"RESOLUTION_NOT_SUPPORTED"});
      if(referenceImageUrl){if(!names.referenceImage)throw Object.assign(new Error("The configured model does not accept a reference image field."),{code:"REFERENCE_IMAGE_NOT_SUPPORTED"});const image=new URL(referenceImageUrl);if(image.protocol!=="https:")throw new TypeError("Reference image URL must use HTTPS.");payload[names.referenceImage]=names.referenceImage.endsWith("_urls")?[image.toString()]:image.toString();}
      const data=await request(modelUrl.toString(),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
      if (!text(data?.request_id)||!text(data?.status_url)||!text(data?.response_url)||!text(data?.cancel_url)) throw Object.assign(new Error("The generation provider returned an incomplete queue response."),{code:"INVALID_PROVIDER_RESPONSE"});
      return Object.freeze({requestId:data.request_id,statusUrl:safeQueueUrl(data.status_url),responseUrl:safeQueueUrl(data.response_url),cancelUrl:safeQueueUrl(data.cancel_url),queuePosition:Number.isInteger(data.queue_position)?data.queue_position:null});
    },
    async status(statusUrl) {
      const data=await request(statusUrl);
      if (!["IN_QUEUE","IN_PROGRESS","COMPLETED"].includes(data?.status)) throw Object.assign(new Error("The generation provider returned an unknown job status."),{code:"INVALID_PROVIDER_RESPONSE"});
      return Object.freeze({status:data.status,queuePosition:Number.isInteger(data.queue_position)?data.queue_position:null,error:text(data.error)?data.error.slice(0,300):null});
    },
    async cancel(cancelUrl) {
      const target=safeQueueUrl(cancelUrl);
      let response;try{response=await fetchImpl(target,{method:"PUT",headers:{authorization:"Key "+apiKey,accept:"application/json"},signal:AbortSignal.timeout(timeoutMs)});}catch{throw Object.assign(new Error("The provider cancellation request could not be reached."),{code:"PROVIDER_CANCEL_NETWORK_ERROR"});}
      const data=await response.json().catch(()=>null);
      if(["OK","CANCELLATION_REQUESTED"].includes(data?.status))return Object.freeze({status:data.status});
      if(data?.status==="ALREADY_COMPLETED")return Object.freeze({status:"ALREADY_COMPLETED"});
      if(data?.status==="NOT_FOUND")return Object.freeze({status:"NOT_FOUND"});
      throw Object.assign(new Error("The provider rejected the cancellation request."),{code:"PROVIDER_CANCEL_FAILED",status:response.status});
    },
    async result(responseUrl) { return request(responseUrl); }
  });
}
