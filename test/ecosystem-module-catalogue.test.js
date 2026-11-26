import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root=process.cwd();
const catalogue=JSON.parse(readFileSync(resolve(root,"config/ecosystem-modules.json"),"utf8"));

test("ecosystem module ids are unique and public services have crawlable landing pages",()=>{
 const ids=catalogue.modules.map(item=>item.id);
 assert.equal(new Set(ids).size,ids.length,"module ids must be unique");
 const publicModules=catalogue.modules.filter(item=>!item.private);
 assert.ok(publicModules.length>=20);
 for(const item of publicModules){
  assert.equal(item.publicPath,`/services/${item.id}/`);
  const page=resolve(root,"public",item.publicPath.slice(1),"index.html");
  assert.ok(existsSync(page),`missing SEO landing page for ${item.id}`);
  const html=readFileSync(page,"utf8");
  assert.match(html,/<title>[^<]+<\/title>/);
  assert.match(html,/<meta name="description"/);
  assert.match(html,/<link rel="canonical"/);
  assert.match(html,/"@type":"Service"/);
 }
});

test("private workspaces are not exposed as public SEO modules",()=>{
 for(const item of catalogue.modules.filter(item=>item.private)){
  assert.equal(item.publicPath,undefined);
  if(item.path)assert.ok(item.path.startsWith("/"));
 }
});

test("the unified portal is included in the Vite production build",()=>{
 const vite=readFileSync(resolve(root,"vite.config.js"),"utf8");
 assert.match(vite,/"portal.html"/);
 assert.ok(existsSync(resolve(root,"portal.html")));
});
