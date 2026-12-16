import test from "node:test";
import assert from "node:assert/strict";
import {createAiChatDispatch} from "../src/ai/ai-chat-http.js";
import {createEcosystemHelpResponder} from "../src/ai/ecosystem-help-responder.js";
const route={id:"ai-chat",productId:"barkalmo-ai"};
const pricingPool=(mode="free")=>({query:async()=>({rows:[{pricing_mode:mode,active:true,amount:mode==="fixed"?100:0}]})});
const req=(body,identity={subject:"verified-user"})=>({method:"POST",pathname:"/api/ai/chat",body:new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"request-12345678"});
const dispatch=({mode="free",client,resolveFeatureLimits=async()=>({allowed:true})}={})=>createAiChatDispatch({pool:pricingPool(mode),client,helpResponder:createEcosystemHelpResponder(),resolveFeatureLimits});

test("Help Assistant answers from the ecosystem catalogue without calling an AI provider",async()=>{
 let aiCalled=false;
 const response=await dispatch({client:{chat:async()=>{aiCalled=true;throw new Error("must not be called");}}})(route,req({message:"How do I create an online shop?",product:"assistant"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.data.provider,"ecosystem-knowledge");
 assert.equal(aiCalled,false);
 assert.match(body.data.text,/Business E-shops|E-commerce Store Builder|Merchant Business Portal/i);
 assert.ok(body.data.links.some(link=>/e-?commerce|eshop|merchant/i.test(link.label)));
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

test("Help Assistant lists the full public module directory with working module links",async()=>{
 const response=await dispatch()(route,req({message:"Show me all Barkalmo services and modules",product:"assistant"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.match(body.data.text,/Hybrid Cyber Services/);
 assert.match(body.data.text,/Careers & Recruitment/);
 assert.match(body.data.text,/Professional & ICT Services/);
 assert.ok(body.data.links.length>=20);
 assert.ok(body.data.links.every(link=>link.href.startsWith("/services/")));
});
test("Help Assistant explains account access and returns secure navigation links",async()=>{
 const response=await dispatch()(route,req({message:"I cannot login, how do I reset my password?",product:"assistant"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.match(body.data.text,/central Barkalmo sign-in page/i);
 assert.ok(body.data.links.some(link=>link.href==="/login.html"));
});
test("Help Assistant finds learning courses and directs customers to Academy",async()=>{
 const response=await dispatch()(route,req({message:"I want SPSS training",product:"assistant"}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.match(body.data.text,/Related learning options|Data Analysis/i);
 assert.ok(body.data.links.some(link=>link.href==="/academy.html"));
});

test("Barkalmo AI chat routes to the independent AI Engine, not Help Assistant",async()=>{
 let aiCalled=false,helpCalled=false,received;
 const handler=createAiChatDispatch({pool:pricingPool(),client:{chat:async args=>(aiCalled=true,received=args,{text:"AI Engine response",provider:"groq"})},helpResponder:async()=>{helpCalled=true;return {text:"Help Assistant response"};},resolveFeatureLimits:async()=>({allowed:true})});
 const response=await handler(route,req({consent:true,message:"Analyse this problem",product:"barkalmo-ai"}));
 const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.data.text,"AI Engine response");assert.equal(aiCalled,true);assert.equal(helpCalled,false);assert.equal(received.userId,"verified-user");
});

test("Barkalmo AI chat validates and forwards private attachment references",async()=>{
 let received;
 const handler=createAiChatDispatch({pool:pricingPool(),client:{chat:async args=>(received=args,{text:"Analysed file"})},helpResponder:async()=>({text:"help"}),resolveFeatureLimits:async()=>({allowed:true})});
 let response=await handler(route,req({consent:true,message:"Summarise this",product:"barkalmo-ai",attachments:Array.from({length:6},(_,i)=>({storage_path:"private/f"+i,filename:"f"+i+".txt"}))}));
 assert.equal(response.status,400);assert.equal((await response.json()).error.code,"INVALID_ATTACHMENTS");
 response=await handler(route,req({consent:true,message:"Summarise this",product:"barkalmo-ai",attachments:[{storage_path:"private/account-1/report.txt",filename:"report.txt"}]}));
 assert.equal(response.status,200);assert.equal(received.attachments[0].filename,"report.txt");
});

test("Barkalmo AI chat requires trusted subscription entitlement and fails closed",async()=>{
 const client={chat:async()=>({text:"should not run"})};
 let response=await createAiChatDispatch({pool:pricingPool(),client,helpResponder:createEcosystemHelpResponder()})(route,req({consent:true,message:"hello",product:"barkalmo-ai"}));
 assert.equal(response.status,503);
 response=await createAiChatDispatch({pool:pricingPool(),client,helpResponder:createEcosystemHelpResponder(),resolveFeatureLimits:async()=>({allowed:false,reason:"QUOTA_EXCEEDED",limit:2,remaining:0})})(route,req({consent:true,message:"hello",product:"barkalmo-ai"}));
 assert.equal(response.status,403);assert.equal((await response.json()).error.code,"QUOTA_EXCEEDED");
});
test("Barkalmo AI chat commits its atomic reservation after a successful response",async()=>{
 const committed=[],released=[];
 const handler=createAiChatDispatch({pool:pricingPool(),client:{chat:async()=>({text:"response",request_id:"engine-1"})},helpResponder:createEcosystemHelpResponder(),resolveFeatureLimits:async args=>({allowed:true,reservationId:"chat-reservation",feature:args.feature}),metering:{commit:async args=>committed.push(args),release:async args=>released.push(args)}});
 const response=await handler(route,req({consent:true,message:"hello",product:"barkalmo-ai"}));
 assert.equal(response.status,200);assert.equal(committed[0].reservationId,"chat-reservation");assert.equal(committed[0].outcomeId,"engine-1");assert.equal(released.length,0);
});
