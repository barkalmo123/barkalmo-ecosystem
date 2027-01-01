import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html=readFileSync(new URL("../admin-employee-lifecycle.html",import.meta.url),"utf8");
const js=readFileSync(new URL("../src/hr/employee-lifecycle-live.js",import.meta.url),"utf8");

test("employee lifecycle workspace uses authenticated live HR services",()=>{
 assert.match(html,/src="\.\/src\/hr\/employee-lifecycle-live\.js"/);
 assert.match(js,/getAccessToken/);
 assert.match(js,/\/v1\/hr\/onboarding\/cases\?limit=100/);
 assert.match(js,/\/v1\/hr\/employee-exits\/cases\?limit=100/);
});

test("partial service failures are not presented as zero records",()=>{
 assert.match(js,/Promise\.allSettled/);
 assert.match(js,/onboardingAvailable/);
 assert.match(js,/exitsAvailable/);
 assert.match(js,/"Unavailable"/);
 assert.match(js,/Partial HR data/);
 assert.match(js,/Unavailable services are labelled as unavailable, not counted as zero/);
});

test("lifecycle workspace offers manual refresh and does not seed synthetic cases",()=>{
 assert.match(html,/id="refresh"/);
 assert.match(js,/addEventListener\("click",load\)/);
 assert.doesNotMatch(js,/const\s+(onboarding|exits)\s*=\s*\[/);
 assert.match(js,/No sample records are displayed/);
});
