import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeOnboardingService} from "../src/hr/employee-onboarding.js";
function setup({allowed=true,verified=true,scope={allDepartments:true}}={}){const cases=new Map(),employees=new Map(),tasks=new Map();let seq=0;const repo={
 async getByHandoffId({handoffId}){return [...cases.values()].find(x=>x.handoffId===handoffId)||null;},
 async createCase({case:c}){const x={id:"o"+(++seq),...c};cases.set(x.id,x);tasks.set(x.id,x.tasks);return x;},
 async getCase({onboardingId}){return cases.get(onboardingId)||null;},
 async updateCase({onboardingId,expectedVersion,patch}){const c=cases.get(onboardingId);if(!c||c.version!==expectedVersion)return null;const x={...c,...patch,version:c.version+1};cases.set(onboardingId,x);return x;},
 async listCases(){return [...cases.values()];},async createTask(){},async updateTask(){return {};},async listTasks({onboardingId}){return tasks.get(onboardingId)||[];},
 async createDocumentRecord(){return {id:"doc1"};},async listDocuments(){return [];},async createEquipmentAllocation(){return {id:"asset1"};},async listEquipment(){return [];},async updateEquipment(){return {id:"asset1"};}
 };const employeeRepo={async get({employeeId}){return employees.get(employeeId)||null;},async getByHireHandoff({handoffId}){return [...employees.values()].find(x=>x.hireHandoffId===handoffId)||null;},async create({employee}){const x={id:"e1",...employee};employees.set(x.id,x);return x;}};
 const received=[],completed=[],routed=[],activationRequests=[],uploads=[];const careersAdapter={async getVerifiedAcceptedHireHandoff(){return {status:"pending_hr_onboarding",applicationId:"a1",offerId:"of1",applicantId:"c1",positionId:"p1",departmentId:"d1",acceptedOffer:{status:"accepted"}};},async listPendingHireHandoffs(){return [{handoffId:"h1",departmentId:null,status:"awaiting_hr_routing"}];},async routeHireHandoff(input){routed.push(input);return {handoffId:input.handoffId,status:"pending_hr_onboarding"};},async markHireHandoffReceived({handoffId}){received.push(handoffId);},async markHireHandoffCompleted({handoffId,actorId}){completed.push({handoffId,actorId});}};const svc=createEmployeeOnboardingService({repository:repo,employeeRepository:employeeRepo,departmentRepository:{async get(){return {id:"30000000-0000-4000-8000-000000000003",status:"active"};},async list(){return [{id:"30000000-0000-4000-8000-000000000003",name:"Technology",code:"TECH",status:"active"}];}},careersAdapter,careersServiceActor:{accountId:"careers-hr-service"},identityAdapter:{async isVerifiedCandidate(){return verified;},async createActivationInvitation(input){activationRequests.push(input);return {invitationId:"invite1"};}},documentAdapter:{async getPrivateFile(){return {status:"scanned_clean",visibility:"private"};},async createUploadTicket(input){uploads.push(input);return {fileId:"c1/o1/file.pdf",uploadUrl:"https://storage.example/upload",method:"PUT"};}},authorization:async()=>allowed,audit:async()=>{},departmentScopeResolver:async()=>scope,clock:()=>new Date("2026-01-01T00:00:00Z")});return {svc,repo,employees,received,completed,routed,activationRequests,uploads,tasks};}
test("only verified accepted Careers handoff creates pending onboarding",async()=>{const {svc}=setup();const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Accepted offer"});assert.equal(c.status,"awaiting_hr_approval");assert.equal(c.employeeId,null);});
test("HR approval creates employee in onboarding state only",async()=>{const {svc,employees}=setup();const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Accepted offer"});const r=await svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-001",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-01"},reason:"Approved hire",expectedVersion:1});assert.equal(r.employee.status,"onboarding");assert.equal(employees.size,1);});
test("account activation is blocked until all tasks are done",async()=>{const {svc}=setup();const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Accepted offer"});await svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-001",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-01"},reason:"Approved hire",expectedVersion:1});await assert.rejects(()=>svc.requestAccountActivation({actor:{accountId:"it"},onboardingId:c.id,reason:"Activate"}),{code:"ONBOARDING_INCOMPLETE"});});
test("authorization fails closed",async()=>{const {svc}=setup({allowed:false});await assert.rejects(()=>svc.receiveAcceptedHire({actor:{accountId:"x"},handoffId:"h1",reason:"test"}),{code:"FORBIDDEN"});});

test("accepted-hire employee creation rejects caller-supplied sensitive or identity fields",async()=>{
 const {svc}=setup();const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h2",reason:"Accepted offer"});
 await assert.rejects(()=>svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-002",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-01",accountId:"untrusted",salaryMinor:100000},reason:"Approved hire",expectedVersion:1}),{code:"INVALID_EMPLOYMENT_DETAILS"});
});
test("accepted-hire employee creation validates employment type and real calendar date",async()=>{
 const {svc}=setup();const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h3",reason:"Accepted offer"});
 await assert.rejects(()=>svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-003",jobTitle:"Analyst",employmentType:"permanent",startDate:"2026-02-01"},reason:"Approved hire",expectedVersion:1}),{code:"INVALID_EMPLOYMENT_DETAILS"});
 await assert.rejects(()=>svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-003",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-30"},reason:"Approved hire",expectedVersion:1}),{code:"INVALID_EMPLOYMENT_DETAILS"});
});

test("department-scoped HR users cannot read onboarding outside their assigned departments",async()=>{
 const {svc}=setup({scope:{allDepartments:false,departmentIds:["other-department"]}});
 const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h4",reason:"Accepted offer"}).catch(error=>error);
 assert.equal(c.code,"FORBIDDEN");
});
test("onboarding list fails closed when trusted department scope is missing",async()=>{
 const {svc}=setup({scope:null});
 await assert.rejects(()=>svc.listOnboarding({actor:{accountId:"hr"}}),{code:"FORBIDDEN"});
});

test("HR receives only department-scoped accepted hire handoffs",async()=>{
 const {svc}=setup();
 const items=await svc.listAcceptedHireHandoffs({actor:{accountId:"hr"}});
 assert.deepEqual(items.map(x=>x.handoffId),["h1"]);
});
test("HR receipt acknowledgement is idempotently retried when onboarding case already exists",async()=>{
 const {svc,received}=setup();
 const first=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Offer accepted"});
 const second=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Retry receipt"});
 assert.equal(first.id,second.id);
 assert.deepEqual(received,["h1","h1"]);
});

test("HR employee creation synchronizes completed hire back to Careers",async()=>{
 const {svc,completed}=setup();
 const onboarding=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Accepted offer"});
 const result=await svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:onboarding.id,employment:{displayName:"Candidate",employeeNumber:"BK-099",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-01"},reason:"HR approval",expectedVersion:1});
 assert.equal(result.careersSyncStatus,"recorded");
 assert.deepEqual(completed,[{handoffId:"h1",actorId:"hr"}]);
});

test("HR routing requires an active department and writes the route through Careers",async()=>{
 const {svc,routed}=setup();
 const result=await svc.routeAcceptedHireHandoff({actor:{accountId:"hr"},handoffId:"h1",departmentId:"30000000-0000-4000-8000-000000000003",positionId:null,reason:"Department assigned"});
 assert.equal(result.status,"pending_hr_onboarding");
 assert.equal(routed[0].departmentId,"30000000-0000-4000-8000-000000000003");
});
test("HR onboarding users can see only active departments within their scope",async()=>{
 const {svc}=setup();
 const departments=await svc.listActiveDepartments({actor:{accountId:"hr"}});
 assert.deepEqual(departments.map(x=>x.code),["TECH"]);
});

test("completed onboarding invites the existing verified candidate to Employee workspace",async()=>{
 const {svc,repo,tasks,activationRequests}=setup();
 const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h1",reason:"Accepted offer"});
 await svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-088",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-01"},reason:"Approved hire",expectedVersion:1});
 const current=await repo.getCase({onboardingId:c.id});
 tasks.set(c.id,current.tasks.map(task=>({...task,status:"complete"})));
 const result=await svc.requestAccountActivation({actor:{accountId:"hr"},onboardingId:c.id,reason:"Mandatory induction completed"});
 assert.equal(result.accountProvisioning.status,"invitation_created");
 assert.equal(result.accountProvisioning.invitationId,"invite1");
 assert.equal(activationRequests[0].actor.accountId,"hr");
 assert.equal(activationRequests[0].candidateId,"c1");
});

test("HR document upload tickets require an approved onboarding case and use the candidate-owned path",async()=>{
 const {svc,uploads}=setup();
 const c=await svc.receiveAcceptedHire({actor:{accountId:"hr"},handoffId:"h-upload",reason:"Accepted offer"});
 await svc.approveAndCreateEmployee({actor:{accountId:"hr"},onboardingId:c.id,employment:{displayName:"Candidate",employeeNumber:"BK-UP-1",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-01"},reason:"Approved hire",expectedVersion:1});
 const ticket=await svc.createEmploymentDocumentUpload({actor:{accountId:"hr"},onboardingId:c.id,filename:"contract.pdf",contentType:"application/pdf",sizeBytes:1024,reason:"Employment contract"});
 assert.equal(ticket.method,"PUT");
 assert.equal(uploads[0].ownerId,"c1");
 assert.equal(uploads[0].onboardingId,c.id);
});
