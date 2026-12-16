import test from "node:test";
import assert from "node:assert/strict";
import {createCinemaGenerationWorker,isTrustedCinemaMediaUrl} from "../src/cinema-studio/cinema-generation-worker.js";

const user="11111111-1111-4111-8111-111111111111";
const project="22222222-2222-4222-8222-222222222222";
const scene="33333333-3333-4333-8333-333333333333";
const jobId="44444444-4444-4444-8444-444444444444";

test("image jobs use the image model and require a safe moderation verdict before private storage",async()=>{
 let videoCalls=0,imageCalls=0,moderationCalls=0,stored=0;
 const job={id:jobId,project_id:project,owner_id:user,provider_job_id:"fal-image-job",provider_key:"fal-image",model_key:"fal-ai/image",reserved_credits:2,metadata:{batchKey:"batch-1",sceneId:scene,statusUrl:"https://queue.fal.run/status/image-job",responseUrl:"https://queue.fal.run/result/image-job"},status:"running",guidance:"A cinematic still",settings:{aspectRatio:"1:1",resolution:"720p"},production_type:"image"};
 const videoProvider={configured:true,status:async()=>{videoCalls++;throw new Error("video provider must not be selected");},result:async()=>{throw new Error("video provider must not be selected");}};
 const imageProvider={configured:true,async status(){imageCalls++;return{status:"COMPLETED"};},async result(){return{images:[{url:"https://v3.fal.media/image.png",content_type:"image/png"}]};}};
 const pool={
  async connect(){return{async query(sql){if(sql.includes("select j.id,j.project_id"))return{rows:[job]};return{rows:[],rowCount:1};},release(){}};},
  async query(sql){if(sql.includes("storage_limit_bytes"))return{rows:[{storage_limit_bytes:10000}],rowCount:1};if(sql.includes("as used"))return{rows:[{used:0}],rowCount:1};if(sql.includes("isFinal"))return{rows:[],rowCount:0};if(sql.includes("select production_type"))return{rows:[{production_type:"image"}],rowCount:1};if(sql.includes("count(*)::int as total"))return{rows:[{total:1,succeeded:1}],rowCount:1};if(sql.includes("select a.storage_key"))return{rows:[{storage_key:"image-key",metadata:{contentType:"image/png"},media_type:"image",scene_number:1,duration_seconds:1}],rowCount:1};return{rows:[],rowCount:1};}
 };
 const moderator={configured:true,async check(input){moderationCalls++;assert.equal(input.mediaUrl,"https://v3.fal.media/image.png");assert.equal(input.contentType,"image/png");return{verdict:"safe",provider:"test-moderator",reference:"moderation-1"};}};
 const storage={configured:true,async putGenerated(input){stored++;assert.equal(input.ownerId,user);assert.equal(input.contentType,"image/png");return{storageKey:"image-key",sizeBytes:4};}};
 const fetchImpl=async()=>({ok:true,headers:{get:()=> "4"},body:null,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer});
 const worker=createCinemaGenerationWorker({pool,provider:videoProvider,imageProvider,storage,moderator,fetchImpl});
 const result=await worker.runOnce();
 assert.equal(result.claimed,1);
 assert.deepEqual(result.results,["succeeded"]);
 assert.equal(imageCalls,1);
 assert.equal(videoCalls,0);
 assert.equal(moderationCalls,1);
 assert.equal(stored,1);
});

test("worker rejects a non-safe moderation response before downloading or storing output",async()=>{
 let downloaded=0,stored=0;
 const job={id:jobId,project_id:project,owner_id:user,provider_job_id:"fal-job",provider_key:"fal-video",metadata:{batchKey:"batch-2",statusUrl:"https://queue.fal.run/status/video-job",responseUrl:"https://queue.fal.run/result/video-job"},status:"running",guidance:"Scene",settings:{aspectRatio:"16:9"}};
 const pool={async connect(){return{async query(sql){if(sql.includes("select j.id,j.project_id"))return{rows:[job],rowCount:1};if(sql.includes("select reserved_credits,status"))return{rows:[{reserved_credits:1,status:"running"}],rowCount:1};return{rows:[],rowCount:1};},release(){}};},async query(){return{rows:[],rowCount:1};}};
 const provider={configured:true,async status(){return{status:"COMPLETED"};},async result(){return{video:{url:"https://v3.fal.media/clip.mp4",content_type:"video/mp4"}};}};
 const moderator={configured:true,async check(){return{verdict:"review"};}};
 const storage={configured:true,async putGenerated(){stored++;return{storageKey:"never",sizeBytes:4};}};
 const worker=createCinemaGenerationWorker({pool,provider,storage,moderator,fetchImpl:async()=>{downloaded++;throw new Error("must not download");}});
 const result=await worker.runOnce();
 assert.deepEqual(result.results,["failed"]);
 assert.equal(downloaded,0);
 assert.equal(stored,0);
});

test("image reference jobs use the dedicated image-edit provider",async()=>{let imageCalls=0,referenceCalls=0,stored=0;const job={id:jobId,project_id:project,owner_id:user,provider_job_id:"fal-image-edit-job",provider_key:"fal-image-reference",model_key:"fal-ai/nano-banana-2/edit",reserved_credits:100,metadata:{batchKey:"batch-ref",sceneId:scene,statusUrl:"https://queue.fal.run/status/image-edit",responseUrl:"https://queue.fal.run/result/image-edit"},status:"running",guidance:"Preserve the approved fictional character",settings:{aspectRatio:"16:9",resolution:"720p",cast:"A fictional Kenyan woman named Amina",humanStyle:"Photorealistic fictional human characters",city:"Nairobi",country:"Kenya",latitude:-1.286389,longitude:36.817223,weather:"light rain",timeOfDay:"blue hour",camera:"tracking shot"},production_type:"image"};const pool={async connect(){return{async query(sql){if(sql.includes("select j.id,j.project_id"))return{rows:[job],rowCount:1};return{rows:[],rowCount:1};},release(){}};},async query(sql){if(sql.includes("storage_limit_bytes"))return{rows:[{storage_limit_bytes:10000}],rowCount:1};if(sql.includes("as used"))return{rows:[{used:0}],rowCount:1};if(sql.includes("isFinal"))return{rows:[],rowCount:0};if(sql.includes("select production_type"))return{rows:[{production_type:"image"}],rowCount:1};if(sql.includes("count(*)::int as total"))return{rows:[{total:1,succeeded:1}],rowCount:1};if(sql.includes("select a.storage_key"))return{rows:[{storage_key:"ref-image-key",metadata:{contentType:"image/png"},media_type:"image",scene_number:1,duration_seconds:1}],rowCount:1};return{rows:[],rowCount:1};}};const imageProvider={configured:true,async status(){imageCalls++;throw new Error("text-to-image provider must not be used");}};const imageReferenceProvider={configured:true,async status(){referenceCalls++;return{status:"COMPLETED"};},async result(){return{images:[{url:"https://v3.fal.media/reference-edited.png",content_type:"image/png"}]};}};const moderator={configured:true,async check(){return{verdict:"safe"};}};const storage={configured:true,async putGenerated(){stored++;return{storageKey:"ref-image-key",sizeBytes:4};}};const fetchImpl=async()=>({ok:true,headers:{get:()=>"4"},body:null,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer});const worker=createCinemaGenerationWorker({pool,provider:{configured:true},imageProvider,referenceVideoProvider:{configured:true},imageReferenceProvider,storage,moderator,fetchImpl});const result=await worker.runOnce();assert.deepEqual(result.results,["succeeded"]);assert.equal(imageCalls,0);assert.equal(referenceCalls,1);assert.equal(stored,1);});

test("worker persists the provider cancellation URL for safe user cancellation",async()=>{let metadataUpdate=null,submittedPrompt="";const job={id:jobId,project_id:project,owner_id:user,provider_job_id:null,provider_key:"fal-video",model_key:"fal-ai/wan",reserved_credits:20,metadata:{batchKey:"batch-cancel",sceneId:scene,durationSeconds:5},status:"reserved",guidance:"Long production brief ".repeat(2000),settings:{aspectRatio:"16:9",resolution:"720p",cast:"A fictional Kenyan woman named Amina",humanStyle:"Photorealistic fictional human characters",city:"Nairobi",country:"Kenya",latitude:-1.286389,longitude:36.817223,weather:"light rain",timeOfDay:"blue hour",camera:"tracking shot"}};const pool={async connect(){return{async query(sql){if(sql.includes("select j.id,j.project_id"))return{rows:[job],rowCount:1};return{rows:[],rowCount:1};},release(){}};},async query(sql,values){if(sql.includes("select prompt from public.cinema_scenes"))return{rows:[{prompt:"A character walks through a sunlit street"}],rowCount:1};if(sql.includes("update public.cinema_generation_jobs set provider_job_id"))metadataUpdate=JSON.parse(values[2]);return{rows:[],rowCount:1};}};const provider={configured:true,async submit(input){submittedPrompt=input.prompt;return{requestId:"fal-request-1",statusUrl:"https://queue.fal.run/status/fal-request-1",responseUrl:"https://queue.fal.run/result/fal-request-1",cancelUrl:"https://queue.fal.run/cancel/fal-request-1"};}};const storage={configured:true};const moderator={configured:true};const worker=createCinemaGenerationWorker({pool,provider,storage,moderator});const result=await worker.runOnce();assert.deepEqual(result.results,["queued"]);assert.equal(metadataUpdate.cancelUrl,"https://queue.fal.run/cancel/fal-request-1");assert.ok(submittedPrompt.length<=5000);assert.ok(submittedPrompt.includes("A character walks through a sunlit street"));assert.ok(submittedPrompt.includes("Character continuity: A fictional Kenyan woman named Amina"));assert.ok(submittedPrompt.includes("Nairobi, Kenya"));assert.ok(submittedPrompt.includes("GPS: -1.286389, 36.817223"));assert.ok(submittedPrompt.includes("light rain, blue hour"));});

test("trusted fal media URLs include documented Google Cloud Storage outputs but reject arbitrary hosts",()=>{assert.equal(isTrustedCinemaMediaUrl("https://storage.googleapis.com/falserverless/example_outputs/image.png"),true);assert.equal(isTrustedCinemaMediaUrl("https://v3b.fal.media/files/example.mp4"),true);assert.equal(isTrustedCinemaMediaUrl("http://storage.googleapis.com/falserverless/image.png"),false);assert.equal(isTrustedCinemaMediaUrl("https://storage.googleapis.com.attacker.example/image.png"),false);assert.equal(isTrustedCinemaMediaUrl("https://example.com/image.png"),false);});
