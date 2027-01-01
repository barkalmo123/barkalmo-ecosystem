const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');

test('Community restores the Account Centre session for its central API adapter',()=>{
 const script=fs.readFileSync('public/barkalmo-sso.js','utf8');
 const page=fs.readFileSync('public/index.html','utf8');
 assert.match(script,/barkalmo-auth-session/);
 assert.match(script,/window\.barkalmoAuth\s*=/);
 assert.match(script,/async getAccessToken\(\)/);
 assert.match(script,/startBarkalmoCommunity\(token, profile\)/);
 assert.match(page,/window\.barkalmoAuth/);
 assert.match(page,/getAccessToken/);
});

test('Community sign-in returns to the same module route after Account Centre authentication',()=>{
 const script=fs.readFileSync('public/barkalmo-sso.js','utf8');
 assert.match(script,/barkalmo-account-centre/);
 assert.match(script,/returnTo/);
 assert.match(script,/location\.assign\(url\.href\)/);
});

test('Community profile linking requires explicit existing-profile credentials',()=>{
 const script=fs.readFileSync('public/barkalmo-sso.js','utf8');
 assert.match(script,/COMMUNITY_PROFILE_LINK_REQUIRED/);
 assert.match(script,/existing Community password to verify ownership/);
 assert.match(script,/api\/community\/link/);
 assert.match(script,/api\/community\/me/);
});

test('Community accepts the Barkalmo portal origin for same-domain routing',()=>{
 const server=fs.readFileSync('server.js','utf8');
 assert.ok(server.includes("'https://barkalmo.co.ke'"));
 assert.ok(server.includes("'https://www.barkalmo.co.ke'"));
});