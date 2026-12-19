const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const object=value=>value&&typeof value==="object"&&!Array.isArray(value);
const text=value=>typeof value==="string"?value.trim():"";
async function readBody(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(new Error("A JSON body is required."),{status:400,code:"INVALID_BODY"});let value;try{value=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Invalid JSON body."),{status:400,code:"INVALID_JSON"});}if(!object(value))throw Object.assign(new Error("A JSON object is required."),{status:400,code:"INVALID_BODY"});return value;}
export function createOfflineCompanyDeviceDispatch({service,policyService,leaseKeySet=null,releaseService=null,releaseKeySet=null,referenceService=null}={}){
 if(!service)throw new TypeError("Offline Company device service is required.");
 if(!policyService)throw new TypeError("Offline Company lease policy service is required.");
 return async(route,request)=>{
  const actor={accountId:request.identity?.subject};
  try{
   if(route.id.startsWith("offline-company-reference-")){
    if(!referenceService)return reply(503,{error:{code:"REFERENCE_SERVICE_UNAVAILABLE",message:"The approved company reference library is not configured.",requestId:request.requestId}});
    if(route.id==="offline-company-reference-published")return reply(200,{data:{references:await referenceService.listPublished({actor})}});
    if(route.id==="offline-company-reference-admin-list")return reply(200,{data:{references:await referenceService.listAdmin({actor})}});
    if(route.id==="offline-company-reference-create"){const b=await readBody(request.body);return reply(201,{data:await referenceService.createDraft({actor,input:b})});}
    if(route.id==="offline-company-reference-update"){const b=await readBody(request.body);return reply(200,{data:await referenceService.updateDraft({actor,referenceId:text(b.referenceId),input:b})});}
    if(route.id==="offline-company-reference-publish"){const b=await readBody(request.body);return reply(200,{data:await referenceService.publish({actor,referenceId:text(b.referenceId)})});}
    if(route.id==="offline-company-reference-withdraw"){const b=await readBody(request.body);return reply(200,{data:await referenceService.withdraw({actor,referenceId:text(b.referenceId)})});}
   }
   if(route.id==="offline-company-release-keys"){
    if(!releaseKeySet)return reply(503,{error:{code:"RELEASE_KEYS_UNAVAILABLE",message:"Installer release verification keys are not configured.",requestId:request.requestId}});
    return reply(200,{data:releaseKeySet});
   }
   if(route.id.startsWith("offline-company-release-")){
    if(!releaseService)return reply(503,{error:{code:"RELEASE_SERVICE_UNAVAILABLE",message:"Installer release storage or signing is not configured.",requestId:request.requestId}});
    if(route.id==="offline-company-release-upload"){const b=await readBody(request.body);return reply(201,{data:await releaseService.createUpload({actor,version:b.version,platform:b.platform,architecture:b.architecture,fileName:b.fileName,sizeBytes:b.sizeBytes,sha256:b.sha256})});}
    if(route.id==="offline-company-release-finalize"){const b=await readBody(request.body);return reply(200,{data:await releaseService.finalize({actor,releaseId:text(b.releaseId)})});}
    if(route.id==="offline-company-release-publish"){const b=await readBody(request.body);return reply(200,{data:await releaseService.publish({actor,releaseId:text(b.releaseId)})});}
    if(route.id==="offline-company-release-withdraw"){const b=await readBody(request.body);return reply(200,{data:await releaseService.withdraw({actor,releaseId:text(b.releaseId)})});}
    if(route.id==="offline-company-release-list")return reply(200,{data:{releases:await releaseService.list({actor})}});
    if(route.id==="offline-company-release-download"){const b=await readBody(request.body);return reply(200,{data:await releaseService.getDownload({actor,releaseId:text(b.releaseId)})});}
   }
   if(route.id==="offline-company-lease-keys"){
    if(!leaseKeySet)return reply(503,{error:{code:"LEASE_KEYS_UNAVAILABLE",message:"Offline authorization keys are not configured.",requestId:request.requestId}});
    return reply(200,{data:leaseKeySet});
   }
   if(route.id==="offline-company-lease-policy"){
    if(request.method==="GET")return reply(200,{data:await policyService.get({actor})});
    if(request.method==="PUT"){const b=await readBody(request.body);return reply(200,{data:await policyService.update({actor,maxLifetimeSeconds:b.maxLifetimeSeconds,expectedVersion:b.expectedVersion})});}
   }
   if(route.id==="offline-company-activation-key-issue"){
    const b=await readBody(request.body);
    if(!releaseService)return reply(503,{error:{code:"RELEASE_SERVICE_UNAVAILABLE",message:"Published installer releases are not configured.",requestId:request.requestId}});
    const releaseId=text(b.releaseId);
    const published=(await releaseService.list({actor})).find(item=>item.releaseId===releaseId&&item.state==="published");
    if(!published)return reply(409,{error:{code:"RELEASE_NOT_AVAILABLE",message:"Activation keys can only be issued for a published installer release.",requestId:request.requestId}});
    const result=await service.issueActivationKey({actor,targetAccountId:text(b.accountId),releaseId,platform:published.platform,expiresInHours:b.expiresInHours??24});
    return reply(201,{data:result});
   }
   if(route.id==="offline-company-device-enroll"){
    const b=await readBody(request.body);
    const result=await service.enroll({actor,activationKey:text(b.activationKey),publicKey:b.publicKey,platform:b.platform,architecture:b.architecture,deviceLabel:b.deviceLabel,releaseId:b.releaseId});
    return reply(202,{data:result});
   }
   if(route.id==="offline-company-device-challenge"){
    const b=await readBody(request.body);
    const result=await service.createChallenge({actor,deviceId:text(b.deviceId),deviceCredential:text(b.deviceCredential)});
    return reply(200,{data:result});
   }
   if(route.id==="offline-company-device-verify"){
    const b=await readBody(request.body);
    const result=await service.verifyChallenge({actor,challengeId:text(b.challengeId),deviceId:text(b.deviceId),challenge:text(b.challenge),signature:text(b.signature)});
    return reply(200,{data:result});
   }
   if(route.id==="offline-company-device-self")return reply(200,{data:{devices:await service.listMine({actor})}});
   if(route.id==="offline-company-device-pending")return reply(200,{data:{devices:await service.listPending({actor})}});
   if(route.id==="offline-company-device-decision"){
    const b=await readBody(request.body);
    const result=await service.decide({actor,deviceId:text(b.deviceId),decision:b.decision,reason:typeof b.reason==="string"?b.reason:""});
    return reply(200,{data:result});
   }
   if(route.id==="offline-company-device-credential-rotate"){
    const b=await readBody(request.body);
    const result=await service.rotateCredential({actor,deviceId:text(b.deviceId)});
    return reply(200,{data:result});
   }
   return reply(404,{error:{code:"NOT_FOUND",requestId:request.requestId}});
  }catch(error){
   const status=Number.isInteger(error?.status)?error.status:500;
   return reply(status,{error:{code:typeof error?.code==="string"?error.code:"OFFLINE_COMPANY_DEVICE_ERROR",message:status>=500?"The device operation could not be completed.":error.message,requestId:request.requestId}});
  }
 };
}
