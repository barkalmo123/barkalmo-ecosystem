import test from "node:test";
import assert from "node:assert/strict";
import {createAccountAdministrationDispatch} from "../src/identity/account-administration-http.js";
test("authenticated invitation endpoint forwards trusted verified identity",async()=>{let received;const dispatch=createAccountAdministrationDispatch({service:{acceptInvitation:async x=>(received=x,{accepted:true})}});const response=await dispatch({id:"identity-invitation-accept",productId:"identity"},{identity:{subject:"auth-user-001"},verifiedIdentity:{provider:"supabase-auth",email:"verified@example.com",emailVerified:true},method:"POST",pathname:"/v1/identity/invitations/accept",body:new TextEncoder().encode(JSON.stringify({token:"a".repeat(43)})),requestId:"request-123456"});assert.equal(response.status,200);assert.equal(received.actor.accountId,"auth-user-001");assert.equal(received.actor.verifiedIdentity.email,"verified@example.com");assert.equal(received.token,"a".repeat(43));});
test("account directory remains readable while admin-created public accounts are retired",async()=>{let listed=0;const dispatch=createAccountAdministrationDispatch({service:{listAccounts:async()=>{listed++;return {accounts:[]};},inviteAccount:async()=>{throw new Error("legacy account invitation must not run");}}});const base={identity:{subject:"verified-admin"},search:"",requestId:"request-123456"};const read=await dispatch({id:"admin-account-directory",productId:"admin"},{...base,method:"GET",pathname:"/v1/admin/accounts"});assert.equal(read.status,200);assert.equal(listed,1);const retired=await dispatch({id:"admin-account-administration",productId:"admin"},{...base,method:"POST",pathname:"/v1/admin/accounts/invitations",body:new TextEncoder().encode(JSON.stringify({email:"new@example.com",displayName:"New User",reason:"Approved onboarding"}))});assert.equal(retired.status,410);assert.equal((await retired.json()).error.code,"PUBLIC_REGISTRATION_REQUIRED");const denied=await dispatch({id:"admin-account-directory",productId:"admin"},{...base,method:"POST",pathname:"/v1/admin/accounts/invitations",body:new TextEncoder().encode("{}")});assert.equal(denied.status,404);});
test("invitation endpoint rejects unexpected request fields",async()=>{const dispatch=createAccountAdministrationDispatch({service:{acceptInvitation:async()=>{throw new Error("must not run");}}});const response=await dispatch({id:"identity-invitation-accept",productId:"identity"},{identity:{subject:"auth-user-001"},verifiedIdentity:{email:"verified@example.com",emailVerified:true},method:"POST",pathname:"/v1/identity/invitations/accept",body:new TextEncoder().encode(JSON.stringify({token:"a".repeat(43),email:"attacker@example.com"})),requestId:"request-123456"});assert.equal(response.status,400);});

test("role invitation endpoint targets an existing account and rejects unknown fields",async()=>{let received;const dispatch=createAccountAdministrationDispatch({service:{inviteExistingAccountRole:async x=>(received=x,{invitation:{roleKey:"staff-member"}})}});const base={identity:{subject:"admin-123"},method:"POST",pathname:"/v1/admin/accounts/role-invitations",body:new TextEncoder().encode(JSON.stringify({email:"member@example.com",roleKey:"staff-member",reason:"Approved appointment"})),requestId:"request-123456"};const response=await dispatch({id:"admin-account-administration",productId:"admin"},{...base});assert.equal(response.status,201);assert.equal(received.actor.accountId,"admin-123");assert.equal(received.roleKey,"staff-member");const bad=await dispatch({id:"admin-account-administration",productId:"admin"},{...base,body:new TextEncoder().encode(JSON.stringify({email:"member@example.com",roleKey:"staff-member",accountId:"attacker"}))});assert.equal(bad.status,400);});

test("invalid invitation token is reported as a client error, not an internal failure",async()=>{const dispatch=createAccountAdministrationDispatch({service:{acceptInvitation:async()=>{throw Object.assign(new Error("Invitation token is invalid or expired."),{code:"INVALID_INVITATION_TOKEN"});}}});const response=await dispatch({id:"identity-invitation-accept",productId:"identity"},{identity:{subject:"auth-user-001"},verifiedIdentity:{email:"verified@example.com",emailVerified:true},method:"POST",pathname:"/v1/identity/invitations/accept",body:new TextEncoder().encode(JSON.stringify({token:"x".repeat(43)})),requestId:"request-123456"});assert.equal(response.status,400);assert.equal((await response.json()).error.code,"INVALID_INVITATION");});

test("unknown invitation acceptance failures keep a request reference and log safe diagnostics",async()=>{
 const original=console.error;let diagnostic;
 console.error=(message,details)=>{diagnostic={message,details};};
 try{
  const dispatch=createAccountAdministrationDispatch({service:{acceptInvitation:async()=>{throw Object.assign(new Error("database detail must not be exposed"),{code:"23503",constraint:"external_identities_account_id_fkey"});}}});
  const response=await dispatch({id:"identity-invitation-accept",productId:"identity"},{identity:{subject:"auth-user-001"},verifiedIdentity:{email:"verified@example.com",emailVerified:true},method:"POST",pathname:"/v1/identity/invitations/accept",body:new TextEncoder().encode(JSON.stringify({token:"a".repeat(43)})),requestId:"request-debug-123"});
  const body=await response.json();
  assert.equal(response.status,500);
  assert.equal(body.error.requestId,"request-debug-123");
  assert.equal(body.error.message,"The account operation could not be completed.");
  assert.equal(diagnostic.message,"Identity account operation failed");
  assert.equal(diagnostic.details.requestId,"request-debug-123");
  assert.equal(diagnostic.details.databaseCode,"23503");
  assert.equal(diagnostic.details.constraint,"external_identities_account_id_fkey");
 }finally{console.error=original;}
});

test("role listing and revocation endpoints pass exact account and assignment IDs",async()=>{
 let listed,revoked;
 const dispatch=createAccountAdministrationDispatch({service:{
  listAccountRoles:async x=>(listed=x,[{assignmentId:"11111111-1111-4111-8111-111111111111",roleKey:"employee",active:true}]),
  revokeAccountRole:async x=>(revoked=x,{revoked:true,roleKey:"employee"})
 }});
 const base={identity:{subject:"verified-admin"},requestId:"request-123456"};
 const roles=await dispatch({id:"admin-account-directory",productId:"admin"},{...base,method:"GET",pathname:"/v1/admin/accounts/user-001/roles"});
 assert.equal(roles.status,200);assert.equal(listed.accountId,"user-001");
 const response=await dispatch({id:"admin-account-administration",productId:"admin"},{...base,method:"POST",pathname:"/v1/admin/accounts/user-001/roles/11111111-1111-4111-8111-111111111111/revoke",body:new TextEncoder().encode(JSON.stringify({reason:"Employment ended"}))});
 assert.equal(response.status,200);assert.equal(revoked.assignmentId,"11111111-1111-4111-8111-111111111111");assert.equal(revoked.reason,"Employment ended");
 const bad=await dispatch({id:"admin-account-administration",productId:"admin"},{...base,method:"POST",pathname:"/v1/admin/accounts/user-001/roles/11111111-1111-4111-8111-111111111111/revoke",body:new TextEncoder().encode(JSON.stringify({reason:"x",roleKey:"super-admin"}))});
 assert.equal(bad.status,400);
});
