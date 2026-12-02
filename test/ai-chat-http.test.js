import test from "node:test";
import assert from "node:assert/strict";
import {createAiChatDispatch} from "../src/ai/ai-chat-http.js";
import {createEcosystemHelpResponder} from "../src/ai/ecosystem-help-responder.js";
const route={id:"ai-chat",productId:"barkalmo-ai"};
const pricingPool=(mode="free")=>({query:async()=>({rows:[{pricing_mode:mode,active:true,amount:mode==="fixed"?100:0}]})});
const req=(body,identity={subject:"verified-user"})=>({method:"POST",pathname:"/api/ai/chat",body:new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"request-12345678"});
const dispatch=({mode="free",client}={})=>createAiChatDispatch({pool:pricingPool(mode),client,helpResponder:createEcosystemHelpResponder()});

test("Help Assistant answers from the ecosystem catalogue without calling an AI provider",async()=>{
 let aiCalled=false;
 const response=await dispatch({client:{chat:async()=>{aiCalled=true;throw new Error("must not be called");}}})(route,req({message:"How do I create an online shop?",product:"assistant"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.data.provider,"ecosystem-knowledge");
 assert.equal(aiCalled,false);
 assert.match(body.data.text,/Business E-shops|E-commerce Store Builder|Merchant Business Portal/i);
});
test("Help Assistant does not require AI consent because no prompt is sent to an AI provider",async()=>{
 const response=await dispatch()(route,req({message:"What is Barkalmo Academy?",product:"assistant"}));
 assert.equal(response.status,200);
 assert.equal((await response.json()).data.source,"ecosystem-catalogue");
});
test("Help Assistant refuses to invent prices and points to official support",async()=>{
 const response=await dispatch()(route,req({message:"How much does this service cost and where do I pay?",product:"assistant"}));
 assert.equal(response.status,200);
 assert.match((await response.json()).data.text,/official checkout|quotation/i);
});
test("Help Assistant is available without signing in",async()=>{
 const response=await dispatch()(route,req({message:"hello",product:"assistant"},null));
 assert.equal(response.status,200);
 assert.equal((await response.json()).data.source,"ecosystem-catalogue");
});
test("Other AI products still require a signed-in account",async()=>{
 const response=await dispatch({client:{chat:async()=>({text:"x"})}})(route,req({consent:true,message:"hello",product:"code-studio"},null));
 assert.equal(response.status,401);
});
test("Other AI products still require consent and a configured client",async()=>{
 const response=await dispatch({client:{chat:async()=>({text:"x"})}})(route,req({message:"hello",product:"code-studio"}));
 assert.equal(response.status,400);
 assert.equal((await response.json()).error.code,"AI_CONSENT_REQUIRED");
});
test("Paid Code Studio AI still respects configured pricing",async()=>{
 const response=await dispatch({mode:"fixed",client:{chat:async()=>({text:"x"})}})(route,req({consent:true,message:"hello",product:"code-studio"}));
 assert.equal(response.status,402);
 assert.equal((await response.json()).error.code,"AI_PAYMENT_REQUIRED");
});
test("AI dispatch rejects unknown product scopes",async()=>{
 const response=await dispatch()(route,req({message:"x",product:"hr"}));
 assert.equal(response.status,400);
});
