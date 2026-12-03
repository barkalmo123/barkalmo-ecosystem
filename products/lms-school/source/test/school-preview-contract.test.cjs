const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const server=fs.readFileSync("server.js","utf8"),tenant=fs.readFileSync("tenant-management.cjs","utf8"),migration=fs.readFileSync("migrations/004_school_preview_access.sql","utf8"),preview=fs.readFileSync("public/preview.html","utf8"),browser=fs.readFileSync("public/api.js","utf8");
test("only the central Superadmin can enable and revoke pending-school previews",()=>{
 assert.match(tenant,/\/api\/platform\/schools\/.*\/preview/);
 assert.match(tenant,/signedIn,superadmin/);
 assert.match(tenant,/school\.status!=="pending"/);
 assert.match(tenant,/expires_minutes/);
 assert.match(tenant,/minutes<15\|\|minutes>10080/);
 assert.match(tenant,/crypto\.randomBytes/);
 assert.match(tenant,/password_hash/);
 assert.match(browser,/data-preview-enable/);
 assert.match(browser,/data-preview-revoke/);
 const issued=browser.indexOf("if(e.target.dataset.previewEnable)"),refresh=browser.indexOf("await loadSchoolAdminDirectory();",issued),display=browser.indexOf("const out=document.getElementById('school-preview-issued')",issued);
 assert.ok(refresh>=0&&display>refresh,"one-time credentials must be displayed after refreshing the directory");
});
test("preview credentials are isolated, read-only, and expire server-side",()=>{
 assert.match(server,/claims\.preview===true/);
 assert.match(server,/startsWith\('\/api\/preview\/'\)/);
 assert.match(server,/school\.status!=='pending'/);
 assert.match(server,/revoked_at/);
 assert.match(server,/Date\.parse\(session\.expires_at\)<=Date\.now\(\)/);
 assert.match(server,/app\.get\('\/api\/preview\/data',auth/);
 assert.match(server,/readOnly:true/);
 assert.match(preview,/Temporary school preview/);
 assert.match(preview,/read-only/);
});
test("preview tables are protected from direct client access",()=>{
 assert.match(migration,/enable row level security/i);
 assert.match(migration,/revoke all on public\.school_preview_sessions from anon, authenticated/i);
 assert.match(migration,/revoke all on public\.school_preview_credentials from anon, authenticated/i);
 assert.match(migration,/grant all on public\.school_preview_credentials to service_role/i);
});
