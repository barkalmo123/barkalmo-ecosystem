import test from "node:test";
import assert from "node:assert/strict";
import {dispatchInvestorLoanAgreement} from "../src/investor-platform/investor-loan-agreement-http.js";

const request=(method,body)=>({method,body:body===undefined?new Uint8Array():new TextEncoder().encode(JSON.stringify(body)),requestId:"agreement-test",identity:{subject:"investor-1"}});
const routes={investor:"investor-loan-agreements",admin:"investor-admin-loan-agreements"};

test("investor agreement list is scoped to the authenticated account",async()=>{
 let sql="",params=[];
 const pool={query:async(q,p)=>{sql=q;params=p;return{rows:[]};}};
 const result=await dispatchInvestorLoanAgreement({route:{id:routes.investor},request:request("GET"),pool,actor:"investor-1"});
 assert.equal(result.status,200);
 assert.match(sql,/where account_id=\$1/);
 assert.deepEqual(params,["investor-1"]);
});

test("agreement administration requires product-management capability and Super Admin role",async()=>{
 let queried=false;
 const pool={query:async()=>{queried=true;return{rows:[]};}};
 const result=await dispatchInvestorLoanAgreement({
  route:{id:routes.admin},request:request("GET"),pool,actor:"operator-1",
  resolveAccess:async()=>({capabilities:["admin:products:manage"],roles:[{key:"manager"}]})
 });
 assert.equal(result.status,403);
 assert.equal(queried,false);
});

test("investor signing cannot load an agreement owned by another account",async()=>{
 let scopedParams,statements=[];
 const pool={connect:async()=>({query:async(q,p)=>{
  statements.push(q);
  if(q==="begin")return{rows:[]};
  if(q.includes("select id,offer_id")){
   scopedParams=p;
   return{rows:[]};
  }
  return{rows:[]};
 },release(){}})};
 await assert.rejects(
  dispatchInvestorLoanAgreement({
   route:{id:routes.investor},request:request("PATCH",{agreementId:"11111111-1111-4111-8111-111111111111",action:"sign"}),
   pool,actor:"investor-1",resolveAccess:async()=>({}),notify:async()=>{},audit:async()=>{}
  }),
  error=>error.code==="AGREEMENT_NOT_FOUND"
 );
 assert.ok(statements.some(q=>q.includes("and account_id=$2")));
 assert.deepEqual(scopedParams,["11111111-1111-4111-8111-111111111111","investor-1"]);
});
