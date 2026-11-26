import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresEmployeeOnboardingRepository} from "../src/hr/postgres-onboarding-repository.js";

function setup(){
 const calls=[];
 const row={id:"onb-1",handoff_id:"handoff-1",application_id:"app-1",offer_id:"offer-1",candidate_id:"candidate-1",position_id:"position-1",department_id:"dep-1",status:"onboarding",employee_id:"emp-1",tasks:[{key:"personal_details",status:"pending"}],account_provisioning:{status:"not_requested"},version:2,created_at:new Date("2026-11-26T00:00:00Z")};
 const doc={id:"doc-1",onboarding_id:"onb-1",file_id:"private-file-1",document_type:"contract",visibility:"restricted_hr",uploaded_by:"actor-1",uploaded_at:new Date("2026-11-26T00:00:00Z")};
 const equipment={id:"asset-1",onboarding_id:"onb-1",employee_id:"emp-1",asset_id:"laptop-1",condition_at_handover:"new",status:"allocated",handed_over_at:new Date("2026-11-26T00:00:00Z")};
 const pool={async query(sql,values){calls.push({sql,values});if(sql.includes("returning *")&&sql.includes("onboarding_documents"))return {rows:[doc]};if(sql.includes("returning *")&&sql.includes("onboarding_equipment"))return {rows:[equipment]};if((sql.includes("returning *")||sql.includes("returning c.*"))&&sql.includes("onboarding_cases"))return {rows:[row]};if(sql.includes("select * from hr_private.onboarding_cases"))return {rows:[row]};if(sql.includes("select * from hr_private.onboarding_documents"))return {rows:[doc]};if(sql.includes("select * from hr_private.onboarding_equipment"))return {rows:[equipment]};return {rows:[]};}};
 return {repository:createPostgresEmployeeOnboardingRepository({pool,idFactory:()=>"new-uuid",clock:()=>"2026-11-26T00:00:00.000Z"}),calls};
}
test("onboarding repository implements every required persistence method",()=>{
 const {repository}=setup();
 for(const name of ["getByHandoffId","createCase","getCase","updateCase","listCases","createTask","updateTask","listTasks","createDocumentRecord","listDocuments","createEquipmentAllocation","listEquipment","updateEquipment"])assert.equal(typeof repository[name],"function",name);
});
test("onboarding handoff reads and case lists map private HR records",async()=>{
 const {repository,calls}=setup();
 const record=await repository.getByHandoffId({handoffId:"handoff-1"});
 assert.equal(record.candidateId,"candidate-1");
 assert.equal(record.employeeId,"emp-1");
 assert.deepEqual(record.tasks,[{key:"personal_details",status:"pending"}]);
 assert.equal("documents" in record,false);
 const rows=await repository.listCases({limit:10,departmentIds:["dep-1"],excludePrivateDocuments:true});
 assert.equal(rows.length,1);
 assert.match(calls.at(-1).sql,/department_id=any\(\$2::uuid\[\]\)/);assert.deepEqual(calls.at(-1).values,[10,["dep-1"]]);
});
test("case updates use an atomic expected-version predicate and only approved fields",async()=>{
 const {repository,calls}=setup();
 const saved=await repository.updateCase({onboardingId:"onb-1",expectedVersion:1,patch:{status:"onboarding",employeeId:"emp-1"}});
 assert.equal(saved.version,2);
 assert.match(calls.at(-1).sql,/where id=\$1::uuid and version=\$2 returning/);
 await assert.rejects(()=>repository.updateCase({onboardingId:"onb-1",expectedVersion:1,patch:{salaryMinor:500}}),/Unsupported onboarding case patch/);
});
test("task updates compare the case version and list task state from the case record",async()=>{
 const {repository,calls}=setup();
 const saved=await repository.updateTask({onboardingId:"onb-1",taskKey:"personal_details",patch:{status:"complete"},expectedVersion:1});
 assert.equal(saved.key,"personal_details");assert.equal(saved.status,"pending");
 assert.match(calls.at(-1).sql,/c\.version=\$2/);
 assert.deepEqual(await repository.listTasks({onboardingId:"onb-1"}),[{key:"personal_details",status:"pending"}]);
});
test("document and equipment records store private references and custody history",async()=>{
 const {repository,calls}=setup();
 const document=await repository.createDocumentRecord({onboardingId:"onb-1",document:{fileId:"private-file-1",type:"contract",visibility:"restricted_hr",uploadedBy:"actor-1"}});
 assert.equal(document.visibility,"restricted_hr");
 const allocation=await repository.createEquipmentAllocation({onboardingId:"onb-1",employeeId:"emp-1",allocation:{assetId:"laptop-1",conditionAtHandover:"new",handedOverBy:"actor-1"}});
 assert.equal(allocation.status,"allocated");
 const returned=await repository.updateEquipment({onboardingId:"onb-1",allocationId:"asset-1",patch:{status:"returned",conditionAtReturn:"good",returnedBy:"actor-1",returnedAt:"2026-11-26T00:00:00Z",returnReason:"Exit clearance"}});
 assert.equal(returned.assetId,"laptop-1");
 assert.match(calls.at(-1).sql,/status='allocated'/);
});
