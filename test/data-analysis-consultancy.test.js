const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const client=fs.readFileSync("src/data-analysis-consultancy/main.js","utf8");
const admin=fs.readFileSync("src/professional-services/admin.js","utf8");
const nav=fs.readFileSync("src/admin/navigation.js","utf8");
const page=fs.readFileSync("data-analysis-consultancy.html","utf8");
test("Data Analysis and Research Consultancy submits scoped, authenticated data-analytics requests",()=>{
 assert.match(client,/serviceId="data-analytics"/);assert.match(client,/api\/professional-services\/requests/);
 assert.match(client,/preferredDeadline/);assert.match(page,/Research design & methodology/);assert.match(page,/Statistical & econometric analysis/);
});
test("Consultancy operations are exposed through the assigned administrator directory",()=>{
 assert.match(nav,/professional-services-operations-queue/);assert.match(nav,/admin:products:manage/);
 assert.match(admin,/api\/admin\/professional-services\/requests/);assert.match(admin,/expectedVersion/);assert.match(admin,/quotedAmount/);
});
