import test from "node:test";
import assert from "node:assert/strict";
import {createRecruitmentService} from "../src/careers/recruitment-service.js";
function setup({authorized=true}={}){
 const vacancies=[];const applications=[];const interviews=[];const assessments=[];const offers=[];const handoffs=[];const audits=[];
 const repo={
  createVacancy:async({vacancy})=>{const x={...vacancy,id:"v"+(vacancies.length+1)};vacancies.push(x);return x;},
  getVacancy:async({vacancyId,requisitionId})=>vacancies.find(x=>x.id===vacancyId||x.requisitionId===requisitionId)||null,
  listVacancies:async()=>vacancies.filter(x=>x.status==="published"),
  updateVacancy:async()=>null,
  createApplication:async({application})=>{const x={...application,id:"a"+(applications.length+1)};applications.push(x);return x;},
  getApplication:async({applicationId})=>applications.find(x=>x.id===applicationId)||null,
  getApplicationByApplicantAndVacancy:async({applicantId,vacancyId})=>applications.find(x=>x.applicantId===applicantId&&x.vacancyId===vacancyId)||null,
  listApplications:async()=>applications,
  updateApplication:async({applicationId,patch,expectedVersion})=>{const a=applications.find(x=>x.id===applicationId);if(!a||a.version!==expectedVersion)return null;Object.assign(a,patch,{version:a.version+1});return a;},
  createInterview:async({interview})=>{const x={...interview,id:"i"+(interviews.length+1)};interviews.push(x);return x;},
  listInterviews:async({applicationId})=>interviews.filter(x=>x.applicationId===applicationId),
  recordAssessment:async({assessment})=>{assessments.push(assessment);return assessment;},
  createOffer:async({offer})=>{const x={...offer,id:"o"+(offers.length+1)};offers.push(x);return x;},
  getOffer:async({offerId})=>offers.find(x=>x.id===offerId)||null,
  updateOffer:async({offerId,patch,expectedVersion})=>{const o=offers.find(x=>x.id===offerId);if(!o||o.version!==expectedVersion)return null;Object.assign(o,patch,{version:o.version+1});return o;},
  createHireHandoff:async({handoff})=>{const x={...handoff,id:"h"+(handoffs.length+1)};handoffs.push(x);return x;},
  getHireHandoff:async()=>null
 };
 const service=createRecruitmentService({repository:repo,workforceAdapter:{getApprovedRequisition:async()=>({status:"approved",title:"Analyst",departmentId:"d1",employmentType:"full_time"})},authorization:async()=>authorized,applicantIdentityResolver:async({actor})=>actor.accountId,audit:async e=>audits.push(e),clock:()=>new Date("2026-01-01T00:00:00Z")});
 return {service,vacancies,applications,interviews,offers,handoffs,audits};
}
test("publishes vacancy only when workforce requisition is approved",async()=>{const {service}=setup();const v=await service.publishVacancy({actor:{accountId:"hr"},positionId:"p1",requisitionId:"r1",description:"Role details",closingAt:"2026-02-01T00:00:00Z",reason:"Approved need"});assert.equal(v.status,"published");});
test("applicant can apply once and cannot duplicate same vacancy",async()=>{const {service}=setup();const v=await service.publishVacancy({actor:{accountId:"hr"},positionId:"p1",requisitionId:"r1",description:"Role details",closingAt:"2026-02-01T00:00:00Z",reason:"Approved need"});const args={actor:{accountId:"candidate"},vacancyId:v.id,profile:{fullName:"Applicant One",email:"person@example.com"}};const a=await service.apply(args);assert.equal(a.stage,"submitted");await assert.rejects(()=>service.apply(args),{code:"DUPLICATE_APPLICATION"});});
test("candidate cannot withdraw another person's application",async()=>{const {service}=setup();const v=await service.publishVacancy({actor:{accountId:"hr"},positionId:"p1",requisitionId:"r1",description:"Role details",closingAt:"2026-02-01T00:00:00Z",reason:"Approved need"});const a=await service.apply({actor:{accountId:"candidate"},vacancyId:v.id,profile:{fullName:"Applicant One",email:"person@example.com"}});await assert.rejects(()=>service.withdraw({actor:{accountId:"other"},applicationId:a.id,expectedVersion:1}),{code:"FORBIDDEN"});});
test("rejects invalid stage transitions",async()=>{const {service}=setup();const v=await service.publishVacancy({actor:{accountId:"hr"},positionId:"p1",requisitionId:"r1",description:"Role details",closingAt:"2026-02-01T00:00:00Z",reason:"Approved need"});const a=await service.apply({actor:{accountId:"candidate"},vacancyId:v.id,profile:{fullName:"Applicant One",email:"person@example.com"}});await assert.rejects(()=>service.moveStage({actor:{accountId:"hr"},applicationId:a.id,nextStage:"hired",expectedVersion:1,reason:"Skip"}),{code:"INVALID_STAGE_TRANSITION"});});
test("fails closed without recruitment authorization",async()=>{const {service}=setup({authorized:false});await assert.rejects(()=>service.listApplications({actor:{accountId:"unauthorized"}}),{code:"FORBIDDEN"});});
