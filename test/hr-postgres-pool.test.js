import test from "node:test";
import assert from "node:assert/strict";
import {createHrPostgresPool} from "../src/hr/postgres-pool.js";
function FakePool(options){this.options=options;this.on=()=>{};}
test("HR pool requires its own PostgreSQL URL and never accepts central URL as fallback",()=>{
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_DATABASE_URL:"postgres://user:pass@host/postgres"}}),/BARKALMO_HR_DATABASE_URL is required/);
});
test("HR pool enforces TLS and uses a bounded free-tier connection pool",()=>{
 const pool=createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_URL:"postgres://user:pass@host:5432/postgres?sslmode=require",BARKALMO_HR_DATABASE_SSL_CA:"test-ca"}});
 assert.equal(pool.options.max,3);assert.equal(pool.options.ssl.rejectUnauthorized,true);assert.equal(pool.options.ssl.ca,"test-ca");assert.equal(pool.options.allowExitOnIdle,true);
});
test("HR pool rejects disabled TLS",()=>{
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_URL:"postgres://user:pass@host/postgres?sslmode=disable"}}),/TLS is mandatory/);
});
