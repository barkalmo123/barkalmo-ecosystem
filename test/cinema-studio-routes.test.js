import test from "node:test";
import assert from "node:assert/strict";
import {cinemaStudioRoutes} from "../src/gateway/cinema-studio-routes.js";
test("Cinema Studio payment webhook is isolated from authenticated workspace APIs",()=>{const webhook=cinemaStudioRoutes.find(route=>route.id==="cinema-studio-payments-webhook");assert.ok(webhook);assert.equal(webhook.authenticationRequired,false);assert.deepEqual(webhook.methods,["POST"]);assert.equal(webhook.maxBodyBytes,256000);});
test("Cinema Studio workspace API requires authentication and supports scene updates",()=>{const api=cinemaStudioRoutes.find(route=>route.id==="cinema-studio-api");assert.ok(api);assert.equal(api.authenticationRequired,true);assert.ok(api.methods.includes("PUT"));assert.equal(api.pathPrefix,"/api/v1/cinema");});
