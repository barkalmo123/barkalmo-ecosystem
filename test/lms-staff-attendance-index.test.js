import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const sql=fs.readFileSync("supabase/migrations/20261206110000_lms_staff_attendance_unique_current_row.sql","utf8");
test("current staff attendance is unique per school, staff member and date without colliding with legacy archive rows",()=>{
 assert.match(sql,/create unique index if not exists school_staff_attendance_school_staff_date_uq/i);
 assert.match(sql,/\(school_id,staff_id,attendance_date\)/i);
 assert.match(sql,/where legacy_source_id is null and staff_id is not null/i);
});
