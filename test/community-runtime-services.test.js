import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityRuntimeServices } from "../src/community/community-runtime-services.js";

const SUBJECT = "123e4567-e89b-42d3-a456-426614174000";
const SESSION = "123e4567-e89b-42d3-a456-426614174001";
const authorization = "Bearer " + "a".repeat(32);

function fixture({ linked = true } = {}) {
  const calls = [];
  const pool = {
    async connect() {
      return { query: this.query.bind(this), release() {} };
    },
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("identity_private.accounts")) {
        return { rows: [{ id: "account-7", email: "member@example.test", display_name: "Member" }] };
      }
      if (sql.includes("supabase_user_id = $1::uuid")) {
        return { rows: linked ? [{ id: 12, supabase_user_id: SUBJECT }] : [] };
      }
      if (sql.includes("SELECT id, supabase_user_id FROM community.users")) {
        return { rows: linked ? [{ id: 12, supabase_user_id: SUBJECT }] : [{ id: 12, supabase_user_id: null }] };
      }
      if (sql.includes("SELECT id, username, role, perms")) {
        return { rows: [{ id: 12, username: "member12", role: "member", perms: [] }] };
      }
      if (sql.includes("FROM community.users u")) return { rows: [{ "?column?": 1 }] };
      throw new Error("Unexpected query: " + sql);
    }
  };
  const authenticate = async token => {
    assert.equal(token, authorization.slice(7));
    return {
      subject: SUBJECT,
      sessionId: SESSION,
      verifiedIdentity: { provider: "supabase-auth", emailVerified: true }
    };
  };
  return { calls, services: createCommunityRuntimeServices({ pool, authenticate }) };
}

test("constructs without database queries, listeners, or profile-link writes", () => {
  const { calls, services } = fixture();
  assert.equal(calls.length, 0);
  assert.equal(typeof services.resolvePrincipal, "function");
  assert.equal(typeof services.requireGroupAccess, "function");
  assert.equal(typeof services.linkProfile, "function");
  assert.equal(typeof services.sendMessage, "function");
  assert.equal(typeof services.updateOwnProfile, "function");
  assert.equal(typeof services.listDmConversations, "function");
  assert.equal(typeof services.listDmMessages, "function");
  assert.equal(typeof services.sendDmMessage, "function");
});

test("resolves a Community principal through central verified identity and explicit mapping", async () => {
  const { calls, services } = fixture();
  const principal = await services.resolvePrincipal(authorization);
  assert.deepEqual(principal, {
    centralSubject: SUBJECT,
    communityUserId: "12",
    id: "12",
    username: "member12",
    role: "member",
    permissions: [],
    perms: [],
    displayName: null,
    bio: null,
    email: null,
    phone: null,
    aiAutoReply: false
  });
  assert.equal(calls.length, 4);
  assert.ok(calls.every(call => !/^\s*(?:INSERT|UPDATE|DELETE|CREATE|ALTER)\b/i.test(call.sql)));
});

test("rejects an unlinked Community profile without email-based matching", async () => {
  const { services } = fixture({ linked: false });
  await assert.rejects(
    services.resolvePrincipal(authorization),
    error => error.code === "COMMUNITY_PROFILE_LINK_REQUIRED" && error.status === 409
  );
});

test("group access is delegated to the schema-qualified read-only authorization repository", async () => {
  const { calls, services } = fixture();
  const principal = await services.resolvePrincipal(authorization);
  assert.equal(await services.requireGroupAccess(principal, 9), true);
  const groupQuery = calls.at(-1);
  assert.match(groupQuery.sql, /community\.members/);
  assert.match(groupQuery.sql, /community\.group_grants/);
  assert.deepEqual(groupQuery.params, ["12", "9"]);
});

test("permission checks preserve Community role and permission semantics", async () => {
  const { services } = fixture();
  const principal = await services.resolvePrincipal(authorization);
  assert.throws(
    () => services.requirePermission(principal, "groups"),
    error => error.code === "COMMUNITY_PERMISSION_REQUIRED" && error.status === 403
  );
});
