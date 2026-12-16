import pg from "pg";
import { createPlatformPostgresPool } from "../platform/postgres-pool.js";
import { createPostgresSubscriptionLifecycleWorker } from "../billing/postgres-subscription-lifecycle-worker.js";

const pool=createPlatformPostgresPool({Pool:pg.Pool,env:process.env});
const worker=createPostgresSubscriptionLifecycleWorker({pool});
const interval=Number(process.env.BARKALMO_AI_SUBSCRIPTION_LIFECYCLE_INTERVAL_MS||60000);
if(!Number.isInteger(interval)||interval<10000||interval>3600000)throw new Error("BARKALMO_AI_SUBSCRIPTION_LIFECYCLE_INTERVAL_MS must be 10000..3600000.");
let stopped=false,running=false,timer=null;
async function tick(){
 if(stopped||running)return;
 running=true;
 try{
  const result=await worker.runOnce();
  if(result.processed)console.info("Barkalmo AI subscription lifecycle batch",result);
 }catch(error){console.error("Barkalmo AI subscription lifecycle worker failed",{code:typeof error?.code==="string"?error.code:"WORKER_FAILED"});}
 finally{running=false;if(!stopped)timer=setTimeout(tick,interval);}
}
async function shutdown(){
 stopped=true;if(timer)clearTimeout(timer);
 while(running)await new Promise(resolve=>setTimeout(resolve,25));
 await pool.end();
}
process.once("SIGTERM",()=>void shutdown().then(()=>process.exit(0)));
process.once("SIGINT",()=>void shutdown().then(()=>process.exit(0)));
void tick();
