import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityFileService } from "../src/community/community-file-service.js";

function setup({scanResult={clean:true},scanError=null,groupAccess=true,deleteError=null}={}) {
  const calls=[];
  const client={async query(sql,params=[]){
    calls.push({sql,params});
    if(sql==="BEGIN"||sql==="COMMIT"||sql==="ROLLBACK")return {rows:[]};
    if(sql.includes("SELECT u.id,u.username FROM community.users"))return {rows:groupAccess?[{id:7,username:"member"}]:[]};
    if(sql.includes("INSERT INTO community.messages"))return {rows:[{id:42}]};
    return {rows:[]};
  },release(){calls.push({sql:"RELEASE",params:[]});}};
  const pool={async query(sql,params=[]){calls.push({sql,params});if(sql.includes("FROM community.files f"))return {rows:[{fid:"file-1",group_id:9,name:"photo.png",size:12,uploaded_by:7,ts:"1700000000000",username:"member"}]};if(sql.includes("FROM community.files WHERE id"))return {rows:[{id:"file-1",group_id:9,name:"photo.png",uploaded_by:7}]};return {rows:[]};},connect:async()=>client};
  const storage={
    async putPrivateObject(input){calls.push({storage:"put",...input});},
    async createDownloadUrl(input){calls.push({storage:"download",...input});return {url:"https://private.example/file?sig=x",expiresAt:1700000120};},
    async deletePrivateObject(input){calls.push({storage:"delete",...input});if(deleteError)throw deleteError;}
  };
  const scanner={async scan(input){calls.push({scan:input});if(scanError)throw scanError;return scanResult;}};
  const authorization={async requireGroupAccess(principal,groupId){calls.push({access:groupId});if(!groupAccess)throw Object.assign(new Error("denied"),{status:403,code:"COMMUNITY_ACCESS_DENIED"});},can:()=>false};
  const service=createCommunityFileService({pool,authorization,storage,scanner,idFactory:()=>"file-1"});
  return {service,calls};
}
const member={communityUserId:"7",username:"member"};

test("upload scans bytes before storing and commits file metadata, message and audit atomically",async()=>{
 const {service,calls}=setup();
 const bytes=new Uint8Array([1,2,3,4]);
 const result=await service.upload(member,{groupId:"9",name:"report.pdf",bytes});
 assert.equal(result.message.id,42);
 assert.equal(result.message.kind,"file");
 assert.equal(calls.find(x=>x.scan).scan.sizeBytes,4);
 assert.ok(calls.findIndex(x=>x.scan)>=0);
 assert.ok(calls.findIndex(x=>x.storage==="put")>calls.findIndex(x=>x.scan));
 assert.ok(calls.some(x=>x.sql?.includes("INSERT INTO community.files")));
 assert.ok(calls.some(x=>x.sql?.includes("'file.upload'")));
 assert.equal(calls.filter(x=>x.sql==="COMMIT").length,1);
 assert.equal(calls.filter(x=>x.sql==="ROLLBACK").length,0);
});

test("upload fails closed for non-clean scans and does not store the object",async()=>{
 const {service,calls}=setup({scanResult:{clean:false}});
 await assert.rejects(service.upload(member,{groupId:"9",name:"report.pdf",bytes:new Uint8Array([1])}),e=>e.status===422&&e.code==="COMMUNITY_FILE_SCAN_NOT_CLEAN");
 assert.equal(calls.some(x=>x.storage==="put"),false);
});

test("upload refuses missing group access and unsupported or oversized files",async()=>{
 const denied=setup({groupAccess:false});
 await assert.rejects(denied.service.upload(member,{groupId:"9",name:"report.pdf",bytes:new Uint8Array([1])}),e=>e.status===403);
 assert.equal(denied.calls.some(x=>x.scan),false);
 const unsupported=setup();
 await assert.rejects(unsupported.service.upload(member,{groupId:"9",name:"payload.exe",bytes:new Uint8Array([1])}),e=>e.status===400);
 await assert.rejects(unsupported.service.upload(member,{groupId:"9",name:"large.pdf",bytes:new Uint8Array(8*1024*1024+1)}),e=>e.status===413);
});

test("group file listing and protected download require group membership",async()=>{
 const {service,calls}=setup();
 const rows=await service.list(member,"9");
 assert.equal(rows[0].fid,"file-1");
 const link=await service.download(member,"file-1",{inline:true});
 assert.match(link.url,/^https:/);
 assert.ok(calls.some(x=>x.storage==="download"&&x.inline===true));
 assert.ok(calls.some(x=>x.sql?.includes("'file.download'")));
});

test("deletion requires ownership or moderator rights, records audit and cleans private storage",async()=>{
 const {service,calls}=setup();
 const result=await service.remove(member,"file-1");
 assert.deepEqual(result,{ok:true,id:"file-1",storageCleanupPending:false});
 assert.ok(calls.some(x=>x.sql?.includes("'file.delete'")));
 assert.ok(calls.some(x=>x.storage==="delete"));
});

test("storage cleanup failures are surfaced for later reconciliation",async()=>{
 const {service,calls}=setup({deleteError:new Error("storage unavailable")});
 const result=await service.remove(member,"file-1");
 assert.equal(result.storageCleanupPending,true);
 assert.ok(calls.some(x=>x.sql?.includes("'file.storage_cleanup_pending'")));
});

test("upload removes the stored object when the database connection cannot be acquired",async()=>{
 const base=setup();
 const pool={query:async(...args)=>base.calls.push({sql:args[0],params:args[1]}),connect:async()=>{throw new Error("database unavailable");}};
 const service=createCommunityFileService({
  pool,authorization:{requireGroupAccess:async()=>true,can:()=>false},
  storage:{putPrivateObject:async input=>base.calls.push({storage:"put",...input}),createDownloadUrl:async()=>({url:"https://x"}),deletePrivateObject:async input=>base.calls.push({storage:"delete",...input})},
  scanner:{scan:async()=>({clean:true})},idFactory:()=>"file-2"
 });
 await assert.rejects(service.upload(member,{groupId:"9",name:"report.pdf",bytes:new Uint8Array([1])}),/database unavailable/);
 assert.ok(base.calls.some(x=>x.storage==="put"));
 assert.ok(base.calls.some(x=>x.storage==="delete"));
});
