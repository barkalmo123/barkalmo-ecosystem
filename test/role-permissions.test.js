import test from "node:test";
import assert from "node:assert/strict";
import {createRolePermissionsService} from "../src/admin/role-permissions-service.js";
const actorId="11111111-1111-4111-8111-111111111111",targetId="22222222-2222-4222-8222-222222222222",roleId="33333333-3333-4333-8333-333333333333",assignmentId="44444444-4444-4444-8444-444444444444";
const rootCaps=["admin:permissions:manage","admin:permissions:global","admin:permissions:supermanage","hr:employees:read","team:collaboration:use"];
function fixture({caps=rootCaps,scope={allDepartments:true,departmentIds:[]},targetExists=true,assignment={id:assignmentId,account_id:targetId,role_id:roleId,role_key:"department-reader",scope:"department",department_id:"dept-1",capabilities:["hr:employees:read"]},rootCount=2}={}){
 const calls=[];const role={id:roleId,key:"department-reader",name:"Department Reader",description:"",scope:"department",departmentId:"dept-1",systemManaged:false,version:1,capabilities:["hr:employees:read"]};
 const repository={listRoles:async()=>[role],listAssignments:async()=>[],getCapabilities:async keys=>keys.map(capability_key=>({capability_key,assignable:true})),transaction:async fn=>fn({
  createRole:async({role:r})=>(calls.push(["createRole",r]),{...r,id:roleId,version:1,systemManaged:false}),
  updateRole:async()=>role,getRole:async()=>role,
  appendAudit:async e=>calls.push(["audit",e]),
  assignRole:async e=>(calls.push(["assign",e]),{id:assignmentId,...e}),
  getAssignment:async()=>assignment,
  countActiveSuperAdmins:async()=>rootCount,
  revokeAssignment:async()=>({id:assignmentId})
 })};
 const service=createRolePermissionsService({repository,resolveAccess:async()=>({capabilities:caps}),resolveDepartmentScope:async()=>scope,verifyTargetAccount:async()=>targetExists});
 return {service,calls};
}
const why="Approved operational access change";
test("creates a department-scoped role and appends an audit record in the same transaction",async()=>{const {service,calls}=fixture();const role=await service.createRole({actor:{accountId:actorId},role:{key:"department-reader",name:"Department Reader",scope:"department",departmentId:"dept-1",capabilities:["hr:employees:read"]},reason:why});assert.equal(role.id,roleId);assert.equal(calls.filter(x=>x[0]==="audit").length,1);assert.equal(calls[0][1].createdBy,actorId);});
test("department administrator cannot create a global role",async()=>{const {service}=fixture({caps:["admin:permissions:manage","hr:employees:read"],scope:{allDepartments:false,departmentIds:["dept-1"]}});await assert.rejects(service.createRole({actor:{accountId:actorId},role:{key:"global-reader",name:"Global Reader",scope:"global",departmentId:null,capabilities:["hr:employees:read"]},reason:why}),{code:"FORBIDDEN"});});
test("administrator cannot grant a capability they do not hold",async()=>{const {service}=fixture({caps:["admin:permissions:manage","hr:employees:read"],scope:{allDepartments:false,departmentIds:["dept-1"]}});await assert.rejects(service.createRole({actor:{accountId:actorId},role:{key:"department-reader",name:"Department Reader",scope:"department",departmentId:"dept-1",capabilities:["team:collaboration:use"]},reason:why}),{code:"FORBIDDEN"});});
test("root administrator can delegate a catalogued product capability they do not personally use",async()=>{const {service}=fixture();const created=await service.createRole({actor:{accountId:actorId},role:{key:"candidate-role",name:"Candidate",scope:"global",departmentId:null,capabilities:["careers:candidate:workspace"]},reason:why});assert.equal(created.key,"candidate-role");});\ntest("root and global authority capabilities cannot be delegated",async()=>{const {service}=fixture();await assert.rejects(service.createRole({actor:{accountId:actorId},role:{key:"delegated-root",name:"Delegated Root",scope:"global",departmentId:null,capabilities:["admin:permissions:supermanage"]},reason:why}),{code:"FORBIDDEN"});});
test("self assignment is blocked",async()=>{const {service}=fixture();await assert.rejects(service.assignRole({actor:{accountId:actorId},targetAccountId:actorId,roleId,departmentId:"dept-1",reason:why}),{code:"SELF_ASSIGNMENT_BLOCKED"});});
test("assignment requires a real identity-provider account",async()=>{const {service}=fixture({targetExists:false});await assert.rejects(service.assignRole({actor:{accountId:actorId},targetAccountId:targetId,roleId,departmentId:"dept-1",reason:why}),{code:"ACCOUNT_NOT_FOUND"});});
test("last root administrator cannot be revoked",async()=>{const rootAssignment={...fixture().calls,};const {service}=fixture({assignment:{id:assignmentId,account_id:targetId,role_id:roleId,role_key:"super-admin",scope:"global",department_id:null,capabilities:["admin:permissions:supermanage"]},rootCount:1});await assert.rejects(service.revokeAssignment({actor:{accountId:actorId},assignmentId,reason:why}),{code:"LAST_SUPER_ADMIN"});});
test("department manager cannot revoke another department assignment",async()=>{const {service}=fixture({caps:["admin:permissions:manage","hr:employees:read"],scope:{allDepartments:false,departmentIds:["dept-1"]},assignment:{id:assignmentId,account_id:targetId,role_id:roleId,role_key:"dept-2",scope:"department",department_id:"dept-2",capabilities:["hr:employees:read"]}});await assert.rejects(service.revokeAssignment({actor:{accountId:actorId},assignmentId,reason:why}),{code:"FORBIDDEN"});});
