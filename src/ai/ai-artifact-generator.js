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

const xmlEscape=value=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");
const crc32=buffer=>{let crc=0xffffffff;for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;};
function zipPackage(files){
 const locals=[],centrals=[];let offset=0;const names=Object.keys(files);
 for(const name of names){const filename=Buffer.from(name,"utf8"),data=Buffer.from(files[name],"utf8"),crc=crc32(data);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);locals.push(local,filename,data);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x0800,8);central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);centrals.push(central,filename);offset+=local.length+filename.length+data.length;
 }
 const size=centrals.reduce((sum,item)=>sum+item.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(names.length,8);end.writeUInt16LE(names.length,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,...centrals,end]);
}
function columnName(number){let name="";while(number){const rem=(number-1)%26;name=String.fromCharCode(65+rem)+name;number=Math.floor((number-1)/26);}return name;}
function wordPackage(title,content){
 const paragraphs=String(content??"").split(/\r?\n/).map(line=>'<w:p><w:r><w:t xml:space="preserve">'+xmlEscape(line)+'</w:t></w:r></w:p>').join("");
 return zipPackage({
 "[Content_Types].xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 "_rels/.rels":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
 "word/document.xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>'+xmlEscape(title)+'</w:t></w:r></w:p>'+paragraphs+'<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>'
 });
}
function excelPackage(rows){
 if(!Array.isArray(rows)||rows.length>20000)throw new TypeError("XLSX output requires up to 20,000 rows.");
 const columns=rows.length&&rows.every(row=>row&&typeof row==="object"&&!Array.isArray(row))?[...new Set(rows.flatMap(row=>Object.keys(row)))].slice(0,100):null;
 const matrix=columns?[columns,...rows.map(row=>columns.map(key=>row[key]??""))]:rows;
 const cells=matrix.map((row,r)=>{if(!Array.isArray(row))throw new TypeError("XLSX rows must be arrays or objects.");return '<row r="'+(r+1)+'">'+row.map((value,c)=>{const ref=columnName(c+1)+(r+1),raw=typeof value==="object"&&value!==null?JSON.stringify(value):String(value??"");if(typeof value==="number"&&Number.isFinite(value))return '<c r="'+ref+'"><v>'+value+'</v></c>';return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xmlEscape(raw)+'</t></is></c>';}).join("")+'</row>';}).join("");
 return zipPackage({
 "[Content_Types].xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 "_rels/.rels":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 "xl/workbook.xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Barkalmo Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
 "xl/_rels/workbook.xml.rels":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 "xl/worksheets/sheet1.xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+cells+'</sheetData></worksheet>'
 });
}
function slidePackage(title,content){
 const lines=String(content??"").split(/\r?\n/).slice(0,80);
 const shapes=lines.map((line,index)=>'<p:sp><p:nvSpPr><p:cNvPr id="'+(index+2)+'" name="Text '+(index+1)+'"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="'+(1700000+index*330000)+'"/><a:ext cx="10000000" cy="280000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>'+xmlEscape(line)+'</a:t></a:r><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>').join("");
 return zipPackage({
 "[Content_Types].xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>',
 "_rels/.rels":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>',
 "ppt/presentation.xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="wide"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>',
 "ppt/_rels/presentation.xml.rels":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
 "ppt/slides/slide1.xml":'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvGrpSpPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="914400" y="500000"/><a:ext cx="10000000" cy="900000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3000" b="1"/><a:t>'+xmlEscape(title)+'</a:t></a:r><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>'+shapes+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
 });
}

export function generateAiArtifact({format,title="Barkalmo AI report",content,rows,data}={}){
 const kind=String(format||"").toLowerCase();let buffer,mimeType,extension;
 if(kind==="pdf"){const body=typeof content==="string"?content:JSON.stringify(data??content??{},null,2);if(body.length>MAX_TEXT)throw new RangeError("Document content exceeds the output limit.");buffer=pdfDocument(title,body);mimeType="application/pdf";extension="pdf";}
 else if(kind==="csv"){const csv=csvDocument(rows??data);buffer=Buffer.from(csv,"utf8");mimeType="text/csv";extension="csv";}
 else if(kind==="docx"){const body=typeof content==="string"?content:JSON.stringify(data??content??{},null,2);if(body.length>MAX_TEXT)throw new RangeError("Document content exceeds the output limit.");buffer=wordPackage(title,body);mimeType="application/vnd.openxmlformats-officedocument.wordprocessingml.document";extension="docx";}
 else if(kind==="xlsx"){buffer=excelPackage(rows??data);mimeType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";extension="xlsx";}
 else if(kind==="pptx"){const body=typeof content==="string"?content:JSON.stringify(data??content??{},null,2);if(body.length>MAX_TEXT)throw new RangeError("Presentation content exceeds the output limit.");buffer=slidePackage(title,body);mimeType="application/vnd.openxmlformats-officedocument.presentationml.presentation";extension="pptx";}
 else if(kind==="json"){const value=data??content;if(value===undefined)throw new TypeError("JSON output requires data.");buffer=Buffer.from(JSON.stringify(value,null,2),"utf8");mimeType="application/json";extension="json";}
 else if(kind==="markdown"||kind==="md"||kind==="txt"){const value=typeof content==="string"?content:JSON.stringify(data??content??{},null,2);if(value.length>MAX_TEXT)throw new RangeError("Document content exceeds the output limit.");buffer=Buffer.from(value,"utf8");mimeType=kind==="txt"?"text/plain":"text/markdown";extension=kind==="txt"?"txt":"md";}
 else throw Object.assign(new TypeError("Supported generated formats are PDF, CSV, JSON, Markdown and TXT."),{code:"UNSUPPORTED_ARTIFACT_FORMAT"});
 if(buffer.length>10_000_000)throw new RangeError("Generated artifact exceeds the 10 MB output limit.");return Object.freeze({filename:"barkalmo-ai-"+Date.now()+"."+extension,mimeType,data:buffer.toString("base64"),sizeBytes:buffer.length});
}
