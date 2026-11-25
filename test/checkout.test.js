import test from "node:test";
import assert from "node:assert/strict";
import { createCheckoutService, CheckoutError } from "../src/commerce/checkout.js";

function fixture(overrides = {}) {
  const calls = [];
  const repository = {
    transaction: async (work) => work(repository),
    findOrderByIdempotencyKey: async () => null,
    findPublishedStorefront: async () => ({ storefrontId:"store-001",tenantId:"tenant-001",status:"published",tenantStatus:"active",currency:"KES" }),
    loadCheckoutProducts: async () => [{productId:"product-001",variantId:"variant-001",storefrontId:"store-001",tenantId:"tenant-001",status:"published",variantStatus:"active",name:"Sample item",sku:"SKU-1",currency:"KES",priceMinor:125000}],
    quoteShipping: async () => ({amountMinor:5000,currency:"KES"}),
    calculateTax: async () => ({amountMinor:0,currency:"KES"}),
    reserveInventory: async (v) => calls.push(["reserve",v]),
    upsertCustomer: async () => ({customerId:"customer-001"}),
    createOrder: async (v) => { calls.push(["order",v]); return {orderId:v.orderId}; },
    createOrderItems: async (v) => calls.push(["items",v]),
    createTrackingGrant: async () => ({token:"one-time-test-token"}),
    ...overrides
  };
  return { repository, calls };
}
const input = {
  storefrontSlug:"northstar-threads", idempotencyKey:"checkout-key-001",
  items:[{productId:"product-001",variantId:"variant-001",quantity:2}],
  customer:{displayName:"Test Customer",email:"customer@example.test",phone:"+254700000000"},
  deliveryAddress:{countryCode:"KE",locality:"Nairobi",addressLine:"Sample Road"},
  deliveryMethod:"delivery"
};
const identity={subject:"account-001"};

test("creates an order using server prices and a transactional stock reservation", async () => {
  const {repository,calls}=fixture();
  const service=createCheckoutService({repository,idFactory:()=>"order-001",clock:()=>new Date("2026-01-01T00:00:00Z")});
  const result=await service.createOrder(input,identity);
  assert.equal(result.order.totalMinor,255000);
  assert.equal(result.order.currency,"KES");
  assert.equal(result.order.paymentStatus,"unpaid");
  assert.equal(result.reused,false);
  assert.equal(calls[0][0],"order");
  assert.equal(calls[1][0],"reserve");
  assert.equal(calls[0][1].customerAccountId,identity.subject);
  assert.equal(calls[1][1].subtotalMinor,250000);
});

test("returns the prior order for an idempotent retry without reserving stock again", async () => {
  const prior={orderId:"existing-order"};
  const {repository,calls}=fixture({findOrderByIdempotencyKey:async()=>prior});
  const result=await createCheckoutService({repository}).createOrder(input,identity);
  assert.equal(result.order.orderId,prior.orderId);\n  assert.equal(result.tracking,null);
  assert.equal(result.reused,true);
  assert.equal(calls.length,0);
});

test("rejects a non-published or inactive storefront", async () => {
  const {repository}=fixture({findPublishedStorefront:async()=>({status:"published",tenantStatus:"suspended"})});
  await assert.rejects(createCheckoutService({repository}).createOrder(input,identity),e=>e.code==="STOREFRONT_UNAVAILABLE");
});

test("rejects invalid quantities before opening a transaction", async () => {
  const {repository}=fixture();
  const bad={...input,items:[{productId:"product-001",quantity:0}]};
  await assert.rejects(createCheckoutService({repository}).createOrder(bad,identity),e=>e.code==="INVALID_QUANTITY");
});

test("rejects mixed currency even when client submits a plausible basket", async () => {
  const {repository}=fixture({loadCheckoutProducts:async()=>[{productId:"product-001",variantId:"variant-001",storefrontId:"store-001",tenantId:"tenant-001",status:"published",variantStatus:"active",name:"Sample item",currency:"USD",priceMinor:1250}]});
  await assert.rejects(createCheckoutService({repository}).createOrder(input,identity),e=>e.code==="MIXED_CURRENCY");
});

test("requires verified customer identity", async () => {
  const {repository}=fixture();
  await assert.rejects(createCheckoutService({repository}).createOrder(input,null),e=>e.code==="AUTHENTICATION_REQUIRED");
});

test("rejects a product not returned by the server-side catalogue query", async () => {
  const {repository}=fixture({loadCheckoutProducts:async()=>[]});
  await assert.rejects(createCheckoutService({repository}).createOrder(input,identity),e=>e.code==="PRODUCT_UNAVAILABLE");
});
