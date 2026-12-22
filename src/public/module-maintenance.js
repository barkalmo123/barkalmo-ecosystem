const params=new URLSearchParams(location.search);
const moduleId=params.get("module")||"";
let returnTo="/digital/";try{const candidate=new URL(params.get("returnTo")||"/digital/",location.origin);if(candidate.origin===location.origin)returnTo=candidate.pathname+candidate.search+candidate.hash;}catch{}
const API_BASE=(window.BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com").replace(/\/$/,"");
let returnAt=params.get("returnAt")||null,lastState=null;
const $=id=>document.getElementById(id);
function setText(id,value){$(id).textContent=value;}
function format(ms){const seconds=Math.max(0,Math.floor(ms/1000)),days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;return (days?days+"d ":"")+String(hours).padStart(2,"0")+":"+String(minutes).padStart(2,"0")+":"+String(secs).padStart(2,"0");}
function drawTimer(){if(!returnAt){setText("timer","No estimated return time");setText("hint","Please check again later. Availability changes only when Superadmin updates the service.");return;}const target=new Date(returnAt).getTime(),remaining=target-Date.now();if(!Number.isFinite(target)){setText("timer","Schedule unavailable");setText("hint","Please check again later.");return;}if(remaining<=0){setText("timer","Scheduled return time reached");setText("hint","The module remains unavailable until Superadmin explicitly re-enables it.");return;}setText("timer",format(remaining));setText("hint","Estimated review time. The countdown does not automatically reopen the service.");}
async function refresh(){if(!moduleId){setText("title","Service unavailable");setText("message","The requested module could not be identified.");return;}try{const response=await fetch(API_BASE+"/v1/public/module-availability/"+encodeURIComponent(moduleId),{headers:{accept:"application/json"},cache:"no-store"});if(!response.ok)throw new Error("Availability status is temporarily unavailable.");const envelope=await response.json(),state=envelope.data??envelope;lastState=state;if(state.allowed){location.replace(returnTo);return;}returnAt=state.returnAt||returnAt;setText("title",(state.label||moduleId)+" is temporarily unavailable");setText("message",state.message||"This service is temporarily unavailable while its availability is reviewed.");drawTimer();}catch{setText("message","We could not retrieve the latest service status. Please try again shortly.");drawTimer();}}
$("retry").addEventListener("click",refresh);
setInterval(drawTimer,1000);
setInterval(refresh,30000);
refresh();
