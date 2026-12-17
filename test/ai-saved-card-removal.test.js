import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresSubscriptionRepositories } from "../src/billing/postgres-subscription-repositories.js";

const accountId="00000000-0000-4000-8000-000000000001";
const authorizationId="00000000-0000-4000-8000-000000000002";
function poolFor({card=true,consent=true}={}) {
 const calls=[];
 const client={
  async query(sql,values=[]){
   calls.push({sql,values});
   if(sql==="select authorization_id,card_type,last4,exp_month,exp_year,status from ai_billing_private.card_authorizations where account_id=$1::uuid and authorization_id=$2::uuid for update")
    return {rowCount:card?1:0,rows:card?[{authorization_id:authorizationId,card_type:"visa",last4:"4242",exp_month:"12",exp_year:"2030",status:"active"}]:[]};
   if(sql.startsWith("update ai_billing_private.recurring_renewal_consents"))
    return {rowCount:consent?2:0,rows:consent?[{subscription_id:"sub-a"},{subscription_id:"sub-b"}]:[]};
   if(sql.startsWith("select account_id,authorization_id from ai_billing_private.subscription_renewal_attempts"))
    return {rowCount:1,rows:[{account_id:accountId,authorization_id:authorizationId}]};
   if(sql.startsWith("select authorization_id from ai_billing_private.card_authorizations"))
    return {rowCount:card&&consent?1:0,rows:card&&consent?[{authorization_id:authorizationId}]:[]};
   return {rowCount:1,rows:[]};
  },
  release(){calls.push({sql:"release"});}
 };
 return {calls,pool:{query:client.query,async connect(){return client;}}};
}

test("removing a saved card atomically revokes linked consents, disables the token and retires unsubmitted attempts",async()=>{
 const {calls,pool}=poolFor();
 const repositories=createPostgresSubscriptionRepositories({pool});
 const result=await repositories.checkoutRepository.removeCardAuthorization({accountId,authorizationId});
 assert.equal(result.status,"disabled");
 assert.deepEqual(result.revokedSubscriptions,["sub-a","sub-b"]);
 assert.equal(result.card.last4,"4242");
 assert.ok(calls.some(c=>c.sql.startsWith("update ai_billing_private.recurring_renewal_consents")&&c.sql.includes("authorization_id")));
 assert.ok(calls.some(c=>c.sql.startsWith("update ai_billing_private.card_authorizations")&&c.sql.includes("status='disabled'")));
 assert.ok(calls.some(c=>c.sql.startsWith("update ai_billing_private.subscription_renewal_attempts")&&c.sql.includes("submitted_at is null")));
 assert.equal(calls[0].sql,"begin");
 assert.equal(calls.at(-2).sql,"commit");
});

test("removing a card that does not belong to the account returns not found without changes",async()=>{
 const {calls,pool}=poolFor({card:false});
 const repositories=createPostgresSubscriptionRepositories({pool});
 assert.equal(await repositories.checkoutRepository.removeCardAuthorization({accountId,authorizationId}),null);
 assert.equal(calls.filter(c=>c.sql.startsWith("update ")).length,0);
});

test("charge initiation is refused when the card is disabled or all renewal consents are revoked",async()=>{
 const {calls,pool}=poolFor({consent:false});
 const repositories=createPostgresSubscriptionRepositories({pool});
 const result=await repositories.renewalRepository.markChargeInitiated({attemptId:"00000000-0000-4000-8000-000000000003"});
 assert.equal(result,false);
 assert.equal(calls.some(c=>c.sql.startsWith("update ai_billing_private.subscription_renewal_attempts r set submitted_at")),false);
});

test("charge initiation checks active reusable authorization and active consent inside the lock transaction",async()=>{
 const {calls,pool}=poolFor();
 const repositories=createPostgresSubscriptionRepositories({pool});
 const result=await repositories.renewalRepository.markChargeInitiated({attemptId:"00000000-0000-4000-8000-000000000003"});
 assert.equal(result,true);
 const guard=calls.find(c=>c.sql.startsWith("select authorization_id from ai_billing_private.card_authorizations"));
 assert.match(guard.sql,/a.status='active'/);
 assert.match(guard.sql,/a.reusable=true/);
 assert.match(guard.sql,/c.status='active'/);
 assert.equal(calls.at(-2).sql,"commit");
});
