import test from "node:test";
import assert from "node:assert/strict";
import {createWorkforcePlanning} from "../src/hr/workforce-planning.js";
function setup({allowed=true,careers=true}={}){const positions=[];const links=[];const budgets=[];const audits=[];const repository={
 createPosition:async({position})=>{const x={...position,id:"pos"+(positions.length+1)};positions.push(x);return x;},
 getPosition:async({positionId})=>positions.find(x=>x.id===positionId)||null,
 listPositions:async()=>positions.filter(x=>x.status==="active"),
 updatePosition:async({positionId,patch,expectedVersion})=>{const p=positions.find(x=>x.id===positionId);if(!p||p.version!==expectedVersion)return null;Object.assign(p,patch,{version:p.version+1});return p;},
 createBudget:async({budget})=>{const x={...budget,id:"b1"};budgets.push(x);return x;},getBudget:async()=>budgets[0],listBudgets:async()=>budgets,
 createRequisitionLink:async x=>{const l={...x,id:"r1"};links.push(l);return l;},getRequisitionLink:async({idempotencyKey,positionId})=>links.find(x=>x.idempotencyKey===idempotencyKey||x.positionId===positionId)||null,
 listOpenRequisitions:async()=>links.filter(x=>x.status!=="closed")
 };
 const service=createWorkforcePlanning({repository,departmentRepository:{get:async()=>({status:"active"})},employeeRepository:{listActiveByDepartments:async()=>[]},authorization:async()=>allowed,scopeResolver:async()=>({allDepartments:true,departmentIds:[]}),audit:async e=>audits.push(e),careersAdapter:careers?{createDraft:async x=>({id:"career1",...x}),approveDraft:async()=>({status:"approved"})}:null,clock:()=>new Date("2026-01-01T00:00:00Z")});
 return {service,positions,links,budgets,audits};
}
test("creates approved position records with validated department",async()=>{const {service}=setup();const p=await service.createPosition({actor:{accountId:"hr"},position:{code:"ENG01",title:"Engineer",departmentId:"d1",employmentType:"full_time",approvedHeadcount:2},reason:"Annual plan"});assert.equal(p.approvedHeadcount,2);});
test("rejects self reporting and hierarchy cycles",async()=>{const {service,positions}=setup();const p=await service.createPosition({actor:{accountId:"hr"},position:{code:"ENG01",title:"Engineer",departmentId:"d1",employmentType:"full_time",approvedHeadcount:1},reason:"Plan"});await assert.rejects(()=>service.updatePosition({actor:{accountId:"hr"},positionId:p.id,patch:{reportsToPositionId:p.id},expectedVersion:1,reason:"Cycle"}),{code:"HIERARCHY_CYCLE"});});
test("hides compensation envelope without budget capability",async()=>{const {service}=setup();await service.createBudget({actor:{accountId:"hr"},budget:{departmentId:"d1",period:"2026-01",headcountLimit:5,currency:"KES",compensationEnvelopeMinor:50000000},reason:"Budget"});const [safe]=await service.listBudgets({actor:{accountId:"hr"}});assert.equal("compensationEnvelopeMinor" in safe,false);});
test("creates Careers draft only for an uncovered approved vacancy",async()=>{const {service}=setup();const p=await service.createPosition({actor:{accountId:"hr"},position:{code:"ENG01",title:"Engineer",departmentId:"d1",employmentType:"full_time",approvedHeadcount:1},reason:"Plan"});const link=await service.suggestRequisition({actor:{accountId:"hr"},positionId:p.id,reason:"Capacity gap"});assert.equal(link.status,"draft_pending_hr_approval");});
test("fails closed without authorization",async()=>{const {service}=setup({allowed:false});await assert.rejects(()=>service.listPositions({actor:{accountId:"x"}}),{code:"FORBIDDEN"});});

test("bulk Careers requisitions are idempotent",async()=>{const {service,links}=setup();await service.createPosition({actor:{accountId:"hr"},position:{code:"ENG01",title:"Engineer",departmentId:"d1",employmentType:"full_time",approvedHeadcount:1},reason:"Plan"});const first=await service.suggestAllRequisitions({actor:{accountId:"hr"},reason:"Annual recruitment plan"});const second=await service.suggestAllRequisitions({actor:{accountId:"hr"},reason:"Annual recruitment plan"});assert.equal(first.counts.created,1);assert.equal(second.counts.existing,1);assert.equal(links.length,1);});
