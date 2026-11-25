import test from "node:test";
import assert from "node:assert/strict";
import {hrDepartmentRoutes} from "../src/gateway/hr-department-routes.js";
import {validateGatewayRoutes} from "../src/gateway/route-policy.js";
import {validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";
test("department routes have unique ids, scoped capabilities and valid route shapes",()=>{
 assert.deepEqual(validateGatewayRoutes(hrDepartmentRoutes),[]);
 assert.equal(hrDepartmentRoutes.length,4);
 assert.ok(hrDepartmentRoutes.every(r=>r.authenticationRequired&&r.productId==="hr"));
 assert.deepEqual(validateEcosystemRoutes(),[]);
});
