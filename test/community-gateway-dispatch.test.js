import test from "node:test";
import assert from "node:assert/strict";
import {createCommunityCentralDispatcher} from "../src/community/community-central-dispatch.js";

const identity={subject:"123e4567-e89b-42d3-a456-426614174000"};
const jsonBody=value=>new TextEncoder().encode(JSON.stringify(value));

test("returns the existing linked Community profile without issuing a local token",async()=>{
 let received;
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(value){received=value;return {communityUserId:"12",username:"member12",role:"member",permissions:["groups:read"]};},async linkProfile(){throw new Error("unused");}}});
 const response=await dispatch({id:"community-central-session"},{method:"GET",pathname:"/api/community/me",identity});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{data:{communityUserId:"12",id:"12",username:"member12",displayName:null,bio:null,email:null,phone:null,aiAutoReply:false,role:"member",permissions:["groups:read"],perms:["groups:read"]}});
 assert.equal(received,identity);
});

test("returns an explicit link-required response for legacy profiles without a mapping",async()=>{
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(){const e=new Error("link required");e.status=409;e.code="COMMUNITY_PROFILE_LINK_REQUIRED";throw e;},async linkProfile(){throw new Error("unused");}}});
 const response=await dispatch({id:"community-central-session"},{method:"GET",pathname:"/api/community/me",identity});
 assert.equal(response.status,409);
 assert.equal((await response.json()).error.code,"COMMUNITY_PROFILE_LINK_REQUIRED");
});

test("links an existing profile only through the server-side verified credential workflow",async()=>{
 let received;
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(){throw new Error("unused");},async linkProfile(value){received=value;return {linked:true,communityUserId:"12",username:"member12"};}}});
 const response=await dispatch({id:"community-central-link"},{method:"POST",pathname:"/api/community/link",identity,body:jsonBody({identifier:"member12",password:"secret"})});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{data:{linked:true,communityUserId:"12",username:"member12"}});
 assert.equal(received.identity,identity);
 assert.equal(received.identifier,"member12");
 assert.equal(received.password,"secret");
});

test("rejects malformed link requests and unrelated paths",async()=>{
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(){throw new Error("unused");},async linkProfile(){throw new Error("unused");}}});
 assert.equal((await dispatch({id:"community-central-link"},{method:"POST",pathname:"/api/community/link",body:new TextEncoder().encode("{")})).status,400);
 assert.equal((await dispatch({id:"community-central-session"},{method:"POST",pathname:"/api/community/me"})).status,404);
});
