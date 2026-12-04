import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityCentralSessionResolver } from '../src/community/central-session-resolver.js';

const subject='123e4567-e89b-42d3-a456-426614174000';
const sessionId='123e4567-e89b-42d3-a456-426614174001';
const identity={subject,sessionId,verifiedIdentity:{provider:'supabase-auth',emailVerified:true}};

test('accepts only a gateway-verified identity object and still checks the central account mapping',async()=>{
 let authCalls=0;const calls=[];
 const resolver=createCommunityCentralSessionResolver({
  authenticate:async()=>{authCalls++;return null;},
  pool:{async query(sql,params){calls.push({sql,params});return {rows:[{id:'account-1',email:'member@example.test',display_name:'Member'}]};}}
 });
 const result=await resolver(identity);
 assert.equal(authCalls,0);
 assert.equal(result.authenticated,true);
 assert.equal(result.subject,subject);
 assert.equal(result.email,'member@example.test');
 assert.deepEqual(calls[0].params,[subject]);
 assert.match(calls[0].sql,/identity_private\.external_identities/);
});

test('rejects a caller-supplied identity object without trusted Supabase verification metadata',async()=>{
 let queries=0;
 const resolver=createCommunityCentralSessionResolver({authenticate:async()=>null,pool:{async query(){queries++;return {rows:[]};}}});
 assert.equal(await resolver({subject,sessionId}),null);
 assert.equal(queries,0);
});
