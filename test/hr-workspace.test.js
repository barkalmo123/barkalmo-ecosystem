import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("HR workspace exposes separate status and restricted compensation views",async()=>{
 const html=await readFile(new URL("../hr-workspace.html",import.meta.url),"utf8");
 assert.match(html,/id="status"/);assert.match(html,/id="amounts"/);
 assert.match(html,/id="amountDenied"/);assert.match(html,/id="amountAllowed"/);
 assert.match(html,/Connecting to the dedicated HR database/);assert.match(html,/Live records/);assert.doesNotMatch(html,/synthetic employee records|sample records only/i);
});
test("team payment-status table has no salary amount columns",async()=>{
 const html=await readFile(new URL("../hr-workspace.html",import.meta.url),"utf8");
 const statusTable=html.match(/<section id="status"[\s\S]*?<\/section>/)?.[0]??"";
 assert.match(statusTable,/Payment status/i);assert.match(statusTable,/Paid date/);
 assert.doesNotMatch(statusTable,/Gross|Deductions|Net \(KES\)|salaryMinor/);
});
test("payroll workspace exposes draft workflow but never initiates payment",async()=>{
 const html=await readFile(new URL("../hr-workspace.html",import.meta.url),"utf8");
 const js=await readFile(new URL("../src/hr/hr-workspace-live.js",import.meta.url),"utf8");
 for(const id of ["payrollPeriod","payrollEmployees","payrollReason","payrollPrepare","payrollDraftsRefresh","payrollActionReason","payrollDraftRows"])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(js,/\/v1\/hr\/payroll\/drafts/);
 assert.match(js,/\/review/);assert.match(js,/\/submit/);
 assert.match(js,/No payment was initiated/);
 assert.doesNotMatch(js,/\/v1\/(?:payments|hr\/payroll)\/execute/);
});
