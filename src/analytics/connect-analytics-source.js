import {normalizeAnalyticsFact} from "./analytics-contract.js";

export function createConnectAnalyticsSource({fetchImpl=fetch,env=process.env}={}){
 if(typeof fetchImpl!=="function")throw new TypeError("fetchImpl is required.");
 return async function loadConnectAnalytics({from=null,to=null}={}){
  const token=String(env.BARKALMO_CONNECT_ANALYTICS_TOKEN||"").trim();
  if(!token)return {facts:[],coverage:{moduleId:"barkalmo-connect",status:"unavailable",reason:"CONNECT_ANALYTICS_NOT_CONFIGURED",sourceCount:1,observationCount:0}};
  let endpoint;
  try{
   endpoint=new URL(env.BARKALMO_CONNECT_ANALYTICS_URL||"https://barkalmo-connect.onrender.com/api/internal/ecosystem-analytics");
   if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password||endpoint.hash)throw new Error("HTTPS endpoint required.");
  }catch{
   return {facts:[],coverage:{moduleId:"barkalmo-connect",status:"unavailable",reason:"CONNECT_ANALYTICS_ENDPOINT_INVALID",sourceCount:1,observationCount:0}};
  }
  if(from)endpoint.searchParams.set("from",from);
  if(to)endpoint.searchParams.set("to",to);
  try{
   const response=await fetchImpl(endpoint,{method:"GET",headers:{accept:"application/json",authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(10000)});
   if(!response.ok)return {facts:[],coverage:{moduleId:"barkalmo-connect",status:"unavailable",reason:"CONNECT_ANALYTICS_UPSTREAM_UNAVAILABLE",sourceCount:1,observationCount:0}};
   const payload=await response.json();
   if(!payload||!Array.isArray(payload.facts)||payload.facts.length>20000)throw new Error("Invalid Connect analytics payload.");
   const facts=payload.facts.map(fact=>{
    if(!fact||typeof fact!=="object"||fact.moduleId!=="barkalmo-connect")throw new Error("Invalid Connect metric attribution.");
    return normalizeAnalyticsFact({...fact,moduleId:"barkalmo-connect",sourceId:"connect-operational",currency:null,quality:"verified",aggregation:"sum",dimensions:{}});
   });
   return {facts,coverage:{moduleId:"barkalmo-connect",status:facts.length?"available":"available_no_observations",sourceCount:1,observationCount:facts.length}};
  }catch{
   return {facts:[],coverage:{moduleId:"barkalmo-connect",status:"unavailable",reason:"CONNECT_ANALYTICS_UPSTREAM_UNAVAILABLE",sourceCount:1,observationCount:0}};
  }
 };
}
