import test from "node:test";
import assert from "node:assert/strict";
import {createCommunityCentralDispatcher} from "../src/community/community-central-dispatch.js";

const identity={subject:"123e4567-e89b-42d3-a456-426614174000"};
test("returns the existing linked Community profile without issuing a local token",async()=>{
 let received;
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(value){received=value;return {communityUserId:"12",username:"member12",role:"member",permissions:["groups:read"]};}}});
 const response=await dispatch({id:"community-central-session"},{method:"GET",pathname:"/api/community/me",identity});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{data:{communityUserId:"12",username:"member12",role:"member",permissions:["groups:read"]}});
 assert.equal(received,identity);
});
test("returns an explicit link-required response for legacy profiles without a mapping",async()=>{
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(){const e=new Error("link required");e.status=409;e.code="COMMUNITY_PROFILE_LINK_REQUIRED";throw e;}}});
 const response=await dispatch({id:"community-central-session"},{method:"GET",pathname:"/api/community/me",identity});
 assert.equal(response.status,409);
 assert.equal((await response.json()).error.code,"COMMUNITY_PROFILE_LINK_REQUIRED");
});
test("does not dispatch unrelated paths or methods",async()=>{
 const dispatch=createCommunityCentralDispatcher({authorization:{async resolvePrincipal(){throw new Error("must not run");}}});
 assert.equal((await dispatch({id:"community-central-session"},{method:"POST",pathname:"/api/community/me"})).status,404);
});
