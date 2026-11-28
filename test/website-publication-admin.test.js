const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const routes=fs.readFileSync("src/gateway/website-builder-routes.js","utf8");
const dispatch=fs.readFileSync("src/builder/website-builder-dispatch.js","utf8");
const nav=fs.readFileSync("src/admin/navigation.js","utf8");
test("Website publication moderation is protected by product-management capability",()=>{
 assert.match(routes,/website-builder-admin-publications[^]*admin:products:manage/);
 assert.match(routes,/website-builder-admin-publication-action[^]*admin:products:manage/);
 assert.match(dispatch,/website-builder-admin-publication-action/);
 assert.match(dispatch,/status="suspended"/);
 assert.match(dispatch,/status="published"/);
 assert.match(nav,/website-builder-admin-publications/);
});
