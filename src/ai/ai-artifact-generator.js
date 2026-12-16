const MAX_TEXT=2_000_000;
const clean=value=>String(value??"").replace(/\r\n?/g,"\n");
const escapePdf=value=>clean(value).replace(/[^\x20-\x7e]/g,"?").replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");
function pdfDocument(title,body){
 const lines=(title+"\n\n"+body).split("\n").flatMap(line=>{const words=line.split(/\s+/),out=[];let current="";for(const word of words){if((current+" "+word).trim().length>88){out.push(current);current=word;}else current=(current+" "+word).trim();}out.push(current);return out;});
 const pages=[];for(let i=0;i<lines.length;i+=48)pages.push(lines.slice(i,i+48));if(!pages.length)pages.push([""]);
 const objects=[];const add=value=>(objects.push(value),objects.length);
 const catalogId=add("");const pagesId=add("");const fontId=add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");const pageIds=[];
 for(const page of pages){let stream="BT\n/F1 10 Tf\n50 790 Td\n14 TL\n";for(const line of page)stream+="("+escapePdf(line)+") Tj\nT*\n";stream+="ET";const streamId=add("<< /Length "+Buffer.byteLength(stream,"ascii")+" >>\nstream\n"+stream+"\nendstream");const pageId=add("<< /Type /Page /Parent "+pagesId+" 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 "+fontId+" 0 R >> >> /Contents "+streamId+" 0 R >>");pageIds.push(pageId);}
 objects[catalogId-1]="<< /Type /Catalog /Pages "+pagesId+" 0 R >>";objects[pagesId-1]="<< /Type /Pages /Kids ["+pageIds.map(id=>id+" 0 R").join(" ")+"] /Count "+pageIds.length+" >>";
 let output="%PDF-1.4\n%BAI\n";const offsets=[0];for(let i=0;i<objects.length;i++){offsets.push(Buffer.byteLength(output,"ascii"));output+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}const xref=Buffer.byteLength(output,"ascii");output+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n";for(let i=1;i<offsets.length;i++)output+=String(offsets[i]).padStart(10,"0")+" 00000 n \n";output+="trailer\n<< /Size "+(objects.length+1)+" /Root "+catalogId+" 0 R >>\nstartxref\n"+xref+"\n%%EOF";
 return Buffer.from(output,"ascii");
}
function csvDocument(rows){if(!Array.isArray(rows)||rows.length>20000)throw new TypeError("CSV output requires up to 20,000 rows.");const columns=rows.length&&rows.every(row=>row&&typeof row==="object"&&!Array.isArray(row))?[...new Set(rows.flatMap(row=>Object.keys(row)))].slice(0,100):null;const matrix=columns?[columns,...rows.map(row=>columns.map(key=>row[key]??""))]:rows;return matrix.map(row=>{if(!Array.isArray(row))throw new TypeError("CSV rows must be arrays or objects.");return row.map(value=>{const raw=typeof value==="object"&&value!==null?JSON.stringify(value):String(value??"");const safe=/^[=+@\t\r]/.test(raw)||/^-/.test(raw)?"\'"+raw:raw;return '"'+safe.replace(/"/g,'""')+'"';}).join(",");}).join("\r\n");}
export function generateAiArtifact({format,title="Barkalmo AI report",content,rows,data}={}){
 const kind=String(format||"").toLowerCase();let buffer,mimeType,extension;
 if(kind==="pdf"){const body=typeof content==="string"?content:JSON.stringify(data??content??{},null,2);if(body.length>MAX_TEXT)throw new RangeError("Document content exceeds the output limit.");buffer=pdfDocument(title,body);mimeType="application/pdf";extension="pdf";}
 else if(kind==="csv"){const csv=csvDocument(rows??data);buffer=Buffer.from(csv,"utf8");mimeType="text/csv";extension="csv";}
 else if(kind==="json"){const value=data??content;if(value===undefined)throw new TypeError("JSON output requires data.");buffer=Buffer.from(JSON.stringify(value,null,2),"utf8");mimeType="application/json";extension="json";}
 else if(kind==="markdown"||kind==="md"||kind==="txt"){const value=typeof content==="string"?content:JSON.stringify(data??content??{},null,2);if(value.length>MAX_TEXT)throw new RangeError("Document content exceeds the output limit.");buffer=Buffer.from(value,"utf8");mimeType=kind==="txt"?"text/plain":"text/markdown";extension=kind==="txt"?"txt":"md";}
 else throw Object.assign(new TypeError("Supported generated formats are PDF, CSV, JSON, Markdown and TXT."),{code:"UNSUPPORTED_ARTIFACT_FORMAT"});
 if(buffer.length>10_000_000)throw new RangeError("Generated artifact exceeds the 10 MB output limit.");return Object.freeze({filename:"barkalmo-ai-"+Date.now()+"."+extension,mimeType,data:buffer.toString("base64"),sizeBytes:buffer.length});
}
