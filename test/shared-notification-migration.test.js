import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const sql=await readFile(new URL("../supabase/migrations/20261218130000_shared_notifications.sql",import.meta.url),"utf8");

test("shared notifications use central identity accounts and provide in-app inbox storage",()=>{
 assert.match(sql,/identity_private\.notifications/i);
 assert.match(sql,/references identity_private\.accounts\(id\)/i);
 assert.match(sql,/event_key text not null unique/i);
 assert.match(sql,/read_at timestamptz/i);
});

test("shared email delivery is idempotent and backend-only under forced RLS",()=>{
 assert.match(sql,/notification_delivery_outbox/i);
 assert.match(sql,/unique\(notification_id,channel\)/i);
 assert.match(sql,/idempotency_key text not null unique/i);
 assert.match(sql,/force row level security/i);
 assert.match(sql,/revoke all on identity_private\.notification_delivery_outbox from public,anon,authenticated,service_role/i);
 assert.match(sql,/grant select,insert,update,delete on identity_private\.notification_delivery_outbox to barkalmo_backend/i);
});
