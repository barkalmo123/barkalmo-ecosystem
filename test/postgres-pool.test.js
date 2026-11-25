import test from "node:test";
import assert from "node:assert/strict";
import {createPlatformPostgresPool,checkDatabaseReadiness} from "../src/platform/postgres-pool.js";
test("creates a small TLS-verified PostgreSQL pool",()=>{let config;class Pool{constructor(value){config=value;}on(){}}const pool=createPlatformPostgresPool({Pool,env:{BARKALMO_DATABASE_URL:"postgresql://user:pass@pooler.example.com:5432/postgres?sslmode=require"}});assert.ok(pool);assert.equal(config.max,3);assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(new URL(config.connectionString).searchParams.has("sslmode"),false);assert.equal(config.connectionTimeoutMillis,10000);});
test("requires a backend connection URL",()=>{class Pool{}assert.throws(()=>createPlatformPostgresPool({Pool,env:{}}),/BARKALMO_DATABASE_URL is required/);});
test("rejects insecure TLS modes",()=>{class Pool{}assert.throws(()=>createPlatformPostgresPool({Pool,env:{BARKALMO_DATABASE_URL:"postgres://user:pass@db.example.com:5432/postgres?sslmode=disable"}}),/TLS is mandatory/);});
test("readiness check issues a minimal database query",async()=>{let sql;const result=await checkDatabaseReadiness({query:async q=>(sql=q,{rows:[{ready:1}]})});assert.equal(sql,"select 1 as ready");assert.deepEqual(result,{status:"ready"});});
