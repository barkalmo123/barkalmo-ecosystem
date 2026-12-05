import { randomUUID } from "node:crypto";

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED = Object.freeze({
  pdf:"application/pdf",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt:"application/vnd.ms-powerpoint",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt:"text/plain",csv:"text/csv",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",gif:"image/gif",
  webp:"image/webp",avif:"image/avif",zip:"application/zip",mp3:"audio/mpeg",m4a:"audio/mp4",
  mp4:"video/mp4",webm:"video/webm",ogg:"audio/ogg",wav:"audio/wav",mov:"video/quicktime",m4v:"video/x-m4v",ogv:"video/ogg"
});
const idOf = value => {
  const id=String(value??"").trim();
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw Object.assign(new Error("A valid Community file ID is required."),{status:400,code:"COMMUNITY_FILE_ID_INVALID"});
  return id;
};
const groupOf = value => {
  const id=String(value??"").trim();
  if(!/^[1-9][0-9]*$/.test(id)) throw Object.assign(new Error("A valid Community group ID is required."),{status:400,code:"COMMUNITY_GROUP_ID_INVALID"});
  return id;
};
const failure = (status,code,message) => Object.assign(new Error(message),{status,code});
const safeName = value => {
  const name=String(value??"").normalize("NFKC").trim().replace(/[^A-Za-z0-9._ -]/g,"_").replace(/\s+/g," ").slice(0,120);
  const ext=name.split(".").pop().toLowerCase();
  if(!name||name==="."||name===".."||!Object.hasOwn(ALLOWED,ext)) throw failure(400,"COMMUNITY_FILE_TYPE_NOT_ALLOWED","This file type is not supported.");
  return {name,contentType:ALLOWED[ext]};
};
export function createCommunityFileService({pool,authorization,storage,scanner,idFactory=randomUUID}={}) {
  if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function") throw new TypeError("The shared Ecosystem PostgreSQL pool is required.");
  if(!authorization||typeof authorization.requireGroupAccess!=="function"||typeof authorization.can!=="function") throw new TypeError("Community authorization is required.");
  if(!storage||typeof storage.putPrivateObject!=="function"||typeof storage.createDownloadUrl!=="function"||typeof storage.deletePrivateObject!=="function") throw new TypeError("Private Community file storage is required.");
  if(!scanner||typeof scanner.scan!=="function") throw new TypeError("The shared Bouncer malware scanner is required.");
  const keyFor=(groupId,fileId)=>"community-files/groups/"+groupOf(groupId)+"/"+idOf(fileId);

  async function list(principal,groupId) {
    const group=groupOf(groupId);
    await authorization.requireGroupAccess(principal,group);
    const result=await pool.query(`SELECT f.id AS fid,f.group_id,f.name,f.size,f.uploaded_by,f.ts,u.username
      FROM community.files f LEFT JOIN community.users u ON u.id=f.uploaded_by
      WHERE f.group_id=$1 ORDER BY f.ts DESC NULLS LAST,f.id DESC LIMIT 200`,[group]);
    return (result.rows||[]).map(row=>({...row,size:Number(row.size),ts:row.ts==null?null:Number(row.ts)}));
  }

  async function upload(principal,{groupId,name,bytes}={}) {
    const group=groupOf(groupId);
    await authorization.requireGroupAccess(principal,group);
    if(!(bytes instanceof Uint8Array)||bytes.byteLength<1) throw failure(400,"COMMUNITY_FILE_EMPTY","Choose a non-empty file.");
    if(bytes.byteLength>MAX_FILE_BYTES) throw failure(413,"COMMUNITY_FILE_TOO_LARGE","Community files are limited to 8 MiB.");
    const file=safeName(name),fileId=String(idFactory()),objectKey=keyFor(group,fileId),ts=Date.now();
    const scan=await scanner.scan({bytes,contentType:file.contentType,sizeBytes:bytes.byteLength});
    if(scan?.clean!==true) throw failure(422,"COMMUNITY_FILE_SCAN_NOT_CLEAN","The file did not pass malware scanning and was not saved.");
    try { await storage.putPrivateObject({objectKey,bytes,contentType:file.contentType}); }
    catch(error) { await storage.deletePrivateObject({objectKey}).catch(()=>{}); throw error; }
    let client=null,inTransaction=false;
    try {
      client=await pool.connect();
      await client.query("BEGIN");inTransaction=true;
      const access=await client.query(`SELECT u.id,u.username FROM community.users u JOIN community.chat_groups g ON g.id=$2
        WHERE u.id=$1 AND u.verified=true AND (g.is_public=true OR u.role='superadmin'
          OR EXISTS(SELECT 1 FROM community.members m WHERE m.group_id=g.id AND m.user_id=u.id)
          OR (u.role='admin' AND EXISTS(SELECT 1 FROM community.group_grants gg WHERE gg.group_id=g.id AND gg.user_id=u.id)))
        LIMIT 1 FOR SHARE OF g`,[String(principal.communityUserId),group]);
      const actor=access.rows?.[0];
      if(!actor) throw failure(403,"COMMUNITY_ACCESS_DENIED","You no longer have access to this Community group.");
      await client.query("INSERT INTO community.files(id,group_id,name,size,uploaded_by,ts,data) VALUES($1,$2,$3,$4,$5,$6,NULL)",
        [fileId,group,file.name,bytes.byteLength,String(actor.id),ts]);
      const body=JSON.stringify({fid:fileId,name:file.name,size:bytes.byteLength});
      const inserted=await client.query("INSERT INTO community.messages(group_id,user_id,kind,body,ts) VALUES($1,$2,'file',$3,$4) RETURNING id",
        [group,String(actor.id),body,ts]);
      const messageId=inserted.rows?.[0]?.id;
      await client.query(`INSERT INTO community.audit_logs(actor_id,actor_username,action,target_type,target_id,details,ts)
        VALUES($1,$2,'file.upload','community_file',$3,$4::jsonb,$5)`,
        [actor.id,actor.username,fileId,JSON.stringify({groupId:group,size:bytes.byteLength,contentType:file.contentType}),ts]);
      await client.query("COMMIT");inTransaction=false;
      return {message:{id:messageId,group_id:Number(group),groupId:Number(group),user_id:actor.id,kind:"file",body,ts,username:actor.username}};
    } catch(error) {
      if(inTransaction) await client.query("ROLLBACK").catch(()=>{});
      await storage.deletePrivateObject({objectKey}).catch(()=>{});
      throw error;
    } finally {client?.release();}
  }

  async function download(principal,fileId,{inline=false}={}) {
    const id=idOf(fileId);
    const result=await pool.query(`SELECT f.id AS fid,f.group_id,f.name,f.size,f.uploaded_by
      FROM community.files f WHERE f.id=$1 LIMIT 1`,[id]);
    const file=result.rows?.[0];
    if(!file) throw failure(404,"COMMUNITY_FILE_NOT_FOUND","The shared file was not found.");
    await authorization.requireGroupAccess(principal,file.group_id);
    const ext=String(file.name||"").split(".").pop().toLowerCase();
    const previewable=/^(png|jpg|jpeg|gif|webp|avif|mp3|m4a|mp4|webm|ogg|wav|mov|m4v|ogv)$/.test(ext);
    const signed=await storage.createDownloadUrl({objectKey:keyFor(file.group_id,id),fileName:file.name,contentType:ALLOWED[ext]||"application/octet-stream",inline:inline&&previewable});
    await pool.query(`INSERT INTO community.audit_logs(actor_id,actor_username,action,target_type,target_id,details,ts)
      VALUES($1,$2,'file.download','community_file',$3,$4::jsonb,$5)`,
      [String(principal.communityUserId),principal.username,id,JSON.stringify({groupId:String(file.group_id),inline:Boolean(inline)}),Date.now()]);
    return {url:signed.url,expiresAt:signed.expiresAt};
  }

  async function remove(principal,fileId) {
    const id=idOf(fileId);
    const result=await pool.query("SELECT id,group_id,name,uploaded_by FROM community.files WHERE id=$1 LIMIT 1",[id]);
    const file=result.rows?.[0];
    if(!file) throw failure(404,"COMMUNITY_FILE_NOT_FOUND","The shared file was not found.");
    await authorization.requireGroupAccess(principal,file.group_id);
    if(String(file.uploaded_by)!==String(principal.communityUserId)&&!authorization.can(principal,"delete")) {
      throw failure(403,"COMMUNITY_PERMISSION_REQUIRED","Only the uploader or an authorized Community moderator can delete this file.");
    }
    const client=await pool.connect();let inTransaction=false;
    try {
      await client.query("BEGIN");inTransaction=true;
      await client.query("DELETE FROM community.messages WHERE kind='file' AND body LIKE $1",[ '%"fid":"'+id+'"%']);
      await client.query("DELETE FROM community.files WHERE id=$1",[id]);
      await client.query(`INSERT INTO community.audit_logs(actor_id,actor_username,action,target_type,target_id,details,ts)
        VALUES($1,$2,'file.delete','community_file',$3,$4::jsonb,$5)`,
        [String(principal.communityUserId),principal.username,id,JSON.stringify({groupId:String(file.group_id),name:file.name}),Date.now()]);
      await client.query("COMMIT");inTransaction=false;
    } catch(error) {
      if(inTransaction) await client.query("ROLLBACK").catch(()=>{});
      throw error;
    } finally {client.release();}
    let storageCleanupPending=false;
    const objectKey=keyFor(file.group_id,id);
    try {await storage.deletePrivateObject({objectKey});}
    catch {
      storageCleanupPending=true;
      await pool.query(`INSERT INTO community.audit_logs(actor_id,actor_username,action,target_type,target_id,details,ts)
        VALUES($1,$2,'file.storage_cleanup_pending','community_file',$3,$4::jsonb,$5)`,
        [String(principal.communityUserId),principal.username,id,JSON.stringify({groupId:String(file.group_id),objectKey}),Date.now()]).catch(()=>{});
    }
    return {ok:true,id,storageCleanupPending};
  }
  return Object.freeze({list,upload,download,remove});
}
