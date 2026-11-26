export function startCommerceNotificationLoop({worker,intervalMs=30000,logger=console}={}){
 if(!worker||typeof worker.runOnce!=="function")throw new TypeError("Commerce notification worker is required.");
 if(!Number.isInteger(intervalMs)||intervalMs<5000||intervalMs>300000)throw new TypeError("Notification interval must be between 5 and 300 seconds.");
 let stopped=false,running=null,timer=null;
 const schedule=()=>{if(!stopped){timer=setTimeout(tick,intervalMs);timer.unref?.();}};
 const tick=async()=>{if(stopped)return;running=(async()=>{try{const r=await worker.runOnce();if(r.claimed)logger.info?.("Commerce notification batch completed",{claimed:r.claimed,sent:r.sent,failed:r.failed});}catch(e){logger.error?.("Commerce notification batch failed",{code:typeof e?.code==="string"?e.code:"WORKER_FAILED"});}})();try{await running;}finally{running=null;schedule();}};
 void tick();return Object.freeze({async stop(){stopped=true;if(timer)clearTimeout(timer);if(running)await running;}});
}
