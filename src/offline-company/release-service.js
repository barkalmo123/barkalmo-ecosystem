import {randomUUID,sign as cryptoSign} from "node:crypto";
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const platforms=new Set(["windows","macos","linux","android"]);
const canonicalJson=value=>Array.isArray(value)?"["+value.map(canonicalJson).join(",")+"]":value&&typeof value==="object"?"{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonicalJson(value[key])).join(",")+"}":JSON.stringify(value);
const architectures=new Set(["x64","arm64","armv7"]);
const targetArchitectures={windows:new Set(["x64","arm64"]),macos:new Set(["x64","arm64"]),linux:new Set(["x64","arm64","armv7"]),android:new Set(["x64","arm64","armv7"])};
const extensions={windows:new Set([".exe",".msi",".msix"]),macos:new Set([".dmg",".pkg",".zip"]),linux:new Set([".appimage",".deb",".rpm",".tar.gz"]),android:new Set([".apk",".aab"])};
function validateArtifact(release,object){const name=release.fileName.toLowerCase();const ext=[...extensions[release.platform]].find(value=>name.endsWith(value));if(!ext)fail("ARTIFACT_FORMAT_INVALID","Installer filename extension does not match the selected platform.");const first=Buffer.from(object.firstBytes||"","base64");const last=Buffer.from(object.lastBytes||"","base64");const zip=first.subarray(0,4).equals(Buffer.from([0x50,0x4b,0x03,0x04]));const valid=release.platform==="windows"?(ext===".exe"?first.subarray(0,2).toString()==="MZ":ext===".msi"?first.subarray(0,8).equals(Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1])):zip):release.platform==="macos"?(ext===".dmg"?last.includes(Buffer.from("koly")):ext===".pkg"?first.subarray(0,4).toString()==="xar!":zip):release.platform==="linux"?(ext===".appimage"?first.subarray(0,4).equals(Buffer.from([0x7f,0x45,0x4c,0x46])):ext===".deb"?first.subarray(0,8).toString()==="!<arch>\n":ext===".rpm"?first.subarray(0,4).equals(Buffer.from([0xed,0xab,0xee,0xdb])):first.subarray(0,2).equals(Buffer.from([0x1f,0x8b]))):zip;if(!valid)fail("ARTIFACT_FORMAT_INVALID","Installer file signature does not match its selected platform and file type.",422);}

export function createOfflineCompanyReleaseService({repository,storage,authorize,signingKey,keyId,clock=()=>new Date(),idFactory=randomUUID}={}){
 if(!repository||!storage||typeof authorize!=="function"||!signingKey||!keyId)throw new TypeError("Release repository, private storage, authorization and signing key are required.");
 async function requireManager(actor){if(!actor?.accountId||await authorize({actor,permission:"offline-company:devices:manage"})!==true)fail("FORBIDDEN","Only an authorized Superadmin can manage Offline Company releases.",403);}
 return Object.freeze({
  async createUpload({actor,version,platform,architecture,fileName,sizeBytes,sha256}={}){
   await requireManager(actor);
   if(typeof version!=="string"||!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-z0-9.-]+)?$/i.test(version))fail("INVALID_RELEASE_VERSION","Use semantic versioning for the installer release.");
   if(!platforms.has(platform)||!architectures.has(architecture)||!targetArchitectures[platform]?.has(architecture))fail("INVALID_TARGET","The installer platform or architecture combination is not supported.");
   if(typeof fileName!=="string"||!/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(fileName))fail("INVALID_FILENAME","Installer filename is invalid.");
   if(!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>1024*1024*1024)fail("INVALID_SIZE","Installer size must be between 1 byte and 1 GiB.");
   if(typeof sha256!=="string"||!/^[a-f0-9]{64}$/i.test(sha256))fail("INVALID_CHECKSUM","A SHA-256 checksum is required.");
   if(![...extensions[platform]].some(extension=>fileName.toLowerCase().endsWith(extension)))fail("INVALID_FILENAME","Installer file extension does not match the selected platform.");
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
   validateArtifact(release,object);
   const manifest={schema:"barkalmo.offline-company.release.v1",releaseId:release.releaseId,version:release.version,platform:release.platform,architecture:release.architecture,fileName:release.fileName,sizeBytes:release.sizeBytes,sha256:release.sha256,createdAt:release.createdAt};
   const payload=Buffer.from(canonicalJson(manifest));
   const signature=cryptoSign(null,payload,signingKey).toString("base64url");
   return repository.finalize({releaseId,manifest,signature,keyId,finalizedBy:actor.accountId,finalizedAt:clock().toISOString()});
  },
  async publish({actor,releaseId}={}){await requireManager(actor);const release=await repository.getById(releaseId);if(!release||release.state!=="verified")fail("RELEASE_NOT_VERIFIED","Only a checksum-verified, signed release can be published.",409);return repository.publish({releaseId,publishedBy:actor.accountId,publishedAt:clock().toISOString()});},
  async withdraw({actor,releaseId}={}){await requireManager(actor);const release=await repository.getById(releaseId);if(!release||release.state!=="published")fail("RELEASE_NOT_PUBLISHED","Only a published installer can be withdrawn.",409);return repository.withdraw({releaseId,withdrawnBy:actor.accountId,withdrawnAt:clock().toISOString()});},
  async list({actor}={}){await requireManager(actor);return repository.listAll();},
  async getDownload({actor,releaseId}={}){await requireManager(actor);const release=await repository.getById(releaseId);if(!release||release.state!=="published")fail("RELEASE_NOT_AVAILABLE","Only published installers can be downloaded.",404);const download=await storage.createDownload({storageKey:release.storageKey,fileName:release.fileName});return {release,downloadUrl:download.url,expiresAt:download.expiresAt};}
 });
}
