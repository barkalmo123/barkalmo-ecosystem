import {normalizeAnalyticsFact} from "./analytics-contract.js";

const ALL_MODULES=Object.freeze(["business-commerce","academy","barkalmo-ai","code-studio","cinema-studio","community","barkalmo-connect","careers","investor-platform","lms-school","professional-services","hybrid-cyber","ride","website-builder","finance","hr"]);
const POSTGRES_MODULES=Object.freeze(ALL_MODULES.filter(id=>id!=="barkalmo-connect"&&id!=="hr"));

function inclusiveUpperBound(value){
 if(typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value))return new Date(value+"T23:59:59.999Z").toISOString();
 return value??null;
}

export function createPostgresAnalyticsFactLoader({pool,externalLoaders={}}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL query pool is required.");
 return async function loadAnalyticsFacts({moduleIds=null,from=null,to=null,departmentIds=null}={}){
  const requested=moduleIds===null?ALL_MODULES:moduleIds;
  if(!Array.isArray(requested)||requested.length===0)throw Object.assign(new Error("An explicit module scope is required."),{code:"INVALID_MODULE_SCOPE"});
  const facts=[],coverage=[];
  for(const moduleId of requested){
   const externalLoader=externalLoaders?.[moduleId];
   if(typeof externalLoader==="function"){
    try{
     const remote=await externalLoader({from,to});
     if(!remote||!Array.isArray(remote.facts))throw new Error("External analytics source returned an invalid payload.");
     const normalized=remote.facts.map(fact=>normalizeAnalyticsFact({...fact,moduleId,sourceId:"connect-operational",currency:null,quality:"verified",aggregation:"sum",dimensions:{}}));
     facts.push(...normalized);
     coverage.push(remote.coverage??{moduleId,status:normalized.length?"available":"available_no_observations",sourceCount:1,observationCount:normalized.length});
    }catch{
     coverage.push({moduleId,status:"unavailable",reason:"SOURCE_QUERY_FAILED",sourceCount:1,observationCount:0});
    }
    continue;
   }
   if(!POSTGRES_MODULES.includes(moduleId)){
    coverage.push({moduleId,status:"unavailable",reason:moduleId==="hr"?"SOURCE_ISOLATED_HR_DATABASE":"SOURCE_ADAPTER_NOT_CONFIGURED",sourceCount:0,observationCount:0});
    continue;
   }
   try{
    const result=await pool.query(
     "select module_id,source_id,metric_key,observed_at,value,currency,department_id from analytics_private.read_module_analytics($1::text[],$2::timestamptz,$3::timestamptz,$4::text[])",
     [[moduleId],from??null,inclusiveUpperBound(to),departmentIds??null]
    );
    const rows=result.rows??[];
    for(const row of rows){
     const departmentId=typeof row.department_id==="string"?row.department_id:null;
     facts.push(normalizeAnalyticsFact({
      moduleId:row.module_id,sourceId:row.source_id,metricKey:row.metric_key,
      value:Number(row.value),currency:row.currency??null,
      observedAt:new Date(row.observed_at).toISOString(),quality:"verified",aggregation:"sum",
      dimensions:departmentId?{department_id:departmentId}:{}
     }));
    }
    coverage.push({moduleId,status:rows.length?"available":"available_no_observations",sourceCount:1,observationCount:rows.length});
   }catch{
    coverage.push({moduleId,status:"unavailable",reason:"SOURCE_QUERY_FAILED",sourceCount:1,observationCount:0});
   }
  }
  Object.defineProperty(facts,"coverage",{value:Object.freeze(coverage),enumerable:false});
  return facts;
 };
}
export const POSTGRES_ANALYTICS_SOURCE_MODULES=Object.freeze(POSTGRES_MODULES);
