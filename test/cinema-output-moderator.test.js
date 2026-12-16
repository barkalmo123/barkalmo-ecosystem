import test from "node:test";
import assert from "node:assert/strict";
import {createCinemaOutputModerator} from "../src/cinema-studio/cinema-output-moderator.js";
const response=(status,data)=>({ok:status>=200&&status<300,status,json:async()=>data});
test("output moderator allows only an explicit safe verdict",async()=>{const moderator=createCinemaOutputModerator({endpoint:"https://moderation.example/check",apiKey:"test",fetchImpl:async()=>response(200,{verdict:"safe",provider:"test-moderator"})});const result=await moderator.check({mediaUrl:"https://v3.fal.media/video.mp4",contentType:"video/mp4"});assert.equal(result.verdict,"safe");});
test("output moderator blocks content requiring review",async()=>{const moderator=createCinemaOutputModerator({endpoint:"https://moderation.example/check",apiKey:"test",fetchImpl:async()=>response(200,{verdict:"review"})});await assert.rejects(()=>moderator.check({mediaUrl:"https://v3.fal.media/video.mp4",contentType:"video/mp4"}),{code:"OUTPUT_MODERATION_REVIEW"});});
test("output moderator rejects non-provider media URLs",async()=>{const moderator=createCinemaOutputModerator({endpoint:"https://moderation.example/check",apiKey:"test",fetchImpl:async()=>response(200,{verdict:"safe"})});await assert.rejects(()=>moderator.check({mediaUrl:"https://attacker.example/video.mp4",contentType:"video/mp4"}),{code:"MODERATION_INPUT_REJECTED"});});
test("output moderator stays disabled when endpoint is malformed",()=>{assert.equal(createCinemaOutputModerator({endpoint:"http://localhost/check",apiKey:"test"}).configured,false);});
