import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresHrRepositories} from "../src/hr/postgres-repositories.js";

function setup(){
 const calls=[];
 const rows={department:{id:"dep-1",name:"Technology",code:"TECH",description:"",status:"active",version:1,created_at:new Date("2026-01-01T00:00:00Z"),created_by:"actor-1"},employee:{id:"emp-1",display_name:"Test User",department_id:"dep-1",job_title:"Engineer",employment_type:"full_time",status:"onboarding",version:1,created_at:new Date("2026-01-01T00:00:00Z"),created_by:"actor-1"}};
 const pool={async query(sql,values){calls.push({sql,values});if(sql.includes("from hr_private.departments")&&sql.includes("where"))return {rows:[rows.department]};if(sql.includes("insert into hr_private.departments"))return {rows:[rows.department]};if(sql.includes("insert into hr_private.employees"))return {rows:[rows.employee]};if(sql.includes("from hr_private.employees")&&sql.includes("where id="))return {rows:[rows.employee]};if(sql.includes("from hr_private.employees")&&sql.includes("where account_id="))return {rows:[]};if(sql.includes("from hr_private.employees")&&sql.includes("order by"))return {rows:[rows.employee]};if(sql.includes("update hr_private.employees"))return {rows:[rows.employee]};if(sql.includes("update hr_private.departments"))return {rows:[rows.department]};return {rows:[],rowCount:1};}};
 return {repos:createPostgresHrRepositories({pool,idFactory:()=>"new-id",clock:()=>"2026-11-26T00:00:00.000Z"}),calls};
}
test("HR PostgreSQL repositories expose the employee and department contract",async()=>{
 const {repos}=setup();
 for(const [object,methods] of Object.entries({employeeRepository:["create","get","list","updateLifecycle","transferDepartment","getByAccountId","linkAccount"],departmentRepository:["create","get","list","update","archive"],auditRepository:["append"]}))for(const method of methods)assert.equal(typeof repos[object]?.[method],"function");
 assert.equal(Object.isFrozen(repos),true);
});
test("employee list applies department scope in SQL before limit",async()=>{
 const {repos,calls}=setup();
 await repos.employeeRepository.list({limit:10,departmentIds:["dep-1"]});
 const call=calls.at(-1);
 assert.match(call.sql,/department_id=any\(\$3::uuid\[\]\)/);
 assert.deepEqual(call.values,[10,null,["dep-1"]]);
});
test("employee lifecycle and transfer updates use optimistic version checks",async()=>{
 const {repos,calls}=setup();
 await repos.employeeRepository.updateLifecycle({employeeId:"emp-1",expectedVersion:3,patch:{status:"active",effectiveAt:"2026-11-26T00:00:00.000Z",statusReason:"Activated",updatedAt:"2026-11-26T00:00:00.000Z"}});
 await repos.employeeRepository.transferDepartment({employeeId:"emp-1",departmentId:"dep-2",expectedVersion:4,reason:"Reorg",updatedAt:"2026-11-26T00:00:00.000Z",updatedBy:"actor-1"});
 assert.match(calls.at(-2).sql,/where id=\$1::uuid and version=\$2/);
 assert.match(calls.at(-1).sql,/where id=\$1::uuid and version=\$2/);
});
test("audit append writes durable events to the product database",async()=>{
 const {repos,calls}=setup();
 await repos.auditRepository.append({actorId:"actor-1",action:"employee.created",targetId:"emp-1",reason:"Approved hire",occurredAt:"2026-11-26T00:00:00.000Z"});
 assert.match(calls.at(-1).sql,/insert into hr_private.audit_events/);
});
