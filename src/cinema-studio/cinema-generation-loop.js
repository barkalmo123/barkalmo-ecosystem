export function startCinemaGenerationLoop({worker,intervalMs=15000}={}) {
 if(!worker||typeof worker.runOnce!=="function")throw new TypeError("Cinema generation worker is required.");
 if(!Number.isInteger(intervalMs)||intervalMs<5000||intervalMs>300000)throw new TypeError("Cinema generation interval is invalid.");
 let stopped=false,running=false,timer=null;
 const tick=async()=>{if(stopped||running)return;running=true;try{await worker.runOnce();}catch(error){console.error("Cinema generation worker cycle failed",{code:typeof error?.code==="string"?error.code:"WORKER_FAILED"});}finally{running=false;if(!stopped)timer=setTimeout(tick,intervalMs);}};
 timer=setTimeout(tick,intervalMs);
 return Object.freeze({async stop(){stopped=true;if(timer)clearTimeout(timer);while(running)await new Promise(resolve=>setTimeout(resolve,25));}});
}
