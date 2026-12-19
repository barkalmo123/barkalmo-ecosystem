const hex=value=>Buffer.from(value||"","base64").toString("hex");
export async function createOfflineCompanyReleaseStorage({env=process.env}={}){
 const keys=["BARKALMO_OFFLINE_COMPANY_S3_ENDPOINT","BARKALMO_OFFLINE_COMPANY_S3_REGION","BARKALMO_OFFLINE_COMPANY_S3_BUCKET","BARKALMO_OFFLINE_COMPANY_S3_ACCESS_KEY_ID","BARKALMO_OFFLINE_COMPANY_S3_SECRET_ACCESS_KEY"];
 if(!keys.some(k=>env[k]))return null;
 if(keys.some(k=>!env[k])||env.BARKALMO_OFFLINE_COMPANY_S3_PRIVATE_BUCKET!=="true")throw new Error("Offline Company installer storage requires complete S3 credentials and explicit private-bucket confirmation.");
 const endpoint=new URL(env.BARKALMO_OFFLINE_COMPANY_S3_ENDPOINT);if(endpoint.protocol!=="https:")throw new Error("Installer storage endpoint must use HTTPS.");
 const {S3Client,PutObjectCommand,HeadObjectCommand,GetObjectCommand}=await import("@aws-sdk/client-s3");
 const {getSignedUrl}=await import("@aws-sdk/s3-request-presigner");
 const client=new S3Client({endpoint:endpoint.href,region:env.BARKALMO_OFFLINE_COMPANY_S3_REGION,forcePathStyle:env.BARKALMO_OFFLINE_COMPANY_S3_FORCE_PATH_STYLE!=="false",credentials:{accessKeyId:env.BARKALMO_OFFLINE_COMPANY_S3_ACCESS_KEY_ID,secretAccessKey:env.BARKALMO_OFFLINE_COMPANY_S3_SECRET_ACCESS_KEY}});
 const bucket=env.BARKALMO_OFFLINE_COMPANY_S3_BUCKET;
 return Object.freeze({
  async createUpload({storageKey,sizeBytes,sha256}){const checksum=Buffer.from(sha256,"hex").toString("base64");const command=new PutObjectCommand({Bucket:bucket,Key:storageKey,ContentType:"application/octet-stream",ContentLength:sizeBytes,ChecksumSHA256:checksum,Metadata:{"barkalmo-artifact-policy":"offline-company-installer-v1"}});const url=await getSignedUrl(client,command,{expiresIn:900});return{url,headers:{"content-type":"application/octet-stream","x-amz-checksum-sha256":checksum},expiresAt:new Date(Date.now()+900000).toISOString()};},
  async inspect({storageKey}){const o=await client.send(new HeadObjectCommand({Bucket:bucket,Key:storageKey,ChecksumMode:"ENABLED"}));const first=await client.send(new GetObjectCommand({Bucket:bucket,Key:storageKey,Range:"bytes=0-31"}));const firstBytes=Buffer.from(await first.Body.transformToByteArray()).toString("base64");let lastBytes="";if(storageKey.toLowerCase().endsWith(".dmg")){const last=await client.send(new GetObjectCommand({Bucket:bucket,Key:storageKey,Range:"bytes=-512"}));lastBytes=Buffer.from(await last.Body.transformToByteArray()).toString("base64");}return{sizeBytes:o.ContentLength,sha256:hex(o.ChecksumSHA256),firstBytes,lastBytes};},
  async createDownload({storageKey,fileName}){const command=new GetObjectCommand({Bucket:bucket,Key:storageKey,ResponseContentDisposition:'attachment; filename="'+fileName.replace(/[^a-z0-9._-]/gi,"_")+'"',ResponseCacheControl:"private, no-store"});const url=await getSignedUrl(client,command,{expiresIn:300});return{url,expiresAt:new Date(Date.now()+300000).toISOString()};},
  close(){client.destroy();}
 });
}
