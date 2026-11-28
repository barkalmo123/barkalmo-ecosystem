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
test("workspace contains no live payroll mutation or payment endpoint",async()=>{
 const html=await readFile(new URL("../hr-workspace.html",import.meta.url),"utf8");
 assert.doesNotMatch(html,/fetch\(["'][^"']*(?:payroll|payment|employees)/i);
 assert.match(html,/read-only for employee records/);
 assert.match(html,/no payment is initiated/);
});
