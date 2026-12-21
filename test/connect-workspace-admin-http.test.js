import test from "node:test";
import assert from "node:assert/strict";
import {createConnectWorkspaceAdminDispatch} from "../src/admin/connect-workspace-http.js";
const route={id:"admin-connect-workspace",productId:"admin"};
const request={method:"GET",pathname:"/v1/admin/connect/workspace/status",identity:{subject:"account-1"},requestId:"req-1"};
test("central Connect workspace monitor reports healthy service status",async()=>{
 let requested;
 const dispatch=createConnectWorkspaceAdminDispatch({env:{BARKALMO_CONNECT_WORKSPACE_URL:"https://connect.example.test"},fetchImpl:async(url,options)=>{requested={url:String(url),options};return new Response(JSON.stringify({status:"ready"}),{status:200,headers:{"content-type":"application/json"}});},clock:()=>new Date("2026-12-21T12:00:00.000Z")});
 const response=await dispatch(route,request);
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.data.status,"online");
 assert.equal(body.data.httpStatus,200);
 assert.equal(requested.url,"https://connect.example.test/api/health");
 assert.equal(requested.options.method,"GET");
});
test("central Connect workspace monitor reports unreachable without leaking errors",async()=>{
 const dispatch=createConnectWorkspaceAdminDispatch({env:{BARKALMO_CONNECT_WORKSPACE_URL:"https://connect.example.test"},fetchImpl:async()=>{throw new Error("private transport detail");}});
 const response=await dispatch(route,request);
 assert.equal(response.status,200);
 const body=await response.json();
 assert.equal(body.data.status,"unreachable");
 assert.equal(JSON.stringify(body).includes("private transport detail"),false);
});
test("central Connect workspace monitor requires authenticated gateway identity",async()=>{
 const dispatch=createConnectWorkspaceAdminDispatch({fetchImpl:async()=>{throw new Error("must not call");}});
 const response=await dispatch(route,{...request,identity:null});
 assert.equal(response.status,401);
});
test("central Connect workspace monitor rejects insecure or malformed service URL",async()=>{
 const dispatch=createConnectWorkspaceAdminDispatch({env:{BARKALMO_CONNECT_WORKSPACE_URL:"http://connect.example.test"},fetchImpl:async()=>{throw new Error("must not call");}});
 const response=await dispatch(route,request);
 assert.equal(response.status,503);
 const body=await response.json();
 assert.equal(body.data.status,"unconfigured");
});
