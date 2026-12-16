import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
const https=(value,label)=>{let u;try{u=new URL(value)}catch{throw new Error(label+" must be a valid URL.")}if(u.protocol!=="https:")throw new Error(label+" must use HTTPS.");return u};
export async function createCinemaStorageRuntime({env=process.env}={}) {
 const cinemaKeys=["BARKALMO_CINEMA_S3_ENDPOINT","BARKALMO_CINEMA_S3_REGION","BARKALMO_CINEMA_S3_BUCKET","BARKALMO_CINEMA_S3_ACCESS_KEY_ID","BARKALMO_CINEMA_S3_SECRET_ACCESS_KEY"];
 const sharedKeys=["BARKALMO_WEBSITE_ASSET_S3_ENDPOINT","BARKALMO_WEBSITE_ASSET_S3_REGION","BARKALMO_WEBSITE_ASSET_S3_BUCKET","BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID","BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY"];
 const hasCinema=cinemaKeys.some(k=>typeof env[k]==="string"&&env[k].trim());
 const sourceKeys=hasCinema?cinemaKeys:sharedKeys;
 const settings={endpoint:env[sourceKeys[0]],region:env[sourceKeys[1]],bucket:env[sourceKeys[2]],accessKeyId:env[sourceKeys[3]],secretAccessKey:env[sourceKeys[4]],privateBucket:hasCinema?env.BARKALMO_CINEMA_S3_BUCKET_PRIVATE:env.BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE,forcePathStyle:hasCinema?env.BARKALMO_CINEMA_S3_FORCE_PATH_STYLE:env.BARKALMO_WEBSITE_ASSET_S3_FORCE_PATH_STYLE};
 const configured=Object.values(settings).filter(value=>typeof value==="string"&&value.trim()).length;
 if(!configured)return null;
 if(!settings.endpoint||!settings.region||!settings.bucket||!settings.accessKeyId||!settings.secretAccessKey||settings.privateBucket!=="true")throw new Error("Cinema Studio storage requires complete shared S3 settings and explicit private-bucket confirmation.");
 const endpoint=https(settings.endpoint,"Cinema S3 endpoint");
 const {S3Client,PutObjectCommand,GetObjectCommand,HeadObjectCommand,DeleteObjectCommand,CreateMultipartUploadCommand,UploadPartCommand,CompleteMultipartUploadCommand,AbortMultipartUploadCommand}=await import("@aws-sdk/client-s3");
 const {getSignedUrl}=await import("@aws-sdk/s3-request-presigner");
 const client=new S3Client({endpoint:endpoint.href,region:settings.region,forcePathStyle:settings.forcePathStyle!=="false",credentials:{accessKeyId:settings.accessKeyId,secretAccessKey:settings.secretAccessKey}});
 const bucket=settings.bucket;
 return Object.freeze({
  configured:true,
  async putGenerated({ownerId,projectId,jobId,bytes,contentType,extension}) {
   if(!/^[0-9a-f-]{36}$/i.test(ownerId)||!/^[0-9a-f-]{36}$/i.test(projectId)||!/^[0-9a-f-]{36}$/i.test(jobId)||!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>500*1024*1024)throw new TypeError("Generated asset metadata or size is invalid.");
   if(!["video/mp4","video/webm","image/png","image/jpeg","image/webp","audio/mpeg","audio/mp4"].includes(contentType))throw new TypeError("Generated asset content type is not allowed.");
   const ext=/^(mp4|webm|png|jpg|webp|mp3|m4a)$/.test(extension)?extension:"bin";
   const key="cinema-assets/"+ownerId+"/"+projectId+"/"+jobId+"/"+randomUUID()+"."+ext;
   await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes,ContentType:contentType,ContentLength:bytes.byteLength,Metadata:{"barkalmo-media-policy":"cinema-generated-private-v1"}}));
   return {storageKey:key,sizeBytes:bytes.byteLength};
  },
  async putAssembled({ownerId,projectId,assemblyId,bytes}) {
   if(!/^[0-9a-f-]{36}$/i.test(ownerId)||!/^[0-9a-f-]{36}$/i.test(projectId)||!/^[0-9a-f-]{36}$/i.test(assemblyId)||!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>1024*1024*1024)throw new TypeError("Assembled production metadata or size is invalid.");
   const key="cinema-assets/"+ownerId+"/"+projectId+"/final/"+assemblyId+".mp4";
   await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes,ContentType:"video/mp4",ContentLength:bytes.byteLength,Metadata:{"barkalmo-media-policy":"cinema-final-private-v1"}}));
   return {storageKey:key,sizeBytes:bytes.byteLength};
  },
  async putAssembledFile({ownerId,projectId,assemblyId,filePath}) {
   if(!/^[0-9a-f-]{36}$/i.test(ownerId)||!/^[0-9a-f-]{36}$/i.test(projectId)||!/^[0-9a-f-]{36}$/i.test(assemblyId)||typeof filePath!=="string"||!filePath)throw new TypeError("Assembled production metadata or file path is invalid.");
   const file=await stat(filePath),maxBytes=Number(env.BARKALMO_CINEMA_MAX_FINAL_BYTES||4*1024*1024*1024);
   if(!Number.isSafeInteger(file.size)||file.size<=0||!Number.isFinite(maxBytes)||maxBytes<=0||file.size>maxBytes)throw new TypeError("Assembled production exceeds the configured export size limit.");
   const key="cinema-assets/"+ownerId+"/"+projectId+"/final/"+assemblyId+".mp4",metadata={"barkalmo-media-policy":"cinema-final-private-v1"};
   if(file.size<8*1024*1024){await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:createReadStream(filePath),ContentType:"video/mp4",ContentLength:file.size,Metadata:metadata}));return{storageKey:key,sizeBytes:file.size};}
   const created=await client.send(new CreateMultipartUploadCommand({Bucket:bucket,Key:key,ContentType:"video/mp4",Metadata:metadata}));
   const uploadId=created.UploadId;if(!uploadId)throw new Error("Private storage did not create a multipart upload.");
   const parts=[];let buffer=Buffer.alloc(0),partNumber=1;
   try{
    for await(const chunk of createReadStream(filePath)){
     buffer=buffer.length?Buffer.concat([buffer,chunk]):Buffer.from(chunk);
     while(buffer.length>=8*1024*1024){const body=buffer.subarray(0,8*1024*1024),uploaded=await client.send(new UploadPartCommand({Bucket:bucket,Key:key,UploadId:uploadId,PartNumber:partNumber,Body:body,ContentLength:body.length}));parts.push({ETag:uploaded.ETag,PartNumber:partNumber});partNumber++;buffer=buffer.subarray(8*1024*1024);}
    }
    if(buffer.length){const uploaded=await client.send(new UploadPartCommand({Bucket:bucket,Key:key,UploadId:uploadId,PartNumber:partNumber,Body:buffer,ContentLength:buffer.length}));parts.push({ETag:uploaded.ETag,PartNumber:partNumber});}
    await client.send(new CompleteMultipartUploadCommand({Bucket:bucket,Key:key,UploadId:uploadId,MultipartUpload:{Parts:parts}}));
    return{storageKey:key,sizeBytes:file.size};
   }catch(error){await client.send(new AbortMultipartUploadCommand({Bucket:bucket,Key:key,UploadId:uploadId})).catch(()=>{});throw error;}
  },
  async putUpload({ownerId,projectId,fileId,bytes,contentType,extension}) {
   if(!/^[0-9a-f-]{36}$/i.test(ownerId)||!/^[0-9a-f-]{36}$/i.test(projectId)||!/^[0-9a-f-]{36}$/i.test(fileId)||!(bytes instanceof Uint8Array)||!bytes.byteLength||bytes.byteLength>8*1024*1024)throw new TypeError("Uploaded file metadata or size is invalid.");
   if(!["application/pdf","text/plain","text/markdown","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/png","image/jpeg","image/webp"].includes(contentType))throw new TypeError("Uploaded file content type is not allowed.");
   const ext=/^(pdf|txt|md|docx|png|jpg|webp)$/.test(extension)?extension:"bin";
   const key="cinema-uploads/"+ownerId+"/"+projectId+"/"+fileId+"."+ext;
   await client.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes,ContentType:contentType,ContentLength:bytes.byteLength,Metadata:{"barkalmo-media-policy":"cinema-upload-private-v1"}}));
   return {storageKey:key,sizeBytes:bytes.byteLength};
  },
  async deleteObject({storageKey}) {
   if(typeof storageKey!=="string"||!(storageKey.startsWith("cinema-assets/")||storageKey.startsWith("cinema-uploads/"))||storageKey.includes(".."))throw new TypeError("Cinema object key is invalid.");
   await client.send(new DeleteObjectCommand({Bucket:bucket,Key:storageKey}));
   return true;
  },
  async createReadUrl({storageKey,contentType,fileName="cinema-production",expiresInSeconds=120}) {
   if(typeof storageKey!=="string"||!(storageKey.startsWith("cinema-assets/")||storageKey.startsWith("cinema-uploads/"))||storageKey.includes(".."))throw new TypeError("Cinema asset key is invalid.");
   if(!Number.isInteger(expiresInSeconds)||expiresInSeconds<60||expiresInSeconds>86400)throw new TypeError("Signed URL expiry must be between 60 and 86,400 seconds.");
   const command=new GetObjectCommand({Bucket:bucket,Key:storageKey,ResponseContentType:contentType,ResponseContentDisposition:'attachment; filename="'+fileName.replace(/[^a-z0-9._-]/gi,"_").slice(0,100)+'"',ResponseCacheControl:"private, no-store"});
   const url=await getSignedUrl(client,command,{expiresIn:expiresInSeconds});
   if(new URL(url).protocol!=="https:")throw new Error("Storage signer must return HTTPS URLs.");
   return {url,expiresInSeconds};
  },
  close(){client.destroy();}
 });
}
