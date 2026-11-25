/** Candidate workspace projections. No persistence, identity or CV parsing occurs here. */
export const CANDIDATE_PROFILE_SECTIONS = Object.freeze([
  {key:"personal",label:"Personal details",required:true,weight:20},
  {key:"education",label:"Education",required:true,weight:15},
  {key:"professional",label:"Professional summary",required:true,weight:10},
  {key:"experience",label:"Experience",required:true,weight:20},
  {key:"skills",label:"Skills",required:true,weight:15},
  {key:"certifications",label:"Certifications",required:false,weight:5},
  {key:"languages",label:"Languages",required:false,weight:5},
  {key:"portfolio",label:"Portfolio & achievements",required:false,weight:5},
  {key:"hobbies",label:"Hobbies & interests",required:false,weight:5}
]);
const present=value=>Array.isArray(value)?value.length>0:value!==null&&value!==undefined&&String(value).trim().length>0;
export function getCandidateProfileReadiness(profile={}) {
  const sections=CANDIDATE_PROFILE_SECTIONS.map(section=>{
    const value=profile?.[section.key];
    const complete=section.key==="personal"
      ? present(value?.fullName||value?.name)&&present(value?.email)
      : section.key==="professional"
        ? present(value?.summary||value)
        : present(value);
    return {...section,complete};
  });
  const required=sections.filter(x=>x.required);
  const completedRequired=required.filter(x=>x.complete).length;
  const weighted=sections.reduce((sum,x)=>sum+(x.complete?x.weight:0),0);
  const total=sections.reduce((sum,x)=>sum+x.weight,0);
  return Object.freeze({
    percentage:total?Math.round(weighted/total*100):0,
    requiredCompleted:completedRequired,
    requiredTotal:required.length,
    readyForApplications:required.every(x=>x.complete),
    sections:Object.freeze(sections.map(Object.freeze)),
    missingRequired:Object.freeze(required.filter(x=>!x.complete).map(x=>x.label))
  });
}
export function projectCandidateWorkspace({profile={},applications=[],matches=[]}={}) {
  const readiness=getCandidateProfileReadiness(profile);
  const safeApplications=applications.map(item=>({
    id:item.id,title:item.title||"Vacancy",stage:item.stage||"submitted",
    submittedAt:item.submittedAt||null,updatedAt:item.updatedAt||null
  }));
  const safeMatches=matches.map(item=>({
    vacancyId:item.vacancyId,title:item.title||"Vacancy",
    percentage:Number.isFinite(item.percentage)?Math.max(0,Math.min(100,Math.round(item.percentage))):null,
    eligible:item.eligible===true,
    missingMandatory:Array.isArray(item.missingMandatory)?item.missingMandatory.filter(x=>typeof x==="string"):[],
    scoringNote:"Indicative evidence match only; not a hiring decision."
  }));
  return Object.freeze({readiness,applications:Object.freeze(safeApplications),matches:Object.freeze(safeMatches)});
}
export function validateCandidateProfilePatch(patch={}) {
  if(!patch||typeof patch!=="object"||Array.isArray(patch))return {valid:false,code:"INVALID_PROFILE"};
  const allowed=new Set(CANDIDATE_PROFILE_SECTIONS.map(x=>x.key));
  const unknown=Object.keys(patch).filter(key=>!allowed.has(key));
  if(unknown.length)return {valid:false,code:"UNSUPPORTED_SECTION",unknown};
  if(patch.personal!==undefined){
    if(!patch.personal||typeof patch.personal!=="object"||Array.isArray(patch.personal))return {valid:false,code:"INVALID_PERSONAL"};
    if(patch.personal.email!==undefined&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.personal.email))return {valid:false,code:"INVALID_EMAIL"};
  }
  return {valid:true,code:"VALID_PATCH"};
}
