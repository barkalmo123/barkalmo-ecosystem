import test from "node:test";
import assert from "node:assert/strict";
import {assessCandidateVacancy} from "../src/careers/candidate-profile-ai.js";

test("general vacancy criteria use job-related profile evidence and exclude hobbies",()=>{
 const result=assessCandidateVacancy({education:"BSc",skills:["SQL"],hobbies:["Python"],personal:{fullName:"Python Candidate"}},{items:["SQL","BSc","Python"]});
 assert.equal(result.percentage,67);
 assert.deepEqual(result.matchedEvidence.map(x=>x.criterion),["SQL","BSc"]);
 assert.deepEqual(result.gaps.map(x=>x.criterion),["Python"]);
 assert.equal(result.eligible,true);
 assert.match(result.scoringNote,/not a hiring decision/i);
});

test("weighted vacancy criteria return explainable categories and mandatory gaps",()=>{
 const result=assessCandidateVacancy({education:"BSc Actuarial Science",skills:["SQL"],experience:"2 years data analysis",hobbies:["Python"]},{education:["BSc"],skills:["SQL","Python"],experience:["2 years"],mandatory:["Python"]});
 assert.equal(result.percentage,84);
 assert.equal(result.components.education.score,100);
 assert.equal(result.components.skills.score,50);
 assert.deepEqual(result.missingMandatory,["Python"]);
 assert.equal(result.eligible,false);
});

test("vacancies without criteria are not assigned a misleading zero match",()=>{
 const result=assessCandidateVacancy({skills:["SQL"]},{});
 assert.equal(result.percentage,null);
 assert.equal(result.eligible,false);
});
