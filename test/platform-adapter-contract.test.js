import test from "node:test";import assert from "node:assert/strict";import {validatePlatformAdapters} from "../src/platform/adapter-contract.js";
const good=()=>Object.fromEntries(["authenticate","authorize","rateLimit","resolveAccess","resolveDepartmentScope","resolveProducerSecret"].map(k=>[k,async()=>{}]));
test("accepts complete adapter contract",()=>assert.equal(validatePlatformAdapters(good()),true));
test("rejects missing required security adapters",()=>assert.throws(()=>validatePlatformAdapters({authenticate:async()=>{}}),/authorize, rateLimit/));
test("rejects malformed dispatchers",()=>assert.throws(()=>validatePlatformAdapters({...good(),dispatchers:[]}),/dispatchers/));
