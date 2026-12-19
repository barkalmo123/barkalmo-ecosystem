import test from "node:test";
import assert from "node:assert/strict";
import {resolveStaticModulePath} from "../src/platform/static-module-paths.js";
import {isCentralModuleApiRoute} from "../src/platform/central-module-api-paths.js";
import {investorPlatformRoutes} from "../src/gateway/investor-platform-routes.js";
import {validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";

test("Investor Platform is served from its first-party built entry point",()=>{
 const route=resolveStaticModulePath("/digital/investor-platform/");
 assert.equal(route.kind,"entry");
 assert.equal(route.entryPath,"/digital/investor-platform/index.html");
});
test("Investor Platform API paths bypass legacy upstream proxy only when explicitly registered",()=>{
 const api=resolveStaticModulePath("/digital/investor-platform/api/investor/profile");
 assert.equal(api.kind,"api");
 assert.equal(api.targetPath,"/api/investor/profile");
 assert.equal(isCentralModuleApiRoute(api,"GET"),true);
 assert.equal(isCentralModuleApiRoute(api,"PUT"),true);
 const admin=resolveStaticModulePath("/digital/investor-platform/api/admin/investor/review");
 assert.equal(isCentralModuleApiRoute(admin,"PATCH"),true);
 assert.equal(isCentralModuleApiRoute(api,"DELETE"),true);
 const unknown=resolveStaticModulePath("/digital/investor-platform/api/legacy/auth");
 assert.equal(isCentralModuleApiRoute(unknown,"POST"),true);
});
test("Investor Platform routes require central identity for private workspaces and admin capability for review",()=>{
 const profile=investorPlatformRoutes.find(x=>x.id==="investor-profile");
 const publicList=investorPlatformRoutes.find(x=>x.id==="investor-public-opportunities");
 const admin=investorPlatformRoutes.find(x=>x.id==="investor-admin-review");
 assert.equal(profile.authenticationRequired,true);
 assert.deepEqual(profile.requiredCapabilities,[]);
 assert.equal(publicList.authenticationRequired,false);
 assert.deepEqual(publicList.requiredCapabilities,[]);
 assert.deepEqual(admin.requiredCapabilities,["admin:products:manage"]);
});
test("Investor Platform gateway routes are registered without ambiguous overlaps",()=>{
 assert.deepEqual(validateEcosystemRoutes(),[]);
});

test("investor loan routes are central, authenticated and Super Admin scoped",()=>{
 const account=investorPlatformRoutes.find(x=>x.id==="investor-loan-account");
 const requests=investorPlatformRoutes.find(x=>x.id==="investor-loan-requests");
 const policy=investorPlatformRoutes.find(x=>x.id==="investor-admin-loan-policy");
 const review=investorPlatformRoutes.find(x=>x.id==="investor-admin-loan-review");
 assert.equal(account.authenticationRequired,true);
 assert.deepEqual(requests.methods,["GET","POST"]);
 assert.deepEqual(policy.requiredCapabilities,["admin:products:manage"]);
 assert.deepEqual(review.requiredCapabilities,["admin:products:manage"]);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/loan-account"},"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/admin/investor/loan-policy"},"PUT"),true);
});

test("investor account progress is an authenticated central API route",()=>{
 const progress=investorPlatformRoutes.find(x=>x.id==="investor-account-progress");
 assert.equal(progress.authenticationRequired,true);
 assert.deepEqual(progress.methods,["GET"]);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/account-progress"},"GET"),true);
});

test("investor notification inbox is an authenticated central API route",()=>{
 const notifications=investorPlatformRoutes.find(x=>x.id==="investor-notifications");
 assert.equal(notifications.authenticationRequired,true);
 assert.deepEqual(notifications.methods,["GET","PATCH"]);
});

test("investor contribution evidence endpoints are authenticated and admin-reviewed",()=>{
 const user=investorPlatformRoutes.find(x=>x.id==="investor-contribution-evidence");
 const admin=investorPlatformRoutes.find(x=>x.id==="investor-admin-contribution-evidence");
 assert.deepEqual(user.methods,["GET","POST"]);
 assert.equal(user.authenticationRequired,true);
 assert.deepEqual(admin.methods,["GET","PATCH"]);
 assert.deepEqual(admin.requiredCapabilities,["admin:products:manage"]);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/contribution-evidence"},"POST"),true);
});


test("investor realized earnings history is private and read-only",()=>{
 const earnings=investorPlatformRoutes.find(x=>x.id==="investor-earnings");
 assert.ok(earnings);
 assert.equal(earnings.authenticationRequired,true);
 assert.deepEqual(earnings.methods,["GET"]);
 assert.deepEqual(earnings.requiredCapabilities,[]);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/earnings"},"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/earnings"},"GET"),true);
});

test("investor loan-agreement endpoints are authenticated and separately Super Admin scoped",()=>{
 const investor=investorPlatformRoutes.find(x=>x.id==="investor-loan-agreements");
 const admin=investorPlatformRoutes.find(x=>x.id==="investor-admin-loan-agreements");
 assert.deepEqual(investor.methods,["GET","PATCH"]);
 assert.equal(investor.authenticationRequired,true);
 assert.deepEqual(investor.requiredCapabilities,[]);
 assert.deepEqual(admin.methods,["GET","POST","PATCH"]);
 assert.equal(admin.authenticationRequired,true);
 assert.deepEqual(admin.requiredCapabilities,["admin:products:manage"]);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/loan-agreements"},"PATCH"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/admin/investor/loan-agreements"},"POST"),true);
});

test("formal loan-offer endpoints are authenticated and Super Admin scoped",()=>{
 const investor=investorPlatformRoutes.find(x=>x.id==="investor-loan-offers");
 const admin=investorPlatformRoutes.find(x=>x.id==="investor-admin-loan-offers");
 assert.deepEqual(investor.methods,["GET","PATCH"]);
 assert.equal(investor.authenticationRequired,true);
 assert.deepEqual(admin.methods,["GET","POST","PATCH"]);
 assert.deepEqual(admin.requiredCapabilities,["admin:products:manage"]);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/investor/loan-offers"},"PATCH"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",prefix:"/digital/investor-platform",targetPath:"/api/admin/investor/loan-offers"},"POST"),true);
});
