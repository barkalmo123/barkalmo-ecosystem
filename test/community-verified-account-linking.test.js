import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import {createCommunityRuntimeServices} from "../src/community/community-runtime-services.js";

const subject="123e4567-e89b-42d3-a456-426614174000";
const identity={subject,sessionId:"123e4567-e89b-42d3-a456-426614174001",verifiedIdentity:{provider:"supabase-auth",emailVerified:true}};
function fakePool(user){
 const calls=[];
 const client={
  async query(sql,params=[]){
   calls.push({sql,params});
   if(sql==="BEGIN"||sql==="COMMIT"||sql==="ROLLBACK")return {rowCount:0,rows:[]};
   if(sql.includes("FROM community.users")&&sql.includes("FOR UPDATE"))return {rowCount:user?1:0,rows:user?[{...user}]:[]};
   if(sql.includes("UPDATE community.users SET supabase_user_id")){user.supabase_user_id=params[0];return {rowCount:1,rows:[{id:user.id}]};}
   if(sql.includes("INSERT INTO community.audit_logs"))return {rowCount:1,rows:[]};
   throw new Error("Unexpected SQL: "+sql);
  },
  release(){calls.push({sql:"RELEASE"});}
 };
 return {calls,pool:{async query(sql,params){if(sql.includes("identity_private.accounts"))return {rows:[{id:"central-1",email:"central@example.test",display_name:"Central User"}]};throw new Error("Unexpected pool SQL");},async connect(){return client;}}};
}

test("links an existing verified Community account after bcrypt proof and records the audit in one transaction",async()=>{
 const hash=await bcrypt.hash("community-secret",4);
 const user={id:12,username:"oldmember",pass:hash,verified:true,supabase_user_id:null};
 const {pool,calls}=fakePool(user);
 const services=createCommunityRuntimeServices({pool,authenticate:async()=>identity});
 const result=await services.linkProfile({identity,identifier:"oldmember",password:"community-secret"});
 assert.deepEqual(result,{linked:true,communityUserId:"12",username:"oldmember"});
 assert.equal(user.supabase_user_id,subject);
 assert.ok(calls.some(x=>x.sql==="BEGIN"));
 assert.ok(calls.some(x=>x.sql.includes("UPDATE community.users SET supabase_user_id")));
 assert.ok(calls.some(x=>x.sql.includes("INSERT INTO community.audit_logs")));
 assert.ok(calls.some(x=>x.sql==="COMMIT"));
 assert.ok(!calls.some(x=>JSON.stringify(x).includes("community-secret")));
});

test("rejects wrong credentials without writing a mapping",async()=>{
 const hash=await bcrypt.hash("correct",4);
 const user={id:12,username:"oldmember",pass:hash,verified:true,supabase_user_id:null};
 const {pool,calls}=fakePool(user);
 const services=createCommunityRuntimeServices({pool,authenticate:async()=>identity});
 await assert.rejects(()=>services.linkProfile({identity,identifier:"oldmember",password:"wrong"}),e=>e.status===401&&e.code==="COMMUNITY_CREDENTIALS_INVALID");
 assert.equal(user.supabase_user_id,null);
 assert.ok(calls.some(x=>x.sql==="ROLLBACK"));
 assert.ok(!calls.some(x=>x.sql.includes("INSERT INTO community.audit_logs")));
});

test("rejects an unverified Community profile",async()=>{
 const hash=await bcrypt.hash("community-secret",4);
 const user={id:12,username:"oldmember",pass:hash,verified:false,supabase_user_id:null};
 const {pool}=fakePool(user);
 const services=createCommunityRuntimeServices({pool,authenticate:async()=>identity});
 await assert.rejects(()=>services.linkProfile({identity,identifier:"oldmember",password:"community-secret"}),e=>e.status===401);
});
