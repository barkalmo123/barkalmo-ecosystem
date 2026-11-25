import test from "node:test";
import assert from "node:assert/strict";
import {createDepartmentOperations} from "../src/hr/department-operations.js";
function setup({permissions=["hr:departments:read","hr:departments:manage"]}={}){
 const rows=new Map(),calls=[];let seq=0;
 const departmentRepository={
  async create({department}){const row={...department,id:"dep_"+(++seq)};rows.set(row.id,row);return row;},
  async get({departmentId,code}){return departmentId?rows.get(departmentId)||null:[...rows.values()].find(x=>x.code===code)||null;},
  async list({includeArchived}){return [...rows.values()].filter(x=>includeArchived||x.status==="active");},
  async update({departmentId,patch,expectedVersion}){const old=rows.get(departmentId);if(!old||old.version!==expectedVersion)return null;const next={...old,...patch,version:old.version+1};rows.set(departmentId,next);return next;},
  async archive({departmentId,expectedVersion,archivedAt,archivedBy}){const old=rows.get(departmentId);if(!old||old.version!==expectedVersion)return null;const next={...old,status:"archived",archivedAt,archivedBy,version:old.version+1};rows.set(departmentId,next);return next;}
 };
 const service=createDepartmentOperations({departmentRepository,authorization:async({permission})=>permissions.includes(permission),audit:async e=>calls.push(e),clock:()=>new Date("2026-11-25T00:00:00Z")});
 return {service,rows,calls};
}
const actor={accountId:"hr_admin"};
test("create normalizes department code and writes audit",async()=>{const {service,calls}=setup();const d=await service.create({actor,department:{name:"Technology",code:" tech ",description:"Engineering"},reason:"Structure approved"});assert.equal(d.code,"TECH");assert.equal(d.status,"active");assert.equal(calls[0].action,"hr.department_created");});
test("duplicate department code is rejected",async()=>{const {service}=setup();await service.create({actor,department:{name:"Technology",code:"TECH"},reason:"Create"});await assert.rejects(()=>service.create({actor,department:{name:"Tech",code:"tech"},reason:"Duplicate"}),e=>e.code==="DEPARTMENT_CODE_EXISTS");});
test("updates require version and reason",async()=>{const {service}=setup();const d=await service.create({actor,department:{name:"Technology",code:"TECH"},reason:"Create"});const updated=await service.update({actor,departmentId:d.id,patch:{name:"Engineering"},reason:"Rename",expectedVersion:1});assert.equal(updated.version,2);assert.equal(updated.name,"Engineering");});
test("stale update returns null",async()=>{const {service}=setup();const d=await service.create({actor,department:{name:"Technology",code:"TECH"},reason:"Create"});assert.equal(await service.update({actor,departmentId:d.id,patch:{name:"Engineering"},reason:"Rename",expectedVersion:9}),null);});
test("archive is soft and requires version/reason",async()=>{const {service}=setup();const d=await service.create({actor,department:{name:"Technology",code:"TECH"},reason:"Create"});const archived=await service.archive({actor,departmentId:d.id,reason:"Department closed",expectedVersion:1});assert.equal(archived.status,"archived");assert.equal((await service.list({actor})).length,0);assert.equal((await service.list({actor,includeArchived:true})).length,1);});
test("permission denial blocks management",async()=>{const {service}=setup({permissions:["hr:departments:read"]});await assert.rejects(()=>service.create({actor,department:{name:"Technology",code:"TECH"},reason:"Create"}),e=>e.code==="FORBIDDEN");});
test("audit failure fails closed",async()=>{const repository={create:async()=>({id:"dep1"}),get:async()=>null,list:async()=>[],update:async()=>null,archive:async()=>null};const service=createDepartmentOperations({departmentRepository:repository,authorization:async()=>true,audit:async()=>{throw new Error("audit down");}});await assert.rejects(()=>service.create({actor,department:{name:"Technology",code:"TECH"},reason:"Create"}));});
