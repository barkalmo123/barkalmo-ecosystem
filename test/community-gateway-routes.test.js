import test from "node:test";
import assert from "node:assert/strict";
import {isCentralModuleApiRoute} from "../src/platform/central-module-api-paths.js";
import {ecosystemRoutes,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";

test("Community session and linking endpoints are routed to the central API gateway",()=>{
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/me"},"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/link"},"POST"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/link"},"GET"),false);
});
test("Community central routes are authenticated and uniquely registered",()=>{
 const session=ecosystemRoutes.find(x=>x.id==="community-central-session");
 const link=ecosystemRoutes.find(x=>x.id==="community-central-link");
 assert.ok(session);assert.ok(link);
 assert.equal(session.authenticationRequired,true);
 assert.deepEqual(session.methods,["GET"]);
 assert.equal(link.authenticationRequired,true);
 assert.deepEqual(link.methods,["POST"]);
 assert.deepEqual(validateEcosystemRoutes(),[]);
});
