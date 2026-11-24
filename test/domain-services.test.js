import test from "node:test";
import assert from "node:assert/strict";
import { normalizeHostname, validateFreeSubdomainLabel, createFreeSubdomainHostname } from "../src/domains/hostname.js";
import { createSubdomainAllocator, createInMemoryHostnameStore } from "../src/domains/subdomain-allocator.js";
import { createRegistrarAdapter } from "../src/domains/registrar-adapter.js";
import { registerQuotedDomain } from "../src/domains/domain-purchase.js";

test("normalizes hostnames and validates subdomain labels", () => {
  assert.equal(normalizeHostname("Example.COM."), "example.com");
  assert.deepEqual(validateFreeSubdomainLabel("My-Site"), { valid: true, label: "my-site" });
  assert.equal(validateFreeSubdomainLabel("admin").reason, "reserved_label");
  assert.equal(createFreeSubdomainHostname("my-site", "sites.barkalmo.co.ke"), "my-site.sites.barkalmo.co.ke");
  assert.throws(() => normalizeHostname("https://example.com"));
});

test("free subdomain allocator prevents duplicate allocation and checks ownership", async () => {
  const allocator = createSubdomainAllocator({
    baseDomain: "sites.barkalmo.co.ke",
    store: createInMemoryHostnameStore(),
    now: () => new Date("2026-11-25T00:00:00.000Z")
  });
  const first = await allocator.allocate({ label: "alpha", ownerAccountId: "acct-1", projectId: "site-1" });
  const second = await allocator.allocate({ label: "alpha", ownerAccountId: "acct-2", projectId: "site-2" });
  assert.equal(first.status, "reserved");
  assert.equal(second.status, "unavailable");
  assert.equal((await allocator.getOwnedHostname({ hostname: first.hostname, ownerAccountId: "acct-2" })), null);
});

test("registrar adapter requires all provider lifecycle methods", () => {
  assert.throws(() => createRegistrarAdapter({}));
  const provider = Object.fromEntries(["checkAvailability","registerDomain","renewDomain","transferDomain","getDomainStatus"].map(name => [name, async () => ({status:"ok"})]));
  assert.equal(typeof createRegistrarAdapter(provider).registerDomain, "function");
});

test("custom domain registration requires explicit confirmation and verified payment", async () => {
  const base = {
    accountId: "acct-1",
    projectId: "site-1",
    hostname: "example.com",
    termYears: 1,
    quote: { quoteId: "quote-1", hostname: "example.com", termYears: 1, amountMinor: 1200, currency: "KES", expiresAt: "2027-01-01T00:00:00.000Z" },
    verifyPayment: async () => ({ status: "verified", quoteId: "quote-1", amountMinor: 1200, currency: "KES", reference: "pay-1" }),
    registrar: { registerDomain: async () => ({ status: "registered", providerReference: "reg-1" }) },
    recordPendingRegistration: async () => ({ id: "domain-record-1" })
  };
  assert.equal((await registerQuotedDomain({ ...base, customerConfirmed: false })).status, "confirmation-required");
  assert.equal((await registerQuotedDomain({ ...base, customerConfirmed: true })).status, "registered");
  assert.equal((await registerQuotedDomain({ ...base, customerConfirmed: true, verifyPayment: async () => ({ status: "pending" }) })).status, "payment-not-verified");
  assert.equal((await registerQuotedDomain({ ...base, customerConfirmed: true, verifyPayment: async () => ({ status: "verified", quoteId: "quote-1", amountMinor: 1000, currency: "KES" }) })).status, "payment-not-verified");
});
