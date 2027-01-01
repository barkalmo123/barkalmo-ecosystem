import test from "node:test";
import assert from "node:assert/strict";
import {summarizeSelfServiceServices} from "../src/hr/employee-self-service-service-status.js";
test("reports partial employee service outages without hiding healthy feeds",()=>{
 const rows=summarizeSelfServiceServices([{status:"fulfilled"},{status:"rejected",reason:new Error("Payslips offline")},{status:"fulfilled"},{status:"fulfilled"},{status:"rejected"},{status:"fulfilled"},{status:"fulfilled"}]);
 assert.equal(rows[0].available,true);assert.equal(rows[1].available,false);assert.equal(rows[1].message,"Payslips offline");assert.equal(rows[4].available,false);
});
test("rejects incomplete service result sets",()=>assert.throws(()=>summarizeSelfServiceServices([]),TypeError));
