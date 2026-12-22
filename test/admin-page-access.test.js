import test from "node:test";
import assert from "node:assert/strict";
import {adminPageCapabilities,canAccessAdminPage,isProtectedAdminDocument} from "../src/admin/admin-page-access.js";

test("central Control Centre document is restricted to super-admin with dashboard capability",()=>{
 assert.equal(isProtectedAdminDocument("/admin-dashboard.html"),true);
 assert.equal(canAccessAdminPage("/admin-dashboard.html",{roles:[{key:"super-admin"}],capabilities:["admin:dashboard:read"]}),true);
 assert.equal(canAccessAdminPage("/admin-dashboard.html",{roles:[{key:"hr-manager"}],capabilities:["admin:dashboard:read"]}),false);
 assert.equal(canAccessAdminPage("/admin-dashboard.html",{roles:[{key:"super-admin"}],capabilities:[]}),false);
 assert.equal(canAccessAdminPage("/admin-dashboard.html",null),false);
});

test("delegated admin documents require their own registered capability",()=>{
 assert.deepEqual(adminPageCapabilities("/admin-employees.html"),["hr:employees:read"]);
 assert.deepEqual(adminPageCapabilities("/admin-module-availability.html"),["admin:module-availability:manage"]);
 assert.deepEqual(adminPageCapabilities("/digital/admin-module-availability.html"),["admin:module-availability:manage"]);
 assert.equal(canAccessAdminPage("/admin-employees.html",{roles:[{key:"hr-manager"}],capabilities:["hr:employees:read"]}),true);
 assert.equal(canAccessAdminPage("/admin-employees.html",{roles:[{key:"customer"}],capabilities:["commerce:customer:workspace"]}),false);
});

test("unknown admin documents fail closed rather than inheriting a broad role",()=>{
 assert.equal(isProtectedAdminDocument("/admin-unknown.html"),true);
 assert.deepEqual(adminPageCapabilities("/admin-unknown.html"),[]);
 assert.equal(canAccessAdminPage("/admin-unknown.html",{roles:[{key:"super-admin"}],capabilities:["admin:dashboard:read"]}),false);
 assert.equal(isProtectedAdminDocument("/customer-dashboard.html"),false);
});
