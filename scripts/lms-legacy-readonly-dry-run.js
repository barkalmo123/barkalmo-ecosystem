import pg from "pg";
import {collectLegacyLmsDryRun} from "../src/lms-school/legacy-dry-run.js";

const connectionString=process.env.LEGACY_LMS_DATABASE_URL;
if(!connectionString){
 console.error("Set LEGACY_LMS_DATABASE_URL to the legacy LMS PostgreSQL connection string. No database was contacted.");
 process.exitCode=2;
}else{
 const client=new pg.Client({connectionString,ssl:process.env.LEGACY_LMS_DATABASE_SSL==="disable"?false:{rejectUnauthorized:true},application_name:"barkalmo-lms-legacy-readonly-dry-run"});
 try{
  await client.connect();
  const report=await collectLegacyLmsDryRun(client);
  process.stdout.write(JSON.stringify(report,null,2)+"\n");
 }catch(error){
  console.error("Legacy LMS dry-run failed:",error?.code||"DATABASE_READ_FAILED");
  process.exitCode=1;
 }finally{
  await client.end().catch(()=>{});
 }
}
