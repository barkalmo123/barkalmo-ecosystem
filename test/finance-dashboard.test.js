import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("finance workspace exposes live company operations without duplicating dashboard data",async()=>{
 const html=await readFile(new URL("../finance-dashboard.html",import.meta.url),"utf8");
 const js=await readFile(new URL("../src/finance/operations.js",import.meta.url),"utf8");
 for(const id of ["financeEntryForm","financeBudgetForm","financeApprovalForm","financeSupplierForm","financeSettlementForm","budgetRows","approvalRows","approvalDecisionReason"])assert.match(html,new RegExp('id="'+id+'"'));
 for(const path of ["/v1/finance/company/entries","/v1/finance/budgets","/v1/finance/approvals","/v1/finance/suppliers","/v1/finance/company/settlement-evidence"])assert.ok(js.includes(path),`missing finance operation: ${path}`);
 assert.match(js,/expectedVersion/);
 assert.doesNotMatch(js,/\/payments\/execute|\/bank\/transfer|merchant-payout/);
});

test("finance operations UI uses the shared Barkalmo dashboard design system",async()=>{
 const html=await readFile(new URL("../finance-dashboard.html",import.meta.url),"utf8");
 assert.match(html,/href="\/src\/dashboard-theme\.css"/);
 assert.match(html,/Finance approval queue/);
 assert.match(html,/Evidence only/);
});
