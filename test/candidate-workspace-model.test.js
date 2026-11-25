import test from "node:test";
import assert from "node:assert/strict";
import {getCandidateProfileReadiness,projectCandidateWorkspace,validateCandidateProfilePatch} from "../src/careers/candidate-workspace-model.js";
test("required candidate sections determine application readiness",()=>{
 const empty=getCandidateProfileReadiness({});
 assert.equal(empty.readyForApplications,false);
 const ready=getCandidateProfileReadiness({personal:{fullName:"A Candidate",email:"a@example.test"},education:["Degree"],professional:{summary:"Analyst"},experience:["Role"],skills:["SQL"]});
 assert.equal(ready.readyForApplications,true);
 assert.equal(ready.requiredCompleted,5);
});
test("hobbies remain optional and contribute only to profile completeness",()=>{
 const a=getCandidateProfileReadiness({personal:{fullName:"A",email:"a@example.test"},education:["Degree"],professional:"Analyst",experience:["Role"],skills:["SQL"]});
 const b=getCandidateProfileReadiness({personal:{fullName:"A",email:"a@example.test"},education:["Degree"],professional:"Analyst",experience:["Role"],skills:["SQL"],hobbies:["Chess"]});
 assert.equal(a.readyForApplications,true);assert.equal(b.readyForApplications,true);assert.ok(b.percentage>a.percentage);
});
test("workspace projection excludes raw private match and application payloads",()=>{
 const view=projectCandidateWorkspace({applications:[{id:"app-1",title:"Analyst",stage:"screening",profileSnapshot:{nationalId:"secret"}}],matches:[{vacancyId:"v1",percentage:78,eligible:true,missingMandatory:[],internalReviewerNotes:"private"}]});
 assert.equal(view.applications[0].profileSnapshot,undefined);assert.equal(view.matches[0].internalReviewerNotes,undefined);assert.equal(view.matches[0].percentage,78);
});
test("patch validator blocks unsupported fields and malformed email",()=>{
 assert.equal(validateCandidateProfilePatch({salaryHistory:[]}).code,"UNSUPPORTED_SECTION");
 assert.equal(validateCandidateProfilePatch({personal:{email:"bad"}}).code,"INVALID_EMAIL");
 assert.equal(validateCandidateProfilePatch({skills:["SQL"]}).valid,true);
});
