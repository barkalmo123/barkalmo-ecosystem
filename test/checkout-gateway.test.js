import test from "node:test";
import assert from "node:assert/strict";
import { createGatewayHandler } from "../src/gateway/handler.js";
import { commerceCheckoutRoutes } from "../src/gateway/commerce-checkout-routes.js";
import { createCheckoutDispatch } from "../src/commerce/checkout-http.js";

test("gateway authenticates before dispatch and enforces route capability",async()=>{
  let authenticated=0,dispatched=0;
  const checkoutDispatch=createCheckoutDispatch({
    checkoutService:{createOrder:async()=>({order:{orderId:"order-123"},tracking:null,reused:false})},
    repository:{transaction:async()=>null}
  });
  const gateway=createGatewayHandler({
    routes:commerceCheckoutRoutes,
    authenticate:async token=>{authenticated++;return token==="valid"?{subject:"acct-1",capabilities:["commerce:checkout:create"]}:null;},
    authorize:async(route,identity)=>({allowed:identity?.capabilities?.includes(route.requiredCapabilities[0])===true}),
    rateLimit:async()=>({allowed:true}),
    dispatch:async(route,request)=>{dispatched++;return checkoutDispatch(route,request);}
  });
  const noToken=await gateway(new Request("https://api.example.test/v1/checkout/orders",{method:"POST",body:"{}",headers:{"content-type":"application/json"}}));
  assert.equal(noToken.status,401);
  assert.equal(dispatched,0);
  const denied=await gateway(new Request("https://api.example.test/v1/checkout/orders",{method:"POST",body:"{}",headers:{authorization:"Bearer valid","content-type":"application/json"}}));
  assert.equal(denied.status,400); // authenticated and dispatched; malformed checkout body is rejected by checkout validation
  assert.equal(authenticated,1);
  assert.equal(dispatched,1);
});

test("gateway rejects authenticated callers missing the checkout capability",async()=>{
  let dispatched=0;
  const gateway=createGatewayHandler({
    routes:commerceCheckoutRoutes,
    authenticate:async()=>({subject:"acct-1",capabilities:[]}),
    authorize:async()=>({allowed:false}),
    rateLimit:async()=>({allowed:true}),
    dispatch:async()=>{dispatched++;return new Response("unexpected");}
  });
  const response=await gateway(new Request("https://api.example.test/v1/checkout/orders",{method:"POST",body:"{}",headers:{authorization:"Bearer valid","content-type":"application/json"}}));
  assert.equal(response.status,403);
  assert.equal(dispatched,0);
});
