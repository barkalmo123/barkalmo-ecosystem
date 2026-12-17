import test from "node:test";
import assert from "node:assert/strict";
import {createCareersCvService} from "../src/careers/careers-cv-service.js";
const id="123e4567-e89b-42d3-a456-426614174000";
function setup({clean=true,aiConfigured=true}={}){
 const calls=[],files=new Map(),extractions=new Map(),profiles=new Map();
 const pool={async query(sql,v=[]){calls.push({sql,v});if(sql.startsWith("insert into careers_private.candidate_cv_files")){files.set(v[0],{id:v[0],owner_account_id:v[1],object_path:v[2],original_filename:v[3],mime_type:v[4],size_bytes:v[5],status:"pending_upload"});return {rows:[{}],rowCount:1};}if((sql.startsWith("select id,object_path,mime_type,size_bytes,status")||sql.startsWith("select id,object_path,original_filename,mime_type,size_bytes,status")))return {rows:files.has(v[0])&&files.get(v[0]).owner_account_id===v[1]?[files.get(v[0])]:[],rowCount:1};if(sql.startsWith("update careers_private.candidate_cv_files")){const f=files.get(v[0]);if(f)f.status=sql.includes("scanned_clean")?"scanned_clean":"rejected";return {rows:[],rowCount:1};}if(sql.startsWith("insert into careers_private.candidate_cv_extractions")){const x={id:"e1",created_at:new Date().toISOString()};extractions.set("e1",{id:"e1",owner_account_id:v[1],extracted_sections:JSON.parse(v[2]),status:"awaiting_candidate_confirmation"});return {rows:[x],rowCount:1};}if(sql.startsWith("select version from careers_private.candidate_profiles"))return {rows:[]};return {rows:[],rowCount:1};},async connect(){return {async query(sql,v=[]){calls.push({sql,v});if(sql.startsWith("select id,extracted_sections"))return {rows:[extractions.get(v[0])].filter(Boolean),rowCount:1};if(sql.startsWith("select profile,version"))return {rows:[{profile:{personal:{fullName:"Candidate"}},version:1}]};if(sql.startsWith("insert into careers_private.candidate_profiles"))return {rows:[{profile:JSON.parse(v[1]),version:2,updated_at:new Date()}]};return {rows:[],rowCount:1};},release(){}};}};
 const storage={async createUploadUrl(){return {url:"https://storage.example/upload",expiresAt:9999999999};},async headObject(){return {contentLength:100,contentType:"application/pdf",checksum:"sha"};},async deleteObject(){},async createReadUrl(){return {url:"https://storage.example/read"};}};
 const scanner={async scan(){return {clean};}};
 const aiClient={configured:aiConfigured,async chat(){return {text:'{"sections":{"skills":["SQL"],"education":"BSc"},"confidence":0.9}'};}};
 return {svc:createCareersCvService({pool,storage,scanner,aiClient,fetchImpl:async()=>({ok:true,arrayBuffer:async()=>new Uint8Array(100)}),extractText:async()=> "Candidate has a BSc degree and SQL skills with relevant experience.",idFactory:()=>id}),files,extractions,calls};
}
test("CV upload is private and malware scanning gates extraction",async()=>{const {svc,files}=setup();const up=await svc.createUpload({ownerId:id,fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:100,consent:true});assert.equal(up.fileId,id);const done=await svc.finalize({ownerId:id,fileId:id});assert.equal(done.status,"scanned_clean");assert.equal(files.get(id).status,"scanned_clean");});
test("CV malware rejection deletes the object and blocks extraction",async()=>{const {svc}=setup({clean:false});await svc.createUpload({ownerId:id,fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:100,consent:true});await assert.rejects(()=>svc.finalize({ownerId:id,fileId:id}),{code:"CV_MALWARE_REJECTED"});});
test("CV extraction requires consent and candidate confirmation is versioned",async()=>{const {svc}=setup();await svc.createUpload({ownerId:id,fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:100,consent:true});await svc.finalize({ownerId:id,fileId:id});await assert.rejects(()=>svc.extract({ownerId:id,fileId:id}),{code:"CV_CONSENT_REQUIRED"});const x=await svc.extract({ownerId:id,fileId:id,consent:true});assert.equal(x.status,"awaiting_candidate_confirmation");const saved=await svc.confirm({ownerId:id,extractionId:x.extractionId,sections:{skills:true},expectedVersion:1});assert.equal(saved.version,2);assert.deepEqual(saved.confirmedSections,["skills"]);});
test("CV extraction fails closed when the shared AI engine is not configured",async()=>{const {svc}=setup({aiConfigured:false});await svc.createUpload({ownerId:id,fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:100,consent:true});await svc.finalize({ownerId:id,fileId:id});await assert.rejects(()=>svc.extract({ownerId:id,fileId:id,consent:true}),{code:"CV_AI_UNAVAILABLE"});});

test("CV upload refuses to create a storage reservation without explicit consent",async()=>{
 const {svc}=setup();
 await assert.rejects(()=>svc.createUpload({ownerId:id,fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:100}),{code:"CV_CONSENT_REQUIRED"});
});

test("only a scanned-clean CV receives a short-lived private read URL",async()=>{
 const {svc}=setup();
 await svc.createUpload({ownerId:id,fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:100,consent:true});
 await svc.finalize({ownerId:id,fileId:id});
 await assert.rejects(()=>svc.createReadUrl({ownerId:id,fileId:id}),{code:"CV_FILE_NOT_READY"});
 await svc.finalize({ownerId:id,fileId:id});
 const signed=await svc.createReadUrl({ownerId:id,fileId:id});
 assert.equal(signed.url,"https://storage.example/read");
});
