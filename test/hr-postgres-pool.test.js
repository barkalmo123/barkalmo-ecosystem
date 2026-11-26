import test from "node:test";
import assert from "node:assert/strict";
import {createHrPostgresPool} from "../src/hr/postgres-pool.js";
function FakePool(options){this.options=options;this.on=()=>{};}
const CA="-----BEGIN CERTIFICATE-----test-ca-----END CERTIFICATE-----";
test("HR pool requires its own PostgreSQL URL and never accepts central URL as fallback",()=>{
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_DATABASE_URL:"postgres://user:pass@host/postgres",BARKALMO_HR_DATABASE_SSL_CA:CA}}),/BARKALMO_HR_DATABASE_URL or all of BARKALMO_HR_DATABASE_HOST/);
});
test("HR pool enforces TLS and uses a bounded free-tier connection pool",()=>{
 const pool=createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_URL:"postgres://user:pass@host:5432/postgres?sslmode=require",BARKALMO_HR_DATABASE_SSL_CA:CA}});
 assert.equal(pool.options.max,3);assert.equal(pool.options.ssl.rejectUnauthorized,true);assert.equal(pool.options.ssl.ca,CA);assert.equal(pool.options.allowExitOnIdle,true);
});
test("HR pool rejects disabled TLS",()=>{
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_URL:"postgres://user:pass@host/postgres?sslmode=disable",BARKALMO_HR_DATABASE_SSL_CA:CA}}),/TLS is mandatory/);
});

test("HR pool builds a bounded TLS session-pooler URL from separately stored credentials",()=>{
 const pool=createHrPostgresPool({Pool:FakePool,env:{
  BARKALMO_HR_DATABASE_HOST:"aws-1-eu-west-1.pooler.supabase.com",
  BARKALMO_HR_DATABASE_USER:"barkalmo_hr_runtime.projectref",
  BARKALMO_HR_DATABASE_PASSWORD:"secret-with-safe-characters",BARKALMO_HR_DATABASE_SSL_CA:CA
 }});
 assert.match(pool.options.connectionString,/barkalmo_hr_runtime\.projectref/);
 assert.match(pool.options.connectionString,/aws-1-eu-west-1\.pooler\.supabase\.com:5432\/postgres/);
 assert.equal(pool.options.ssl.rejectUnauthorized,true);assert.equal(pool.options.max,3);
});
test("HR pool refuses incomplete or non-Supabase host component configuration",()=>{
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_USER:"u",BARKALMO_HR_DATABASE_PASSWORD:"p",BARKALMO_HR_DATABASE_SSL_CA:CA}}),/all of BARKALMO_HR_DATABASE_HOST/);
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_HOST:"localhost",BARKALMO_HR_DATABASE_USER:"u",BARKALMO_HR_DATABASE_PASSWORD:"p",BARKALMO_HR_DATABASE_SSL_CA:CA}}),/exact Supabase shared session-pooler/);
});
test("HR pool prefers the established full URL when future component credentials are also staged",()=>{
 const pool=createHrPostgresPool({Pool:FakePool,env:{
  BARKALMO_HR_DATABASE_URL:"postgres://existing:secret@existing-host/postgres",
  BARKALMO_HR_DATABASE_HOST:"aws-1-eu-west-1.pooler.supabase.com",
  BARKALMO_HR_DATABASE_USER:"future-user",BARKALMO_HR_DATABASE_PASSWORD:"future-pass",BARKALMO_HR_DATABASE_SSL_CA:CA
 }});
 assert.match(pool.options.connectionString,/existing-host/);
 assert.doesNotMatch(pool.options.connectionString,/aws-1-eu-west-1/);
});

test("HR pool requires the verified Supabase CA instead of disabling certificate validation",()=>{
 assert.throws(()=>createHrPostgresPool({Pool:FakePool,env:{BARKALMO_HR_DATABASE_URL:"postgres://user:pass@host/postgres"}}),{code:"HR_DATABASE_CA_REQUIRED"});
});
