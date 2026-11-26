export function startInvitationDeliveryLoop({worker,intervalMs=30000,logger=console}={}){
 if(!worker||typeof worker.runOnce!=="function")throw new TypeError("Invitation delivery worker is required.");
 if(!Number.isInteger(intervalMs)||intervalMs<5000||intervalMs>300000)throw new TypeError("Invitation delivery interval must be between 5 and 300 seconds.");
 let stopped=false,running=null,timer=null;
 const schedule=()=>{if(stopped)return;timer=setTimeout(tick,intervalMs);timer.unref?.();};
 const tick=async()=>{
  if(stopped)return;
  running=(async()=>{try{const result=await worker.runOnce();if(result.claimed)logger.info?.("Invitation delivery batch completed",{claimed:result.claimed,sent:result.sent,failed:result.failed});}catch(error){logger.error?.("Invitation delivery batch failed",{code:typeof error?.code==="string"?error.code:"WORKER_FAILED"});}})();
  try{await running;}finally{running=null;schedule();}
 };
 void tick();
 return Object.freeze({async stop(){stopped=true;if(timer)clearTimeout(timer);if(running)await running;}});
}
