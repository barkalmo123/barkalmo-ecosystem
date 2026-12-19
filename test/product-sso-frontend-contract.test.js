import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Script} from "node:vm";

const files=[
 "products/community/source/server.js",
 "products/community/source/public/barkalmo-sso.js",
 "products/lms-school/source/server.js",
 "products/lms-school/source/public/barkalmo-sso.js",
 "products/lms-school/source/public/api.js"
];

test("Community and LMS SSO scripts and server adapters parse as JavaScript",()=>{
 for(const file of files){const source=readFileSync(new URL("../"+file,import.meta.url),"utf8");assert.doesNotThrow(()=>new Script(source,{filename:file}),file);}
});

test("Community and LMS SSO preserve product-local account and role ownership",()=>{
 const community=readFileSync(new URL("../products/community/source/server.js",import.meta.url),"utf8");
 const lms=readFileSync(new URL("../products/lms-school/source/server.js",import.meta.url),"utf8");
 const lmsMigration=readFileSync(new URL("../products/lms-school/source/migrations/002_barkalmo_central_account_sso.sql",import.meta.url),"utf8");
 assert.match(community,/barkalmo_account_id/);
 assert.match(community,/auth\.account\.link/);
 assert.match(lms,/barkalmo_account_links/);
 assert.match(lms,/barkalmo-lms-sso/);
 assert.match(lmsMigration,/references public\.users\(id\)/);
 assert.match(lmsMigration,/add column if not exists previous_role text/i);
 assert.match(lmsMigration,/add column if not exists provisioned_by_central boolean not null default false/i);
 assert.match(lms,/previous_role/);
 assert.match(lms,/provisioned_by_central/);
 assert.doesNotMatch(community,/lower\(email\).*barkalmo_account_id/);
});

test("Community uses the shared Account Centre session while LMS retains its product PKCE flow",()=>{
 const community=readFileSync(new URL("../products/community/source/public/barkalmo-sso.js",import.meta.url),"utf8");
 const lms=readFileSync(new URL("../products/lms-school/source/public/barkalmo-sso.js",import.meta.url),"utf8");
 assert.match(community,/window\.barkalmoAuth/);
 assert.match(community,/\/api\/community\/me/);
 assert.match(community,/\/api\/community\/link/);
 assert.match(community,/returnTo/);
 assert.doesNotMatch(community,/code_challenge|auth\/barkalmo\/callback|ACCOUNT_LINK_REQUIRED/);
 assert.match(lms,/code_challenge/);
 assert.match(lms,/state/);
 assert.match(lms,/auth\/barkalmo\/callback/);
 assert.match(lms,/ACCOUNT_LINK_REQUIRED/);
 const communityServer=readFileSync(new URL("../products/community/source/server.js",import.meta.url),"utf8");
 const lmsServer=readFileSync(new URL("../products/lms-school/source/server.js",import.meta.url),"utf8");
 assert.match(communityServer,/BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB\|\|E\.BARKALMO_SSO_CLIENT_SECRET/);
 assert.match(communityServer,/BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB\|\|E\.BARKALMO_SSO_REDIRECT_URI/);
 assert.match(lmsServer,/BARKALMO_SSO_CLIENT_SECRET__LMS_SCHOOL\|\|process\.env\.BARKALMO_SSO_CLIENT_SECRET/);
 assert.match(lmsServer,/BARKALMO_SSO_REDIRECTS__LMS_SCHOOL\|\|process\.env\.BARKALMO_SSO_REDIRECT_URI/);
});

test("Code Studio and Careers are registered in the Account Centre product sign-in flow",()=>{
 const portal=readFileSync(new URL("../src/auth/account-portal.js",import.meta.url),"utf8");
 const sso=readFileSync(new URL("../src/auth/product-sso.js",import.meta.url),"utf8");
 assert.match(portal,/\["community-hub","lms-school","code-studio","careers","connect"\]/);
 assert.match(portal,/VITE_BARKALMO_API_URL\|\|"https:\/\/barkalmo-ecosystem-api\.onrender\.com"/);
 assert.match(portal,/new URL\("\/api\/sso\/authorize",configuredApiBase\)/);
 assert.doesNotMatch(portal,/new URL\("\/api\/sso\/authorize",location\.origin\)/);
 assert.match(sso,/"code-studio":"CODE_STUDIO"/);
 assert.match(sso,/"careers":"CAREERS"/);
});

test("central SSO regression tests are included in the platform test command",()=>{
 const pkg=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
 assert.match(pkg.scripts["test:platform"],/test\/product-sso\.test\.js/);
 assert.match(pkg.scripts["test:platform"],/test\/product-sso-frontend-contract\.test\.js/);
});
