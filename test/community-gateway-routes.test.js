import test from "node:test";
import assert from "node:assert/strict";
import {isCentralModuleApiRoute} from "../src/platform/central-module-api-paths.js";
import {ecosystemRoutes,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";

test("Community profile endpoint is routed to the central API gateway",()=>{
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/me"},"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/me"},"POST"),false);
});
test("Community central session route is authenticated and uniquely registered",()=>{
 const route=ecosystemRoutes.find(x=>x.id==="community-central-session");
 assert.ok(route);
 assert.equal(route.authenticationRequired,true);
 assert.deepEqual(route.methods,["GET"]);
 assert.deepEqual(validateEcosystemRoutes(),[]);
});
