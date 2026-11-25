import pg from "pg";
import {createPlatformPostgresPool} from "../platform/postgres-pool.js";
import {createInvitationTokenSealer} from "../identity/invitation-token-sealer.js";
import {createResendInvitationSender} from "../identity/resend-invitation-sender.js";
import {createInvitationDeliveryWorker} from "../identity/invitation-delivery-worker.js";

const env=process.env;
const pool=createPlatformPostgresPool({Pool:pg.Pool,env});
const sealer=createInvitationTokenSealer({key:env.BARKALMO_INVITATION_ENCRYPTION_KEY});
const sender=createResendInvitationSender({apiKey:env.RESEND_API_KEY,from:env.RESEND_FROM_EMAIL,appUrl:env.BARKALMO_PUBLIC_APP_URL});
const worker=createInvitationDeliveryWorker({pool,sealer,sender,appUrl:env.BARKALMO_PUBLIC_APP_URL});
let stopping=false,active=false;
process.on("SIGTERM",()=>{stopping=true;});
process.on("SIGINT",()=>{stopping=true;});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 while(!stopping){
  active=true;
  try{const result=await worker.runOnce();if(result.claimed)process.stdout.write(JSON.stringify({event:"invitation_delivery_batch",...result})+"\n");}
  catch(error){process.stderr.write(JSON.stringify({event:"invitation_delivery_worker_error",code:typeof error?.code==="string"?error.code:"WORKER_ERROR"})+"\n");}
  active=false;
  if(!stopping)await sleep(10000);
 }
 while(active)await sleep(100);
}finally{await pool.end();}
