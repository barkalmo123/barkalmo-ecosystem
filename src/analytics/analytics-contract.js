const MODULE_ID=/^[a-z0-9][a-z0-9-]{1,79}$/;
const METRIC_KEY=/^[a-z][a-z0-9_.-]{1,99}$/;
const CURRENCY=/^[A-Z]{3}$/;
const MODES=new Set(["public","preview","admin_only","off"]);
const QUALITY=new Set(["verified","estimated","incomplete","unavailable"]);
const AGGREGATIONS=new Set(["sum","last","average","min","max"]);
const PERIODS=new Set(["day","month","year"]);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const record=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const date=value=>{const parsed=new Date(value);return Number.isFinite(parsed.getTime())?parsed:null;};
const finite=value=>typeof value==="number"&&Number.isFinite(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const PRIVATE_DIMENSION=/(^|_)(name|email|phone|mobile|address|national_id|identity|password|token|secret|credential|customer_id|user_id|account_number)(_|$)/i;

/** Privacy-minimized metric facts only. Never submit names, emails, phone numbers,
 * message contents, payment credentials or raw customer records. */
export function normalizeAnalyticsFact(input){
 if(!record(input))fail("INVALID_FACT","A metric fact object is required.");
 const observedAt=date(input.observedAt);
 if(typeof input.moduleId!=="string"||!MODULE_ID.test(input.moduleId))fail("INVALID_MODULE","A valid moduleId is required.");
 if(typeof input.sourceId!=="string"||!MODULE_ID.test(input.sourceId))fail("INVALID_SOURCE","A valid sourceId is required.");
 if(typeof input.metricKey!=="string"||!METRIC_KEY.test(input.metricKey))fail("INVALID_METRIC","A valid metricKey is required.");
 if(!finite(input.value))fail("INVALID_VALUE","Metric value must be finite.");
 if(!observedAt)fail("INVALID_TIMESTAMP","observedAt must be a valid timestamp.");
 const currency=input.currency??null;
 if(currency!==null&&(typeof currency!=="string"||!CURRENCY.test(currency)))fail("INVALID_CURRENCY","Currency must be an ISO 4217 code.");
 const quality=QUALITY.has(input.quality)?input.quality:"incomplete";
 const aggregation=input.aggregation;
 if(!AGGREGATIONS.has(aggregation))fail("INVALID_AGGREGATION","Each metric must declare sum, last, average, min or max aggregation.");
 const dimensions={};
 if(record(input.dimensions))for(const [key,value] of Object.entries(input.dimensions)){
  if(!/^[a-z][a-z0-9_]{0,39}$/.test(key)||PRIVATE_DIMENSION.test(key)||!(typeof value==="string"||typeof value==="number"||typeof value==="boolean"))continue;
  if(typeof value==="string"&&value.length>100)continue;
  dimensions[key]=value;
 }
 return Object.freeze({moduleId:input.moduleId,sourceId:input.sourceId,metricKey:input.metricKey,value:input.value,currency,observedAt:observedAt.toISOString(),quality,aggregation,dimensions:Object.freeze(dimensions),recordCount:integer(input.recordCount)?input.recordCount:null});
}
export function normalizeAnalyticsFilters(input={}){
 if(!record(input))fail("INVALID_FILTERS","Filters must be an object.");
 const from=input.from?date(input.from):null,to=input.to?date(input.to):null;
 if(to&&typeof input.to==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(input.to))to.setUTCHours(23,59,59,999);
 if(input.from&&!from||input.to&&!to)fail("INVALID_DATE_RANGE","Date filters must be valid dates.");
 if(from&&to&&from>to)fail("INVALID_DATE_RANGE","The start date must not be after the end date.");
 const period=input.period??"day";
 if(!PERIODS.has(period))fail("INVALID_PERIOD","Period must be day, month, or year.");
 if(input.moduleIds!==undefined&&!Array.isArray(input.moduleIds))fail("INVALID_MODULES","Module filters must be an array.");
 const moduleIds=input.moduleIds===undefined?null:[...new Set(input.moduleIds)];
 if(moduleIds!==null&&(moduleIds.some(id=>typeof id!=="string"||!MODULE_ID.test(id))))fail("INVALID_MODULES","Module filters are invalid.");
 const query=typeof input.query==="string"?input.query.trim().slice(0,120):"";
 const dimensions=record(input.dimensions)?Object.freeze({...input.dimensions}):Object.freeze({});
 return Object.freeze({from:from?.toISOString()??null,to:to?.toISOString()??null,period,moduleIds,query,dimensions});
}
function bucketKey(timestamp,period){const d=new Date(timestamp);if(period==="year")return String(d.getUTCFullYear());if(period==="month")return d.toISOString().slice(0,7);return d.toISOString().slice(0,10);}
function matches(fact,filters){
 if(filters.from&&fact.observedAt<filters.from)return false;if(filters.to&&fact.observedAt>filters.to)return false;
 if(filters.moduleIds&&!filters.moduleIds.includes(fact.moduleId))return false;
 if(filters.query&&!([fact.moduleId,fact.sourceId,fact.metricKey,...Object.entries(fact.dimensions).flat()].join(" ").toLowerCase().includes(filters.query.toLowerCase())))return false;
 return Object.entries(filters.dimensions).every(([key,value])=>fact.dimensions[key]===value);
}
function project(points,horizon){
 const n=points.length;if(n<3)return {status:"insufficient_history",values:[],method:"linear_trend",historyPoints:n};
 const ys=points.map(p=>p.value),mean=ys.reduce((a,b)=>a+b,0)/n,xs=ys.map((_,i)=>i),meanX=(n-1)/2;
 const denom=xs.reduce((s,x)=>s+(x-meanX)**2,0),slope=denom?xs.reduce((s,x,i)=>s+(x-meanX)*(ys[i]-mean),0)/denom:0,intercept=mean-slope*meanX;
 const fitted=xs.map(x=>intercept+slope*x),ssTot=ys.reduce((s,y)=>s+(y-mean)**2,0),ssRes=ys.reduce((s,y,i)=>s+(y-fitted[i])**2,0),r2=ssTot===0?1:Math.max(0,Math.min(1,1-ssRes/ssTot));
 return {status:"projected",values:Array.from({length:horizon},(_,i)=>({step:i+1,value:Math.max(0,intercept+slope*(n+i))})),method:"ordinary_least_squares_linear_trend",historyPoints:n,fitR2:Number(r2.toFixed(4)),disclaimer:"Directional estimate based on historical observations; not a guarantee."};
}
export function buildAnalyticsReport({facts=[],filters={},projectionPeriods=3}={}){
 if(!Array.isArray(facts))fail("INVALID_FACTS","facts must be an array.");
 if(!Number.isInteger(projectionPeriods)||projectionPeriods<0||projectionPeriods>24)fail("INVALID_HORIZON","projectionPeriods must be between 0 and 24.");
 const selected=facts.map(normalizeAnalyticsFact).filter(x=>matches(x,normalizeAnalyticsFilters(filters)));
 const f=normalizeAnalyticsFilters(filters),buckets=new Map(),modules=new Map(),quality={verified:0,estimated:0,incomplete:0,unavailable:0};
 for(const fact of selected){
  const key=fact.moduleId+"|"+fact.metricKey+"|"+(fact.currency??"")+"|"+fact.aggregation+"|"+bucketKey(fact.observedAt,f.period);
  const current=buckets.get(key)??{moduleId:fact.moduleId,metricKey:fact.metricKey,currency:fact.currency,aggregation:fact.aggregation,period:bucketKey(fact.observedAt,f.period),value:fact.value,observations:0,quality:new Set(),latestAt:null,sum:0};
  current.sum+=fact.value;current.observations++;
  if(fact.aggregation==="last"&&(!current.latestAt||fact.observedAt>=current.latestAt)){current.value=fact.value;current.latestAt=fact.observedAt;}
  else if(fact.aggregation==="sum")current.value=current.sum;
  else if(fact.aggregation==="average")current.value=current.sum/current.observations;
  else if(fact.aggregation==="min")current.value=Math.min(current.value,fact.value);
  else if(fact.aggregation==="max")current.value=Math.max(current.value,fact.value);
  current.quality.add(fact.quality);buckets.set(key,current);
  const mod=modules.get(fact.moduleId)??{moduleId:fact.moduleId,observations:0,metrics:new Set(),latestAt:null};
  mod.observations++;mod.metrics.add(fact.metricKey);if(!mod.latestAt||fact.observedAt>mod.latestAt)mod.latestAt=fact.observedAt;modules.set(fact.moduleId,mod);quality[fact.quality]++;
 }
 const series=[...buckets.values()].map(x=>({...x,quality:[...x.quality].sort()})).sort((a,b)=>a.period.localeCompare(b.period)||a.moduleId.localeCompare(b.moduleId)||a.metricKey.localeCompare(b.metricKey));
 const grouped=new Map();for(const point of series){const key=point.moduleId+"|"+point.metricKey+"|"+(point.currency??"")+"|"+point.aggregation;const list=grouped.get(key)??[];list.push(point);grouped.set(key,list);}
 const projections=[...grouped.entries()].map(([key,points])=>({key,...project(points.map(p=>({value:p.value})),projectionPeriods)}));
 const moduleSummaries=[...modules.values()].map(x=>({...x,metrics:[...x.metrics].sort()})).sort((a,b)=>a.moduleId.localeCompare(b.moduleId));
 return Object.freeze({generatedAt:new Date().toISOString(),filters:f,summary:{factCount:selected.length,moduleCount:moduleSummaries.length,seriesCount:series.length,quality},modules:moduleSummaries,series,projections,integrity:{allFactsNormalized:true,personalDataIncluded:false,sourceAttributionRequired:true}});
}
export function evaluateModuleAvailability({mode="public",actor={authenticated:false,isSuperAdmin:false},returnAt=null,now=new Date()}={}){
 if(!MODES.has(mode))fail("INVALID_MODULE_MODE","Unsupported module availability mode.");
 const current=date(now),reopen=returnAt===null?null:date(returnAt);
 if(!current||returnAt!==null&&!reopen)fail("INVALID_RETURN_TIME","now and returnAt must be valid timestamps.");
 if(reopen&&reopen<=current)fail("INVALID_RETURN_TIME","returnAt must be in the future.");
 const isAdmin=actor?.isSuperAdmin===true,isAuthenticated=actor?.authenticated===true;
 let allowed=false,experience="unavailable",reason="MODULE_OFF";
 if(mode==="public"){allowed=true;experience="full";reason="PUBLIC";}
 else if(mode==="preview"){allowed=true;experience="preview";reason="PREVIEW_ONLY";}
 else if(mode==="admin_only"&&isAdmin){allowed=true;experience="full";reason="ADMIN_ONLY";}
 else if(mode==="admin_only")reason="ADMIN_ONLY";
 const countdown=(!allowed&&reopen)?Math.max(0,reopen.getTime()-current.getTime()):null;
 return Object.freeze({allowed,experience,reason,maintenancePage:!allowed,returnAt:reopen?.toISOString()??null,countdownMs:countdown,authenticated:isAuthenticated,superAdmin:isAdmin});
}
export const ANALYTICS_PERIODS=Object.freeze([...PERIODS]);
export const ANALYTICS_AGGREGATIONS=Object.freeze([...AGGREGATIONS]);
export const MODULE_AVAILABILITY_MODES=Object.freeze([...MODES]);
