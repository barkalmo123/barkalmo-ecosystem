const fail=(code,message)=>Object.assign(new Error(message),{code});
const text=value=>typeof value==="string"&&value.trim().length>0;
const safePath=value=>typeof value==="string"&&value.length<=512&&!value.startsWith("/")&&!value.includes("\\")&&value.split("/").every(part=>part&&part!=="."&&part!==".."&&/^[A-Za-z0-9._-]+$/.test(part));
const encodedPath=value=>value.split("/").map(encodeURIComponent).join("/");
const MAX_BYTES=10*1024*1024;

/**
 * Server-only HR private-file verifier.
 * Objects live only in the dedicated HR Supabase Storage bucket; every file is
 * downloaded server-side and scanned before it can be attached to an HR case.
 */
export function createPrivateHrDocumentAdapter({env=process.env,fetchImpl=fetch}={}){
 const base=String(env.BARKALMO_HR_STORAGE_URL||"").replace(/\\/+$/,"");
 const serviceKey=env.BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY;
 const bucket=env.BARKALMO_HR_STORAGE_BUCKET||"hr-private-documents";
 const scanner=String(env.BARKALMO_HR_MALWARE_SCAN_URL||"").replace(/\\/+$/,"");
 const scannerKey=env.BARKALMO_HR_MALWARE_SCAN_KEY;
 let storageUrl=null,scannerUrl=null;
 if(base){try{storageUrl=new URL(base);}catch{throw fail("HR_DOCUMENT_CONFIG_INVALID","HR private storage URL is invalid.");}}
 if(scanner){try{scannerUrl=new URL(scanner);}catch{throw fail("HR_DOCUMENT_CONFIG_INVALID","HR malware scanner URL is invalid.");}}
 if(storageUrl&&storageUrl.protocol!=="https:"&&storageUrl.hostname!=="localhost")throw fail("HR_DOCUMENT_CONFIG_INVALID","HR private storage must use HTTPS.");
 if(scannerUrl&&scannerUrl.protocol!=="https:"&&scannerUrl.hostname!=="localhost")throw fail("HR_DOCUMENT_CONFIG_INVALID","HR malware scanner must use HTTPS.");
 if(!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(bucket))throw fail("HR_DOCUMENT_CONFIG_INVALID","HR storage bucket name is invalid.");
 const configured=!!(storageUrl&&text(serviceKey)&&scannerUrl&&text(scannerKey));
 async function getPrivateFile({fileId,ownerId}={}){
  if(!configured)throw fail("DOCUMENT_STORAGE_NOT_CONFIGURED","Dedicated HR private storage and malware scanning are not configured.");
  if(!text(ownerId)||!safePath(fileId)||!fileId.startsWith(ownerId+"/"))throw fail("DOCUMENT_NOT_SECURE","The private document path does not belong to this verified candidate.");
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
  let scanned;
  try{
   scanned=await fetchImpl(scannerUrl.toString()+"/v1/scan",{
    method:"POST",headers:{"content-type":"application/octet-stream","x-api-key":scannerKey,"x-file-name":fileId.split("/").pop(),"x-file-sha256":await digest(bytes)},
    body:bytes,signal:AbortSignal.timeout(60000)
   });
  }catch{throw fail("DOCUMENT_SCAN_UNAVAILABLE","Malware scanning is unavailable; the document remains blocked.");}
  if(!scanned.ok)throw fail("DOCUMENT_SCAN_UNAVAILABLE","Malware scanning did not complete; the document remains blocked.");
  const result=await scanned.json().catch(()=>null);
  if(result?.status==="infected"||result?.status==="malicious")throw fail("DOCUMENT_MALWARE_DETECTED","The document was blocked by malware scanning.");
  if(result?.status!=="clean")throw fail("DOCUMENT_SCAN_UNAVAILABLE","The malware scanner did not return a clean verdict.");
  return Object.freeze({status:"scanned_clean",visibility:"private",mimeType:ext==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",sizeBytes:bytes.length});
 }
 return Object.freeze({configured,getPrivateFile});
}
async function digest(bytes){
 const hash=await crypto.subtle.digest("SHA-256",bytes);
 return [...new Uint8Array(hash)].map(value=>value.toString(16).padStart(2,"0")).join("");
}
