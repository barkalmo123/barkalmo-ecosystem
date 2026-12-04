import test from "node:test";
import assert from "node:assert/strict";
import {getIntegrationReadiness,createIntegrationReadinessDispatch} from "../src/admin/integration-readiness.js";
import {ecosystemRoutes,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";
import {ADMIN_MODULES,buildAdminNavigation} from "../src/admin/navigation.js";
const actor="7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1";
test("integration readiness exposes configuration presence but never secret values",()=>{const rows=getIntegrationReadiness({SUPABASE_URL:"https://example.supabase.co",SUPABASE_PUBLISHABLE_KEY:"public-key",BARKALMO_AI_APP_KEY:"top-secret"});const identity=rows.find(x=>x.id==="central-identity"),ai=rows.find(x=>x.id==="barkalmo-ai");assert.equal(identity.status,"configured");assert.equal(ai.status,"partial");assert.ok(ai.missingKeys.includes("BARKALMO_AI_ENGINE_URL"));assert.ok(!JSON.stringify(rows).includes("top-secret"));});
test("integration readiness route is authenticated and permission protected",async()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.ok(ecosystemRoutes.some(x=>x.id==="admin-ecosystem-integrations"));const route=ecosystemRoutes.find(x=>x.id==="admin-ecosystem-integrations");assert.equal(route.authenticationRequired,true);const dispatch=createIntegrationReadinessDispatch({env:{SUPABASE_URL:"x",SUPABASE_PUBLISHABLE_KEY:"y"},resolveAccess:async()=>({capabilities:[]})});let r=await dispatch(route,{identity:null,method:"GET"});assert.equal(r.status,401);r=await dispatch(route,{identity:{subject:actor},method:"GET"});assert.equal(r.status,403);});
test("only administrators granted integration management see the connector workspace",()=>{assert.ok(ADMIN_MODULES.some(x=>x.id==="integrations"));assert.ok(buildAdminNavigation(["admin:integrations:manage"]).flatMap(x=>x.items).some(x=>x.id==="integrations"));assert.ok(!buildAdminNavigation([]).flatMap(x=>x.items).some(x=>x.id==="integrations"));});

test("integration readiness covers isolated product upstreams and real release blockers",()=>{
 const rows=getIntegrationReadiness({BARKALMO_HR_DATABASE_URL:"postgres://hr",BARKALMO_HR_DATABASE_SSL_CA:"hr-ca",BARKALMO_WEBSITE_ASSET_SCANNER_URL:"https://scanner.example",BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN:"scanner-secret",BARKALMO_HR_MALWARE_SCAN_URL:"https://scanner.example",BARKALMO_HR_MALWARE_SCAN_KEY:"scanner-secret"});
 const byId=Object.fromEntries(rows.map(row=>[row.id,row]));
 assert.equal(byId["hr-database"].status,"configured");
 assert.equal(byId["hr-statutory-payroll"],undefined);
 assert.equal(byId["hr-private-documents"].status,"partial");
 assert.ok(byId["module-community"].missingKeys.includes("BARKALMO_MODULE_COMMUNITY_UPSTREAM"));
 assert.equal(byId["module-code-studio"],undefined);
 assert.equal(byId["module-database"].status,"needs_configuration");
 assert.ok(byId["commerce-sms"].missingKeys.includes("AT_USERNAME"));
 assert.ok(!JSON.stringify(rows).includes("scanner-secret"));
});
test("integration readiness distinguishes partial configuration from verified live connectivity",()=>{
 const rows=getIntegrationReadiness({BARKALMO_AI_ENGINE_URL:"https://ai.example",BARKALMO_AI_APP_ID:"ecosystem"});
 const ai=rows.find(row=>row.id==="barkalmo-ai");
 assert.equal(ai.status,"partial");
 assert.equal(ai.configuredCount,2);
 assert.equal(ai.requiredCount,4);
});
test("readiness endpoint states that its inventory is configuration presence only",async()=>{
 const route=ecosystemRoutes.find(x=>x.id==="admin-ecosystem-integrations");
 const dispatch=createIntegrationReadinessDispatch({env:{BARKALMO_DATABASE_URL:"postgres://secret"},resolveAccess:async()=>({capabilities:["admin:integrations:manage"]})});
 const response=await dispatch(route,{identity:{subject:actor},method:"GET"});
 const payload=await response.json();
 assert.equal(response.status,200);
 assert.match(payload.disclaimer,/does not test live provider connectivity/i);
 assert.ok(!JSON.stringify(payload).includes("postgres://secret"));
});

test("Community Hub and LMS SSO remain blocked until both callback allowlists and private client secrets are configured",()=>{
 const empty=Object.fromEntries(getIntegrationReadiness({}).map(row=>[row.id,row]));
 for(const id of ["community-sso","lms-school-sso"]){
  assert.equal(empty[id].status,"needs_configuration");
  assert.equal(empty[id].configuredCount,0);
 }
 const configured=Object.fromEntries(getIntegrationReadiness({
  BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB:"https://community.example.test/auth/callback",
  BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB:"community-private-secret",
  BARKALMO_SSO_REDIRECTS__LMS_SCHOOL:"https://school.example.test/auth/callback",
  BARKALMO_SSO_CLIENT_SECRET__LMS_SCHOOL:"school-private-secret",
  BARKALMO_MODULE_COMMUNITY_UPSTREAM:"https://community.example.test",
  BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM:"https://school.example.test"
 }).map(row=>[row.id,row]));
 assert.equal(configured["community-sso"].status,"configured");
 assert.equal(configured["lms-school-sso"].status,"configured");
 assert.equal(configured["module-community"].status,"configured");
 assert.equal(configured["module-lms-school"].status,"configured");
 assert.ok(!JSON.stringify(Object.values(configured).filter(row=>["community-sso","lms-school-sso"].includes(row.id))).includes("private-secret"));
});
test("Community and LMS readiness inventory preserves product-owned data boundaries",()=>{
 const rows=getIntegrationReadiness({});
 assert.match(rows.find(row=>row.id==="community-sso").description,/central Ecosystem identity with Community domain data isolated in the shared project/);
 assert.match(rows.find(row=>row.id==="lms-school-sso").description,/central Ecosystem identity with school memberships and tenant data isolated in the shared project/);
 assert.match(rows.find(row=>row.id==="module-community").description,/Temporary legacy Community upstream bridge/);
 assert.match(rows.find(row=>row.id==="module-lms-school").description,/Temporary legacy LMS upstream bridge/);
});

test("payment readiness reports encryption, vault, provider and schema without secrets",async()=>{
 const route=ecosystemRoutes.find(x=>x.id==="admin-ecosystem-integrations");
 const secret="do-not-return-this-secret";
 const dispatch=createIntegrationReadinessDispatch({
  env:{BARKALMO_HR_BENEFICIARY_TOKEN_KEY:secret},
  resolveAccess:async()=>({capabilities:["admin:integrations:manage"]}),
  getPaymentReadiness:async()=>({
   encryption:{status:"configured",detail:"Valid key present; value hidden."},
   vault:{status:"needs_configuration",detail:"Vault adapter missing."},
   payoutProvider:{status:"not_connected",detail:"No payout provider adapter."},
   schema:{status:"needs_migration",detail:"Encrypted column missing."}
  })
 });
 const response=await dispatch(route,{identity:{subject:actor},method:"GET"});
 const payload=await response.json();
 assert.equal(response.status,200);
 assert.equal(payload.paymentReadiness.encryption.status,"configured");
 assert.equal(payload.paymentReadiness.payoutProvider.status,"not_connected");
 assert.equal(payload.paymentReadiness.schema.status,"needs_migration");
 assert.ok(!JSON.stringify(payload).includes(secret));
});
