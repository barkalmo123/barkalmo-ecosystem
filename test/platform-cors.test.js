import test from "node:test";
import assert from "node:assert/strict";
import {createCorsPolicy} from "../src/platform/cors.js";

test("CORS preflight is granted only to the configured application origin",()=>{
 const cors=createCorsPolicy({publicAppUrl:"https://barkalmo-ecosystem-preview.onrender.com"});
 const allowed=cors.preflight("https://barkalmo-ecosystem-preview.onrender.com");
 assert.equal(allowed.status,204);
 assert.equal(allowed.headers.get("access-control-allow-origin"),"https://barkalmo-ecosystem-preview.onrender.com");
 assert.match(allowed.headers.get("access-control-allow-headers"),/Authorization/);
 assert.match(allowed.headers.get("access-control-allow-headers"),/X-Request-Id/);
 assert.match(allowed.headers.get("access-control-allow-headers"),/Cache-Control/);
 assert.equal(cors.preflight("https://attacker.example"),null);
});

test("CORS rejects malformed and insecure production origins",()=>{
 const cors=createCorsPolicy({publicAppUrl:"https://barkalmo-ecosystem-preview.onrender.com"});
 assert.equal(cors.isAllowed("http://evil.example"),false);
 assert.equal(cors.isAllowed("not-an-origin"),false);
});

test("CORS response headers are added only for approved origins",()=>{
 const cors=createCorsPolicy({publicAppUrl:"https://barkalmo-ecosystem-preview.onrender.com"});
 const response=new Response("ok");
 assert.equal(cors.apply(response,"https://attacker.example").headers.has("access-control-allow-origin"),false);
 assert.equal(cors.apply(response,"https://barkalmo-ecosystem-preview.onrender.com").headers.get("access-control-allow-origin"),"https://barkalmo-ecosystem-preview.onrender.com");
});

test("CORS allows the Account Centre hosted on the Ecosystem API origin",()=>{
 const cors=createCorsPolicy({publicAppUrl:"https://barkalmo-ecosystem-preview.onrender.com"});
 const response=cors.preflight("https://barkalmo-ecosystem-api.onrender.com");
 assert.equal(response.status,204);
 assert.equal(response.headers.get("access-control-allow-origin"),"https://barkalmo-ecosystem-api.onrender.com");
});

test("CORS allows the public Barkalmo root homepage to call the ecosystem help API",()=>{
 const cors=createCorsPolicy({publicAppUrl:"https://ecosystem.barkalmo.co.ke"});
 const response=cors.preflight("https://barkalmo.co.ke");
 assert.equal(response.status,204);
 assert.equal(response.headers.get("access-control-allow-origin"),"https://barkalmo.co.ke");
});

\ntest("CORS allows the proxy-capable preview origin used for unified module routes",()=>{\n const cors=createCorsPolicy({publicAppUrl:"https://barkalmo-ecosystem-preview.onrender.com"});\n const origin="https://barkalmo-ecosystem-preview-edge.onrender.com";\n assert.equal(cors.isAllowed(origin),true);\n const response=cors.preflight(origin);\n assert.equal(response.status,204);\n assert.equal(response.headers.get("access-control-allow-origin"),origin);\n});\n