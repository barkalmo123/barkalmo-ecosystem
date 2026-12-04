import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolveStaticModulePath} from "../src/platform/static-module-paths.js";
import {resolveModuleTarget} from "../src/platform/module-path-proxy.js";

const read=path=>readFile(new URL(path,import.meta.url),"utf8");
const env={
 BARKALMO_MODULE_COMMUNITY_UPSTREAM:"https://community.example",
 BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM:"https://lms.example",
 BARKALMO_MODULE_CAREERS_UPSTREAM:"https://careers.example",
 BARKALMO_MODULE_CODE_STUDIO_WEB_UPSTREAM:"https://studio.example",
 BARKALMO_MODULE_CODE_STUDIO_API_UPSTREAM:"https://studio-api.example",
 BARKALMO_MODULE_ORDERING_UPSTREAM:"https://ordering.example",
 BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM:"https://investor.example",
};

test("all published digital directory module paths resolve to a static page or named upstream",async()=>{
 const config=JSON.parse(await read("../config/ecosystem-modules.json"));
 const missing=[];
 for(const module of config.modules.filter(item=>item.path)){
  const path=module.path.replace(/\/$/,"");
  const staticRoute=resolveStaticModulePath(path+"/");
  const proxyRoute=resolveModuleTarget(path+"/");
  if(!staticRoute&&!proxyRoute)missing.push({id:module.id,path});
 }
 assert.deepEqual(missing,[]);
});

test("service modules open through their own same-domain directory prefixes",async()=>{
 const config=JSON.parse(await read("../config/ecosystem-modules.json"));
 const expected={
  cybersecurity:"/services/cybersecurity/index.html",
  "data-analysis-classroom":"/services/data-analysis-classroom/index.html",
  "data-analytics":"/services/data-analytics/index.html",
  "digital-marketing":"/services/digital-marketing/index.html",
  "web-development":"/services/web-development/index.html",
  "software-development":"/services/software-development/index.html",
  "professional-services":"/services/professional-services/index.html"
 };
 for(const [id,target] of Object.entries(expected)){
  const module=config.modules.find(item=>item.id===id);
  assert.ok(module?.path,"Missing directory path for "+id);
  assert.equal(resolveStaticModulePath(module.path.replace(/\/$/,"")+"/")?.entryPath,target);
 }
 const directory=await read("../public/digital/index.html");
 for(const id of Object.keys(expected))assert.ok(directory.includes("/digital/"+id+"/"),"Directory is missing "+id);
});

test("LMS and Community portal routes resolve to packaged first-party entry points", async () => {
 const expected = {
  "lms-school": { path: "/digital/lms-school/", entry: "/lms-school/index.html" },
  "community-hub": { path: "/digital/community/", entry: "/community/index.html" }
 };
 for (const [id, value] of Object.entries(expected)) {
  const module = JSON.parse(await read("../config/ecosystem-modules.json")).modules.find(item => item.id === id);
  assert.equal(module?.path, value.path, id + " catalogue path");
  const route = resolveStaticModulePath(value.path);
  assert.equal(route?.kind, "entry", id + " entry route");
  assert.equal(route?.targetPath, value.entry, id + " packaged entry");
 }
});
