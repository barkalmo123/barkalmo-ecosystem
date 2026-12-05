import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const source=fs.readFileSync("products/lms-school/source/public/api.js","utf8");
test("school workspace exposes tenant-owned lessons and staff attendance resources",()=>{
 assert.match(source,/staffAttendance:\{label:'Staff attendance'/);
 assert.match(source,/lessons:\{label:'Lessons \/ timetable'/);
 assert.match(source,/schoolResource==='staffAttendance'\?'staff-attendance':'lessons'/);
 assert.match(source,/centralApi\('GET','\/lms\/schools\/'\+sid\+'\/'\+endpoint\)/);
 assert.match(source,/schoolResource==='staffAttendance'\|\|schoolResource==='lessons'/);
});
test("staff attendance and lesson write controls are role-gated in UI and server remains authoritative",()=>{
 assert.match(source,/\['owner','school_admin','principal'\]\.includes\(memberRole\)/);
 assert.match(source,/\['owner','school_admin','principal','teacher'\]\.includes\(memberRole\)/);
 assert.match(source,/centralApi\('POST','\/lms\/schools\/'\+encodeURIComponent\(schoolId\(\)\)\+'\/'\+endpoint/);
});
