import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Careers public vacancy list and detail use the first-party central gateway",async()=>{
 const app=await readFile(new URL("../products/careers/source/public/app.js",import.meta.url),"utf8");
 assert.match(app,/firstPartyPublicJobs = url === "\/api\/jobs"/);
 assert.match(app,/firstPartyPublicJobs \? url/);
 assert.match(app,/CAREERS_API_PREFIX \+ url/);
});
