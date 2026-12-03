import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("HR payroll workspace exposes payslip publication only for approved drafts",async()=>{
 const source=await readFile(new URL("../src/hr/hr-workspace-live.js",import.meta.url),"utf8");
 assert.match(source,/else if\(draft\.status==="approved"\)\{td\.append\(payrollButton\("Publish employee payslips","publish",draft\)/);
 assert.match(source,/\/v1\/hr\/domain\/payroll\/drafts\//);
 assert.match(source,/\/payslips/);
 assert.match(source,/published to the private HR records/);
 assert.match(source,/This does not mean they have been paid/);
});

test("payslip publication carries an audit reason and optimistic version",async()=>{
 const source=await readFile(new URL("../src/hr/hr-workspace-live.js",import.meta.url),"utf8");
 assert.match(source,/body:\{reason,expectedVersion:draft\.version/);
 assert.match(source,/publish\?"\/v1\/hr\/domain\/payroll\/drafts\//);
});
