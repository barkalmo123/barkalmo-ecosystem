import {randomUUID,sign as cryptoSign} from "node:crypto";
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const platforms=new Set(["windows","macos","linux","android"]);
const architectures=new Set(["x64","arm64","armv7"]);
export function createOfflineCompanyReleaseService({repository,storage,authorize,signingKey,keyId,clock=()=>new Date(),idFactory=randomUUID}={}){
 if(!repository||!storage||typeof authorize!=="function"||!signingKey||!keyId)throw new TypeError("Release repository, private storage, authorization and signing key are required.");
 async function requireManager(actor){if(!actor?.accountId||await authorize({actor,permission:"offline-company:devices:manage"})!==true)fail("FORBIDDEN","Only an authorized Superadmin can manage Offline Company releases.",403);}
 return Object.freeze({
  async createUpload({actor,version,platform,architecture,fileName,sizeBytes,sha256}={}){
   await requireManager(actor);
   if(typeof version!=="string"||!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-z0-9.-]+)?$/i.test(version))fail("INVALID_RELEASE_VERSION","Use semantic versioning for the installer release.");
   if(!platforms.has(platform)||!architectures.has(architecture))fail("INVALID_TARGET","The installer platform or architecture is not supported.");
   if(typeof fileName!=="string"||!/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(fileName))fail("INVALID_FILENAME","Installer filename is invalid.");
   if(!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>1024*1024*1024)fail("INVALID_SIZE","Installer size must be between 1 byte and 1 GiB.");
   if(typeof sha256!=="string"||!/^[a-f0-9]{64}$/i.test(sha256))fail("INVALID_CHECKSUM","A SHA-256 checksum is required.");
   const id=idFactory(),storageKey="offline-company-installers/"+platform+"/"+architecture+"/"+id+"/"+fileName;
   const upload=await storage.createUpload({storageKey,sizeBytes,sha256:sha256.toLowerCase()});
   await repository.createDraft({releaseId:id,version,platform,architecture,fileName,sizeBytes,sha256:sha256.toLowerCase(),storageKey,createdBy:actor.accountId,createdAt:clock().toISOString()});
   return {releaseId:id,uploadUrl:upload.url,uploadHeaders:upload.headers,expiresAt:upload.expiresAt,state:"draft"};
  },
  async finalize({actor,releaseId}={}){
   await requireManager(actor);
   const release=await repository.getById(releaseId);if(!release||release.state!=="draft")fail("RELEASE_NOT_DRAFT","Only a draft installer can be finalized.",409);
   const object=await storage.inspect({storageKey:release.storageKey});
   if(object.sizeBytes!==release.sizeBytes||object.sha256!==release.sha256)fail("ARTIFACT_VERIFICATION_FAILED","Uploaded installer size or SHA-256 checksum does not match the release record.",422);
   const manifest={schema:"barkalmo.offline-company.release.v1",releaseId:release.releaseId,version:release.version,platform:release.platform,architecture:release.architecture,fileName:release.fileName,sizeBytes:release.sizeBytes,sha256:release.sha256,createdAt:release.createdAt};
   const payload=Buffer.from(JSON.stringify(manifest));
   const signature=cryptoSign(null,payload,signingKey).toString("base64url");
   return repository.finalize({releaseId,manifest,signature,keyId,finalizedBy:actor.accountId,finalizedAt:clock().toISOString()});
  },
  async publish({actor,releaseId}={}){await requireManager(actor);const release=await repository.getById(releaseId);if(!release||release.state!=="verified")fail("RELEASE_NOT_VERIFIED","Only a checksum-verified, signed release can be published.",409);return repository.publish({releaseId,publishedBy:actor.accountId,publishedAt:clock().toISOString()});},
  async withdraw({actor,releaseId}={}){await requireManager(actor);const release=await repository.getById(releaseId);if(!release||release.state!=="published")fail("RELEASE_NOT_PUBLISHED","Only a published installer can be withdrawn.",409);return repository.withdraw({releaseId,withdrawnBy:actor.accountId,withdrawnAt:clock().toISOString()});},
  async list({actor}={}){await requireManager(actor);return repository.listAll();},
  async getDownload({actor,releaseId}={}){await requireManager(actor);const release=await repository.getById(releaseId);if(!release||release.state!=="published")fail("RELEASE_NOT_AVAILABLE","Only published installers can be downloaded.",404);const download=await storage.createDownload({storageKey:release.storageKey,fileName:release.fileName});return {release,downloadUrl:download.url,expiresAt:download.expiresAt};}
 });
}
