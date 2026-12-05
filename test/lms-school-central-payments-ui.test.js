import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const api=fs.readFileSync("products/lms-school/source/public/api.js","utf8");

test("LMS school invoice and payment UI uses central same-origin tenant APIs",()=>{
 assert.match(api,/async function centralApi\(m,p,b\)/);
 assert.match(api,/centralApi\('GET','\/lms\/schools\/'.*'\/invoices'/);
 assert.match(api,/centralApi\('GET','\/lms\/schools\/'.*'\/payment-methods'/);
 assert.match(api,/centralApi\('GET','\/lms\/schools\/'.*'\/payments'/);
 assert.match(api,/centralApi\('POST','\/lms\/schools\/'.*'\/invoices'/);
});

test("LMS online and manual school fee collection uses central tenant routes",()=>{
 assert.match(api,/centralApi\('POST','\/lms\/schools\/'.*'\/payments\/initialize'/);
 assert.match(api,/centralApi\('POST','\/lms\/schools\/'.*'\/payments'/);
 assert.match(api,/centralApi\('POST','\/lms\/schools\/'.*'\/payments\/verify'/);
 assert.match(api,/\/api\/webhooks\/lms-schools\/paystack/);
 assert.doesNotMatch(api,/api\('POST','\/schools\/'.*'\/payments\/record'/);
});

test("school payment receipt button reads only a verified tenant receipt",()=>{
 assert.match(api,/data-school-receipt/);
 assert.match(api,/\/payments\/'.*'\/receipt'/);
});
