import {randomUUID} from "node:crypto";
import {createBouncerWebsiteAssetScanner} from "../builder/bouncer-website-asset-scanner.js";

const fail=(code,message)=>Object.assign(new Error(message),{code});
const text=value=>typeof value==="string"&&value.trim().length>0;
const safePath=value=>typeof value==="string"&&value.length<=512&&!value.startsWith("/")&&!value.includes("\\")&&value.split("/").every(part=>part&&part!=="."&&part!==".."&&/^[A-Za-z0-9._-]+$/.test(part));
const encodedPath=value=>value.split("/").map(encodeURIComponent).join("/");
const MAX_BYTES=8*1024*1024;

/**
 * Server-only HR private-file verifier.
 * Objects live only in the dedicated HR Supabase Storage bucket; every file is
 * downloaded server-side and scanned before it can be attached to an HR case.
 */
export function createPrivateHrDocumentAdapter({env=process.env,fetchImpl=fetch}={}){
 const base=String(env.BARKALMO_HR_STORAGE_URL||"https://lelhitonszdahndwibai.supabase.co").replace(/\/+$/,"");
 const serviceKey=env.BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY;
 const bucket=env.BARKALMO_HR_STORAGE_BUCKET||"hr-private-documents";
 const scanner=String(env.BARKALMO_HR_MALWARE_SCAN_URL||env.BARKALMO_WEBSITE_ASSET_SCANNER_URL||"").replace(/\/+$/,"");
 const scannerKey=env.BARKALMO_HR_MALWARE_SCAN_KEY||env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN;
 let storageUrl=null,scannerUrl=null;
 if(base){try{storageUrl=new URL(base);}catch{throw fail("HR_DOCUMENT_CONFIG_INVALID","HR private storage URL is invalid.");}}
 if(scanner){try{scannerUrl=new URL(scanner);}catch{throw fail("HR_DOCUMENT_CONFIG_INVALID","HR malware scanner URL is invalid.");}}
 if(storageUrl&&storageUrl.protocol!=="https:"&&storageUrl.hostname!=="localhost")throw fail("HR_DOCUMENT_CONFIG_INVALID","HR private storage must use HTTPS.");
 if(scannerUrl&&scannerUrl.protocol!=="https:"&&scannerUrl.hostname!=="localhost")throw fail("HR_DOCUMENT_CONFIG_INVALID","HR malware scanner must use HTTPS.");
 if(!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(bucket))throw fail("HR_DOCUMENT_CONFIG_INVALID","HR storage bucket name is invalid.");
 const configured=!!(storageUrl&&text(serviceKey)&&scannerUrl&&text(scannerKey));
 const bouncerScanner=scannerUrl?.hostname==="api.usebouncer.dev"&&text(scannerKey)?createBouncerWebsiteAssetScanner({endpoint:scannerUrl.href,apiKey:scannerKey,objectStorage:{async createReadUrl({objectKey,expiresInSeconds=300}){const response=await fetchImpl(storageUrl.toString()+"/storage/v1/object/sign/"+encodeURIComponent(bucket)+"/"+encodedPath(objectKey),{method:"POST",headers:{apikey:serviceKey,authorization:"Bearer "+serviceKey,"content-type":"application/json"},body:JSON.stringify({expiresIn:expiresInSeconds}),signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error("Private HR file could not be signed for malware scanning.");const data=await response.json().catch(()=>null),signed=data?.signedURL||data?.signedUrl;if(!text(signed))throw new Error("Storage did not return a scanner read URL.");const url=new URL(signed,storageUrl);if(url.origin!==storageUrl.origin)throw new Error("Storage returned an untrusted scanner URL.");return {url:url.toString()};}},fetchImpl}):null;
 async function createUploadTicket({ownerId,onboardingId,filename,contentType,sizeBytes}={}){
  if(!configured)throw fail("DOCUMENT_STORAGE_NOT_CONFIGURED","Dedicated HR private storage and malware scanning are not configured.");
  if(!text(ownerId)||!safePath(onboardingId)||onboardingId.includes("/")||!text(filename)||filename.length>180||!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>MAX_BYTES)throw fail("INVALID_DOCUMENT_UPLOAD","Valid candidate, onboarding ID, filename and file size up to 10 MB are required.");
  const ext=filename.split(".").pop().toLowerCase();
  const allowed=ext==="pdf"&&contentType==="application/pdf"||ext==="docx"&&contentType==="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if(!allowed)throw fail("DOCUMENT_TYPE_NOT_ALLOWED","Only PDF and DOCX employment documents are accepted.");
  const fileId=ownerId+"/"+onboardingId+"/"+randomUUID()+"."+ext;
  let response;
  try{
   response=await fetchImpl(storageUrl.toString()+"/storage/v1/object/upload/sign/"+encodeURIComponent(bucket)+"/"+encodedPath(fileId),{
    method:"POST",headers:{apikey:serviceKey,authorization:"Bearer "+serviceKey,"content-type":"application/json"},
    body:JSON.stringify({upsert:false}),signal:AbortSignal.timeout(15000)
   });
  }catch{throw fail("DOCUMENT_STORAGE_UNAVAILABLE","A private upload could not be prepared.");}
  if(!response.ok)throw fail("DOCUMENT_STORAGE_UNAVAILABLE","A private upload could not be prepared.");
  const result=await response.json().catch(()=>null);
  const signed=result?.signedURL||result?.signedUrl||result?.url;
  if(!text(signed)||!text(result?.token))throw fail("DOCUMENT_STORAGE_UNAVAILABLE","Storage did not return a valid short-lived upload ticket.");
  let uploadUrl;
  try{
   if(/^https:\/\//i.test(signed))uploadUrl=new URL(signed);
   else if(signed.startsWith("/storage/v1/"))uploadUrl=new URL(signed,storageUrl);
   else uploadUrl=new URL("/storage/v1"+(signed.startsWith("/")?signed:"/"+signed),storageUrl);
  }catch{throw fail("DOCUMENT_STORAGE_UNAVAILABLE","Storage returned an invalid upload URL.");}
  if(uploadUrl.origin!==storageUrl.origin)throw fail("DOCUMENT_STORAGE_UNAVAILABLE","Storage returned an untrusted upload URL.");
  if(!uploadUrl.searchParams.has("token"))uploadUrl.searchParams.set("token",result.token);
  return Object.freeze({fileId,uploadUrl:uploadUrl.toString(),method:"PUT",headers:Object.freeze({"content-type":contentType,"x-upsert":"false"}),expiresIn:7200});
 }
 async function getPrivateFile({fileId,ownerId,onboardingId}={}){
  if(!configured)throw fail("DOCUMENT_STORAGE_NOT_CONFIGURED","Dedicated HR private storage and malware scanning are not configured.");
  if(!text(ownerId)||!safePath(fileId)||!fileId.startsWith(ownerId+"/")||(text(onboardingId)&&!fileId.startsWith(ownerId+"/"+onboardingId+"/")))throw fail("DOCUMENT_NOT_SECURE","The private document path does not belong to this verified candidate and onboarding case.");
  const ext=fileId.split(".").pop().toLowerCase();
  if(!["pdf","docx"].includes(ext))throw fail("DOCUMENT_TYPE_NOT_ALLOWED","Only PDF and DOCX employment documents are accepted.");
  let stored;
  try{
   stored=await fetchImpl(storageUrl.toString()+"/storage/v1/object/"+encodeURIComponent(bucket)+"/"+encodedPath(fileId),{
    method:"GET",headers:{apikey:serviceKey,authorization:"Bearer "+serviceKey},signal:AbortSignal.timeout(30000)
   });
  }catch{throw fail("DOCUMENT_STORAGE_UNAVAILABLE","The private HR document could not be retrieved.");}
  if(!stored.ok)throw fail("DOCUMENT_STORAGE_UNAVAILABLE","The private HR document could not be retrieved.");
  const length=Number(stored.headers.get("content-length")||0);
  if(length>MAX_BYTES)throw fail("DOCUMENT_TOO_LARGE","Employment documents must be 10 MB or smaller.");
  const bytes=new Uint8Array(await stored.arrayBuffer());
  if(!bytes.length||bytes.length>MAX_BYTES)throw fail("DOCUMENT_TOO_LARGE","Employment documents must be non-empty and 10 MB or smaller.");
  const signature=ext==="pdf"?new TextDecoder().decode(bytes.slice(0,5))==="%PDF-":bytes[0]===0x50&&bytes[1]===0x4b&&bytes[2]===0x03&&bytes[3]===0x04;
  if(!signature)throw fail("DOCUMENT_CONTENT_INVALID","The uploaded file does not match its permitted document type.");
  if(bouncerScanner){
   let verdict;try{verdict=await bouncerScanner.scan({objectKey:fileId,bytes,contentType:ext==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",sizeBytes:bytes.length});}catch{throw fail("DOCUMENT_SCAN_UNAVAILABLE","Malware scanning is unavailable or the file exceeds the scanner limit; the document remains blocked.");}
   if(verdict?.clean!==true)throw fail("DOCUMENT_MALWARE_DETECTED","The document was blocked by malware scanning.");
  }else{
   let scanned;try{scanned=await fetchImpl(scannerUrl.toString()+"/v1/scan",{method:"POST",headers:{"content-type":"application/octet-stream","x-api-key":scannerKey,"x-file-name":fileId.split("/").pop(),"x-file-sha256":await digest(bytes)},body:bytes,signal:AbortSignal.timeout(60000)});}catch{throw fail("DOCUMENT_SCAN_UNAVAILABLE","Malware scanning is unavailable; the document remains blocked.");}
   if(!scanned.ok)throw fail("DOCUMENT_SCAN_UNAVAILABLE","Malware scanning did not complete; the document remains blocked.");
   const result=await scanned.json().catch(()=>null);if(result?.status==="infected"||result?.status==="malicious")throw fail("DOCUMENT_MALWARE_DETECTED","The document was blocked by malware scanning.");if(result?.status!=="clean")throw fail("DOCUMENT_SCAN_UNAVAILABLE","The malware scanner did not return a clean verdict.");
  }
  return Object.freeze({status:"scanned_clean",visibility:"private",mimeType:ext==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",sizeBytes:bytes.length});
 }
 async function createDownloadTicket({fileId,ownerId,onboardingId}={}){
  const file=await getPrivateFile({fileId,ownerId,onboardingId});
  if(file.status!=="scanned_clean")throw fail("DOCUMENT_NOT_SECURE","Only clean, private documents can be downloaded.");
  let response;
  try{
   response=await fetchImpl(storageUrl.toString()+"/storage/v1/object/sign/"+encodeURIComponent(bucket)+"/"+encodedPath(fileId),{
    method:"POST",headers:{apikey:serviceKey,authorization:"Bearer "+serviceKey,"content-type":"application/json"},
    body:JSON.stringify({expiresIn:300}),signal:AbortSignal.timeout(15000)
   });
  }catch{throw fail("DOCUMENT_STORAGE_UNAVAILABLE","A private download could not be prepared.");}
  if(!response.ok)throw fail("DOCUMENT_STORAGE_UNAVAILABLE","A private download could not be prepared.");
  const result=await response.json().catch(()=>null);
  const signed=result?.signedURL||result?.signedUrl;
  if(!text(signed))throw fail("DOCUMENT_STORAGE_UNAVAILABLE","Storage did not return a signed download URL.");
  let downloadUrl;
  try{downloadUrl=new URL(signed,storageUrl);}catch{throw fail("DOCUMENT_STORAGE_UNAVAILABLE","Storage returned an invalid download URL.");}
  if(downloadUrl.origin!==storageUrl.origin)throw fail("DOCUMENT_STORAGE_UNAVAILABLE","Storage returned an untrusted download URL.");
  return Object.freeze({downloadUrl:downloadUrl.toString(),expiresIn:300,mimeType:file.mimeType,sizeBytes:file.sizeBytes});
 }
 return Object.freeze({configured,createUploadTicket,getPrivateFile,createDownloadTicket});
}
async function digest(bytes){
 const hash=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(hash)].map(value=>value.toString(16).padStart(2,"0")).join("");
}
