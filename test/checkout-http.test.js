import test from "node:test";
import assert from "node:assert/strict";
import { createCheckoutDispatch } from "../src/commerce/checkout-http.js";
import { commerceCheckoutRoutes } from "../src/gateway/commerce-checkout-routes.js";
import { matchGatewayRoute, validateGatewayRoutes } from "../src/gateway/route-policy.js";

const createRoute=commerceCheckoutRoutes[0];
const readRoute=commerceCheckoutRoutes[1];

test("checkout routes require bearer authentication and distinct capabilities",()=>{
  assert.deepEqual(validateGatewayRoutes(commerceCheckoutRoutes),[]);
  assert.equal(createRoute.authenticationRequired,true);
  assert.deepEqual(createRoute.requiredCapabilities,["commerce:checkout:create"]);
  assert.deepEqual(readRoute.requiredCapabilities,["commerce:orders:read"]);
  assert.equal(matchGatewayRoute(commerceCheckoutRoutes,"/v1/checkout/orders","POST").id,"checkout-order-create");
  assert.equal(matchGatewayRoute(commerceCheckoutRoutes,"/v1/checkout/orders/order-123","GET").id,"checkout-order-read");
});

test("creates an order using verified gateway identity and header idempotency key",async()=>{
  let captured;
  const dispatch=createCheckoutDispatch({
    checkoutService:{createOrder:async(input,identity)=>{captured={input,identity};return {order:{orderId:"order-123"},tracking:{token:"one-time"},reused:false};}},
    repository:{transaction:async()=>null}
  });
  const response=await dispatch(createRoute,{
    method:"POST",pathname:"/v1/checkout/orders",
    headers:new Headers({"idempotency-key":"checkout-123"}),
    body:new TextEncoder().encode(JSON.stringify({
      storefrontSlug:"shop",items:[],customer:{},deliveryAddress:{},deliveryMethod:"delivery",
      accountId:"attacker-controlled"
    })),
    identity:{subject:"verified-account"}
  });
  assert.equal(response.status,201);
  assert.equal(captured.input.idempotencyKey,"checkout-123");
  assert.equal(captured.identity.subject,"verified-account");
  assert.equal(captured.input.accountId,"attacker-controlled");
  assert.equal((await response.json()).data.tracking.token,"one-time");
});

test("returns an order only through the authenticated account scope",async()=>{
  let lookup;
  const dispatch=createCheckoutDispatch({
    checkoutService:{createOrder:async()=>{throw new Error("not used");}},
    repository:{transaction:async work=>work({
      findCustomerOrder:async args=>{lookup=args;return {orderId:args.orderId};}
    })}
  });
  const response=await dispatch(readRoute,{
    method:"GET",pathname:"/v1/checkout/orders/order-123",
    headers:new Headers(),body:null,identity:{subject:"verified-account"}
  });
  assert.equal(response.status,200);
  assert.deepEqual(lookup,{accountId:"verified-account",orderId:"order-123"});
});

test("does not reveal another account's order",async()=>{
  const dispatch=createCheckoutDispatch({
    checkoutService:{createOrder:async()=>null},
    repository:{transaction:async work=>work({findCustomerOrder:async()=>null})}
  });
  const response=await dispatch(readRoute,{
    method:"GET",pathname:"/v1/checkout/orders/order-123",
    headers:new Headers(),body:null,identity:{subject:"different-account"}
  });
  assert.equal(response.status,404);
});

test("rejects mismatched idempotency header and body values",async()=>{
  const dispatch=createCheckoutDispatch({
    checkoutService:{createOrder:async()=>{throw new Error("must not run");}},
    repository:{transaction:async()=>null}
  });
  const response=await dispatch(createRoute,{
    method:"POST",pathname:"/v1/checkout/orders",
    headers:new Headers({"idempotency-key":"header-key"}),
    body:new TextEncoder().encode(JSON.stringify({idempotencyKey:"body-key"})),
    identity:{subject:"verified-account"}
  });
  assert.equal(response.status,400);
  assert.equal((await response.json()).error.code,"IDEMPOTENCY_KEY_MISMATCH");
});
