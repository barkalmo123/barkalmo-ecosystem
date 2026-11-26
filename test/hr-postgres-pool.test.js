import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresHrPool} from "../src/hr/postgres-pool.js";
const ca="-----BEGIN CERTIFICATE-----\nTEST-CA\n-----END CERTIFICATE-----";
test("HR pool strips connection-string TLS overrides and applies its dedicated CA",()=>{
 let config;class Pool{constructor(value){config=value;}}
 const pool=createPostgresHrPool({PgPool:Pool,env:{BARKALMO_HR_DATABASE_URL:"postgresql://user:pass@hr-pooler.example.com:5432/postgres?sslmode=require&application_name=hr",BARKALMO_HR_DATABASE_SSL_CA:ca}});
 assert.ok(pool);assert.equal(config.max,3);assert.equal(config.ssl.ca,ca);assert.equal(config.ssl.rejectUnauthorized,true);
 const url=new URL(config.connectionString);assert.equal(url.searchParams.has("sslmode"),false);assert.equal(url.searchParams.get("application_name"),"hr");
});
test("HR pool requires its own URL and CA",()=>{
 class Pool{}
 assert.throws(()=>createPostgresHrPool({PgPool:Pool,env:{}}),{code:"HR_DATABASE_NOT_CONFIGURED"});
 assert.throws(()=>createPostgresHrPool({PgPool:Pool,env:{BARKALMO_HR_DATABASE_URL:"postgres://u:p@host:5432/postgres"}}),{code:"HR_DATABASE_CA_REQUIRED"});
});
test("HR pool rejects insecure URL TLS modes",()=>{
 class Pool{}
 assert.throws(()=>createPostgresHrPool({PgPool:Pool,env:{BARKALMO_HR_DATABASE_URL:"postgres://u:p@host:5432/postgres?sslmode=disable",BARKALMO_HR_DATABASE_SSL_CA:ca}}),{code:"HR_DATABASE_TLS_REQUIRED"});
});
test("HR pool rejects non-PostgreSQL URLs",()=>{
 class Pool{}
 assert.throws(()=>createPostgresHrPool({PgPool:Pool,env:{BARKALMO_HR_DATABASE_URL:"https://example.com/postgres",BARKALMO_HR_DATABASE_SSL_CA:ca}}),{code:"HR_DATABASE_URL_INVALID"});
});
