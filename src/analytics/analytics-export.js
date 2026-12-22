const FORMATS=new Set(["json","csv"]);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const safeCell=value=>{
 const text=value===null||value===undefined?"":typeof value==="object"?JSON.stringify(value):String(value);
 return /^[=+@\\-\\t\\r]/.test(text)?"'"+text:text;
};
const csvCell=value=>'"'+safeCell(value).replaceAll('"','""')+'"';
const columns=["moduleId","metricKey","currency","aggregation","period","value","observations","quality","latestAt"];
export function buildAnalyticsExport(report,{format="json"}={}){
 if(!report||typeof report!=="object"||!report.summary||!Array.isArray(report.series)||!report.filters||!report.integrity)fail("INVALID_REPORT","A normalized analytics report is required.");
 if(!FORMATS.has(format))fail("UNSUPPORTED_FORMAT","Analytics export supports JSON and CSV.");
 if(format==="json")return Object.freeze({format,mimeType:"application/json; charset=utf-8",fileExtension:"json",content:JSON.stringify({schemaVersion:1,...report},null,2)});
 const lines=[columns.map(csvCell).join(",")];
 for(const item of report.series){
  const row={...item,quality:Array.isArray(item.quality)?item.quality.join("|"):item.quality};
  lines.push(columns.map(key=>csvCell(row[key])).join(","));
 }
 return Object.freeze({format,mimeType:"text/csv; charset=utf-8",fileExtension:"csv",content:lines.join("\r\n")+"\r\n"});
}
export const ANALYTICS_EXPORT_FORMATS=Object.freeze([...FORMATS]);
