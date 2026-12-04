const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('LMS central SSO uses a stable separate mapping and keeps school user IDs',()=>{
 const server=fs.readFileSync('server.js','utf8'),migration=fs.readFileSync('migrations/003_barkalmo_central_account_sso.sql','utf8');
 assert.match(server,/barkalmo_account_links/);assert.match(server,/barkalmo-lms-sso/);assert.match(server,/identity\.isSuperAdmin&&!existing/);assert.match(server,/USE_CENTRAL_ACCOUNT/);assert.match(server,/Central superadmin access has been revoked/);
 assert.match(migration,/ecosystem_account_id text primary key/);assert.match(migration,/user_id uuid not null unique references public\.users\(id\)/);
 assert.match(migration,/enable row level security/);assert.match(migration,/previous_role text/);assert.match(migration,/provisioned_by_central boolean/);
});
test('LMS central login callback validates state and PKCE before exchanging a code',()=>{
 const script=fs.readFileSync('public/barkalmo-sso.js','utf8');
 assert.match(script,/code_challenge/);assert.match(script,/tx\.state!==query\.get\(/);assert.match(script,/codeVerifier:tx\.verifier/);
 assert.match(script,/callbackPath="\/auth\/barkalmo\/callback"/);
 assert.match(script,/current\.pathname\.endsWith\(callbackPath\)/);
 assert.match(script,/new URL\(path,baseUri\)/);
});
test('existing LMS account linking requires a verified local login and authenticated link confirmation',()=>{
 const script=fs.readFileSync('public/barkalmo-sso.js','utf8');
 assert.match(script,/ACCOUNT_LINK_REQUIRED/);
 assert.match(script,/endpoint\("api\/login"\)/);
 assert.match(script,/authorization:"Bearer "\+local\.token/);
 assert.match(script,/endpoint\("api\/sso\/link-confirm"\)/);
 assert.match(script,/linked\.linked!==true/);
 assert.match(script,/Your school records and membership are preserved/);
 assert.doesNotMatch(script,/localStorage\.setItem\([^\n]*password/i);
});
