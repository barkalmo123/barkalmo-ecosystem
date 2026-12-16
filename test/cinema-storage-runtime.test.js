import test from "node:test";
import assert from "node:assert/strict";
import {createCinemaStorageRuntime} from "../src/cinema-studio/cinema-storage-runtime.js";

const sharedEnv={BARKALMO_WEBSITE_ASSET_S3_ENDPOINT:"https://s3.example.test",BARKALMO_WEBSITE_ASSET_S3_REGION:"eu-west-1",BARKALMO_WEBSITE_ASSET_S3_BUCKET:"barkalmo-private",BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID:"test-access",BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY:"test-secret",BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE:"true",BARKALMO_WEBSITE_ASSET_S3_FORCE_PATH_STYLE:"true"};

test("Cinema Studio reuses the existing private Barkalmo website asset bucket",async()=>{const storage=await createCinemaStorageRuntime({env:sharedEnv});assert.equal(storage.configured,true);assert.equal(typeof storage.putGenerated,"function");assert.equal(typeof storage.createReadUrl,"function");storage.close?.();});
test("Cinema Studio refuses a shared bucket without explicit private confirmation",async()=>{await assert.rejects(()=>createCinemaStorageRuntime({env:{...sharedEnv,BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE:"false"}}),/private-bucket confirmation/);});
test("Cinema-specific storage settings take precedence over shared website storage",async()=>{const storage=await createCinemaStorageRuntime({env:{...sharedEnv,BARKALMO_CINEMA_S3_ENDPOINT:"https://cinema-s3.example.test",BARKALMO_CINEMA_S3_REGION:"eu-west-1",BARKALMO_CINEMA_S3_BUCKET:"cinema-private",BARKALMO_CINEMA_S3_ACCESS_KEY_ID:"cinema-access",BARKALMO_CINEMA_S3_SECRET_ACCESS_KEY:"cinema-secret",BARKALMO_CINEMA_S3_BUCKET_PRIVATE:"true"}});assert.equal(storage.configured,true);storage.close?.();});
