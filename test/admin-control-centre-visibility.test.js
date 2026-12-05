import test from "node:test";
import assert from "node:assert/strict";
import {createWorkspaceBootstrapService} from "../src/admin/workspace-bootstrap-service.js";

const scope={allDepartments:false,departmentIds:[]};
function serviceFor(access){
 return createWorkspaceBootstrapService({
  resolveAccess:async()=>access,
  resolveDepartmentScope:async()=>scope
 });
}
const actor={accountId:"account-user-001"};
const hasOverview=result=>result.navigation.flatMap(group=>group.items).some(item=>item.id==="overview"||item.href==="/admin-dashboard.html");

test("delegated HR administrators receive only their assigned workspace links, never Control Centre overview",async()=>{
 const service=serviceFor({roles:[{key:"hr-manager"}],capabilities:["hr:employees:read"]});
 const result=await service.getBootstrap({actor});
 assert.equal(hasOverview(result),false);
 assert.ok(result.navigation.flatMap(group=>group.items).some(item=>item.href==="/admin-employees.html"));
 assert.deepEqual(result.administratorDirectory,[]);
});

test("ordinary users without administrator capabilities cannot load administrator navigation",async()=>{
 const service=serviceFor({roles:[{key:"customer"}],capabilities:["commerce:customer:workspace"]});
 await assert.rejects(()=>service.getBootstrap({actor}),error=>error.code==="FORBIDDEN");
});

test("only an active super-admin grant with dashboard capability receives Control Centre overview",async()=>{
 const service=serviceFor({roles:[{key:"super-admin"}],capabilities:["admin:dashboard:read","admin:accounts:read"]});
 const result=await service.getBootstrap({actor});
 assert.equal(hasOverview(result),true);
 assert.ok(result.administratorDirectory.length>0);
});

test("a super-admin role without dashboard capability does not receive Control Centre overview",async()=>{
 const service=serviceFor({roles:[{key:"super-admin"}],capabilities:["admin:accounts:read"]});
 const result=await service.getBootstrap({actor});
 assert.equal(hasOverview(result),false);
});
