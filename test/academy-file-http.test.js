import test from "node:test";
import assert from "node:assert/strict";
import {createAcademyFileDispatch} from "../src/academy/academy-file-http.js";
const actor="11111111-1111-4111-8111-111111111111",lesson="22222222-2222-4222-8222-222222222222",course="33333333-3333-4333-8333-333333333333";
function req(path,method="GET",body,identity={subject:actor}){return {identity,pathname:path,method,body:body===undefined?undefined:new TextEncoder().encode(JSON.stringify(body))};}
function setup({caps=["academy:tutor:workspace"],query}={}){const calls=[];const pool={query:async(sql,values=[])=>{calls.push({sql,values});return query?query(sql,values):{rowCount:0,rows:[]};}};return {dispatch:createAcademyFileDispatch({pool,resolveAccess:async()=>({capabilities:caps}),storageClient:{}}),calls};}
const lessonRow=(tutor=actor)=>({rowCount:1,rows:[{course_id:course,tutor_account_id:tutor}]});
test("private Academy file endpoints require an authenticated account",async()=>{const {dispatch}=setup();const r=await dispatch({id:"academy-file-list"},req("/api/academy/lessons/"+lesson+"/files","GET",undefined,null));assert.equal(r.status,401);});
test("file uploads fail closed when server storage credentials are unavailable",async()=>{const pool={query:async()=>({rowCount:0,rows:[]})};const dispatch=createAcademyFileDispatch({pool,resolveAccess:async()=>({capabilities:[]}),env:{}});const r=await dispatch({id:"academy-file-upload-init"},req("/api/academy/file-uploads","POST",{purpose:"lesson_material",lessonId:lesson,filename:"notes.pdf",mimeType:"application/pdf",sizeBytes:100}));assert.equal(r.status,503);});
test("assigned tutor can list available private lesson materials",async()=>{const {dispatch,calls}=setup({query:async(sql)=>sql.includes("select c.id as course_id")?lessonRow():{rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",filename:"notes.pdf",mimeType:"application/pdf",sizeBytes:"100",createdAt:"2026-11-27"}]}});const r=await dispatch({id:"academy-file-list"},req("/api/academy/lessons/"+lesson+"/files"));assert.equal(r.status,200);assert.equal((await r.json()).data[0].filename,"notes.pdf");assert.equal(calls.length,2);});
test("unassigned learner is denied even when a lesson has no files",async()=>{const other="55555555-5555-4555-8555-555555555555";const {dispatch,calls}=setup({caps:[],query:async(sql)=>sql.includes("select c.id as course_id")?lessonRow(other):{rowCount:0,rows:[]}});const r=await dispatch({id:"academy-file-list"},req("/api/academy/lessons/"+lesson+"/files"));assert.equal(r.status,403);assert.equal(calls.length,2);assert.ok(!calls.some(x=>x.sql.includes("from academy_private.file_assets")));});
test("active learner may receive an empty list when no lesson materials exist",async()=>{const {dispatch,calls}=setup({caps:[],query:async(sql)=>sql.includes("select c.id as course_id")?lessonRow("55555555-5555-4555-8555-555555555555"):sql.includes("select 1 from academy_private.enrollments")?{rowCount:1,rows:[{exists:true}]}:{rowCount:0,rows:[]}});const r=await dispatch({id:"academy-file-list"},req("/api/academy/lessons/"+lesson+"/files"));assert.equal(r.status,200);assert.deepEqual((await r.json()).data,[]);assert.equal(calls.length,3);});

test("Academy finalization removes uploaded files when malware scanner is unavailable",async()=>{
 const fileId="66666666-6666-4666-8666-666666666666",bytes=new TextEncoder().encode("%PDF-"),calls=[];
 const pool={query:async(sql)=>{calls.push(sql);if(sql.startsWith("select * from academy_private.file_assets"))return {rowCount:1,rows:[{id:fileId,owner_account_id:actor,object_path:"lessons/"+fileId+"/notes.pdf",mime_type:"application/pdf",size_bytes:5,status:"pending"}]};return {rowCount:1,rows:[]};}};
 const storageClient={storage:{from:()=>({download:async()=>({data:{type:"application/pdf",arrayBuffer:async()=>bytes.buffer}}),remove:async(paths)=>{calls.push("removed:"+paths[0]);return {error:null};}})}};
 const dispatch=createAcademyFileDispatch({pool,resolveAccess:async()=>({capabilities:[]}),storageClient,scanner:null});
 const r=await dispatch({id:"academy-file-finalize"},req("/api/academy/files/"+fileId+"/finalize","POST",{}));
 assert.equal(r.status,503);
 assert.ok(calls.some(x=>String(x).startsWith("removed:")));
 assert.ok(calls.some(x=>String(x).includes("status='quarantined'")));
});
test("Academy files are released only after a clean malware verdict",async()=>{
 const fileId="77777777-7777-4777-8777-777777777777",bytes=new TextEncoder().encode("%PDF-"),calls=[];
 const pool={query:async(sql)=>{calls.push(sql);if(sql.startsWith("select * from academy_private.file_assets"))return {rowCount:1,rows:[{id:fileId,owner_account_id:actor,object_path:"lessons/"+fileId+"/notes.pdf",mime_type:"application/pdf",size_bytes:5,status:"pending"}]};return {rowCount:1,rows:[]};}};
 const storageClient={storage:{from:()=>({download:async()=>({data:{type:"application/pdf",arrayBuffer:async()=>bytes.buffer}}),remove:async()=>({error:null})})}};
 let scanned=null;
 const dispatch=createAcademyFileDispatch({pool,resolveAccess:async()=>({capabilities:[]}),storageClient,scanner:{scan:async input=>{scanned=input;return {clean:true};}}});
 const r=await dispatch({id:"academy-file-finalize"},req("/api/academy/files/"+fileId+"/finalize","POST",{}));
 assert.equal(r.status,200);
 assert.equal(scanned.sizeBytes,5);
 assert.equal(scanned.contentType,"application/pdf");
 assert.equal(new TextDecoder().decode(scanned.bytes),"%PDF-");
 assert.ok(calls.some(x=>String(x).includes("status='available'")));
});
