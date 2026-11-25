import test from "node:test";
import assert from "node:assert/strict";
import {createCandidateWorkspaceService} from "../src/careers/candidate-workspace-service.js";
function setup(){
 const calls=[];
 const profileService={async getMyProfile(){return {profile:{personal:{fullName:"Candidate One",email:"one@example.test"},education:["BSc"],skills:["SQL"]},version:3};},async updateMyProfile(x){calls.push(["update",x]);return {version:4,...x};},async assessMyVacancies(){return [{vacancyId:"v1",percentage:80,eligible:true}];}};
 const recruitmentService={async listPublicVacancies(){return [{id:"v1",title:"Analyst",status:"published",closingAt:"2026-12-01"}];},async apply(x){calls.push(["apply",x]);return {id:"a1",stage:"submitted"};},async withdraw(x){calls.push(["withdraw",x]);return {id:x.applicationId,stage:"withdrawn"};}};
 const applicationRepository={async listApplicationsByApplicant(x){calls.push(["list",x]);return [{id:"a1",title:"Analyst",stage:"screening"}];}};
 return {service:createCandidateWorkspaceService({profileService,recruitmentService,applicationRepository}),calls};
}
test("workspace combines candidate-owned profile, applicant-scoped applications and public vacancies",async()=>{const {service}=setup();const w=await service.getWorkspace({actor:{accountId:"candidate"}});assert.equal(w.profileVersion,3);assert.equal(w.readiness.readyForApplications,false);assert.equal(w.applications[0].stage,"screening");assert.equal(w.openVacancies[0].id,"v1");});
test("profile update delegates optimistic version check to Careers profile service",async()=>{const {service,calls}=setup();await service.updateProfile({actor:{accountId:"candidate"},patch:{skills:["SQL","Python"]},expectedVersion:3});assert.equal(calls[0][0],"update");});
test("application submission and withdrawal delegate to recruitment authorization and ownership controls",async()=>{const {service,calls}=setup();await service.apply({actor:{accountId:"candidate"},vacancyId:"v1",answers:{availability:"Immediate"}});await service.withdraw({actor:{accountId:"candidate"},applicationId:"a1",expectedVersion:1});assert.deepEqual(calls.map(x=>x[0]),["apply","withdraw"]);});
test("applicant-scoped reader is mandatory; no unscoped application listing fallback",()=>{assert.throws(()=>createCandidateWorkspaceService({profileService:{},recruitmentService:{},applicationRepository:{listApplications:async()=>[]}}),/applicant-scoped/);});
