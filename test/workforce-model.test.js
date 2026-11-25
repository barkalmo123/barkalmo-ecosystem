import test from "node:test";import assert from "node:assert/strict";import {summarizeWorkforce,departmentWorkforceRows,RECRUITMENT_STATES} from "../src/admin/workforce-model.js";
const positions=[{id:"p1",departmentId:"d1"},{id:"p2",departmentId:"d1"}],analysis=[{positionId:"p1",approvedHeadcount:3,occupied:2,vacant:1,coveredByOpenRequisitions:1,uncoveredGap:0,overCapacity:0},{positionId:"p2",approvedHeadcount:1,occupied:2,vacant:0,coveredByOpenRequisitions:0,uncoveredGap:0,overCapacity:1}];
test("summarizes approved seats and gaps without compensation",()=>assert.deepEqual(summarizeWorkforce(analysis),{approved:4,occupied:4,vacant:1,covered:1,uncovered:0,overCapacity:1,positions:2}));
test("groups workforce analysis by department",()=>{const [r]=departmentWorkforceRows(positions,analysis);assert.equal(r.positions,2);assert.equal(r.overCapacity,1);});
test("recognizes HR approval lifecycle state",()=>assert.ok(RECRUITMENT_STATES.includes("draft_pending_hr_approval")));
