/** Candidate workspace orchestration over the existing Careers-owned profile and recruitment services. */
import {projectCandidateWorkspace} from "./candidate-workspace-model.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
export function createCandidateWorkspaceService({profileService,recruitmentService,applicationRepository}={}){
 if(!profileService||!recruitmentService||!applicationRepository||typeof applicationRepository.listApplicationsByApplicant!=="function")throw new TypeError("Candidate profile service, recruitment service and applicant-scoped application reader are required.");
 return Object.freeze({
  async getWorkspace({actor}){
   const profileRecord=await profileService.getMyProfile({actor});
   const personal=profileRecord?.profile?.personal||{};
   const applications=await applicationRepository.listApplicationsByApplicant({actor,limit:100});
   const vacancies=await recruitmentService.listPublicVacancies({});
   const projected=projectCandidateWorkspace({profile:profileRecord?.profile||{},applications:(applications||[]).map(a=>({id:a.id,title:a.vacancyTitle||a.title,stage:a.stage,submittedAt:a.submittedAt,updatedAt:a.updatedAt})),matches:[]});
   return Object.freeze({profile:profileRecord?.profile||{},profileVersion:profileRecord?.version??null,readiness:projected.readiness,applications:projected.applications,openVacancies:(vacancies||[]).map(v=>({id:v.id,title:v.title,department:v.departmentName||null,employmentType:v.employmentType||null,closingAt:v.closingAt,description:v.description||null})),candidateName:personal.fullName||personal.name||null});
  },
  async updateProfile({actor,patch,expectedVersion}){if(!object(patch))fail("INVALID_PROFILE","Profile patch must be an object.");return profileService.updateMyProfile({actor,patch,expectedVersion});},
  async listOpenVacancies(){return recruitmentService.listPublicVacancies({});},
  async apply({actor,vacancyId,answers={}}){if(!object(answers))fail("INVALID_APPLICATION","Application answers must be an object.");return recruitmentService.apply({actor,vacancyId,answers});},
  async withdraw({actor,applicationId,expectedVersion}){return recruitmentService.withdraw({actor,applicationId,expectedVersion});},
  async getMyMatches({actor}){return profileService.assessMyVacancies({actor});}
 });
}
