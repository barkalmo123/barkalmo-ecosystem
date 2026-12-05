import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("role revocation migration is audited, reversible, and protects the last root administrator", async () => {
 const sql = await readFile(new URL("../supabase/migrations/20261205163000_audited_account_role_revocation.sql", import.meta.url), "utf8");
 assert.match(sql, /access_private\.revoke_role_assignment/);
 assert.match(sql, /for update/i);
 assert.match(sql, /revoked_at\s*=\s*revoked_time/i);
 assert.match(sql, /revoked_by\s*=\s*p_actor_id/i);
 assert.match(sql, /revoke_reason_hash\s*=\s*encode\(sha256/i);
 assert.match(sql, /root_admin_count\s*<=\s*1/i);
 assert.match(sql, /identity\.account\.role_revoked/);
 assert.match(sql, /revoke all on function access_private\.revoke_role_assignment/i);
 assert.match(sql, /grant execute on function access_private\.revoke_role_assignment[\s\S]*to barkalmo_backend/i);
});
