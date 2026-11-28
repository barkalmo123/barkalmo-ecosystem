import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const bridge=fs.readFileSync("src/lms-school/admin-bridge-dispatch.js","utf8");
const routes=fs.readFileSync("src/gateway/lms-school-admin-routes.js","utf8");
const ecosystem=fs.readFileSync("src/gateway/ecosystem-routes.js","utf8");
const adapters=fs.readFileSync("src/platform/adapters.js","utf8");
const tenant=fs.readFileSync("products/lms-school/source/tenant-management.cjs","utf8");
const server=fs.readFileSync("products/lms-school/source/server.js","utf8");
const nav=fs.readFileSync("src/admin/navigation.js","utf8");
const adminUi=fs.readFileSync("src/lms-school/admin.js","utf8");
const billingDispatch=fs.readFileSync("src/lms-school/account-billing-dispatch.js","utf8");
const billingRoutes=fs.readFileSync("src/gateway/lms-school-billing-routes.js","utf8");
const adminNavigation=fs.readFileSync("src/admin/navigation.js","utf8");
test("Central LMS administration routes require product-management capability",()=>{
 assert.match(routes,/authenticationRequired:true/);assert.match(routes,/admin:products:manage/);assert.match(routes,/lms-school-admin-users/);assert.match(routes,/lms-school-admin-user-approve/);
 assert.match(ecosystem,/lms-school-admin-directory":"lmsSchoolAdmin"/);
 assert.match(adapters,/createLmsSchoolAdminDispatch/);
 assert.match(routes,/lms-school-admin-account-link/);
 assert.match(ecosystem,/lms-school-admin-account-link":"lmsSchoolAdmin"/);
 assert.match(bridge,/identity_private\.accounts/);
 assert.match(bridge,/lms-school-admin-account-link/);
 assert.match(adminUi,/lms-school-account-links/);
 assert.doesNotMatch(adminUi,/lms-school-plans/);
 assert.match(billingRoutes,/admin:billing:manage/);
 assert.match(ecosystem,/lms-school-billing-subscriptions":"lmsSchoolBilling"/);
 assert.match(billingDispatch,/lms_school_account_subscriptions/);
 assert.match(adminNavigation,/lms-school-billing-plans/);
 assert.match(nav,/lms-school-admin-directory/);assert.match(nav,/lms-school-admin-user-approve/);
});
test("LMS internal admin bridge validates a shared secret and a UUID actor",()=>{
 assert.match(tenant,/constantTimeStringEqual/);assert.match(tenant,/x-barkalmo-lms-bridge-secret/);
 assert.match(tenant,/x-barkalmo-actor-id/);assert.match(server,/BARKALMO_LMS_ADMIN_BRIDGE_SECRET/);
});
test("Central bridge fails closed when not configured and forwards no browser service key",()=>{
 assert.match(bridge,/BARKALMO_LMS_ADMIN_URL/);assert.match(bridge,/BARKALMO_LMS_ADMIN_BRIDGE_SECRET/);
 assert.match(bridge,/LMS_ADMIN_BRIDGE_NOT_CONFIGURED/);assert.doesNotMatch(bridge,/SUPABASE_SERVICE_ROLE_KEY/);
});
