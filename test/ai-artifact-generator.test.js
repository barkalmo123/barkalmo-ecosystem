import test from "node:test";
import assert from "node:assert/strict";
import {generateAiArtifact} from "../src/ai/ai-artifact-generator.js";
test("PDF generator emits a valid PDF header, xref and trailer",()=>{const file=generateAiArtifact({format:"pdf",title:"Sales report",content:"Branch sales\nNairobi 100"});const bytes=Buffer.from(file.data,"base64");const text=bytes.toString("ascii");assert.ok(text.startsWith("%PDF-1.4"));assert.ok(text.includes("xref"));assert.ok(text.endsWith("%%EOF"));assert.equal(file.mimeType,"application/pdf");});
test("CSV generator quotes cells and exports object columns",()=>{const file=generateAiArtifact({format:"csv",rows:[{name:"A, B",amount:20},{name:"C",amount:30}]});assert.equal(Buffer.from(file.data,"base64").toString("utf8"),'"name","amount"\r\n"A, B","20"\r\n"C","30"');});
test("JSON and Markdown exports preserve user content",()=>{const json=generateAiArtifact({format:"json",data:{ok:true}});assert.deepEqual(JSON.parse(Buffer.from(json.data,"base64")),{ok:true});const md=generateAiArtifact({format:"markdown",content:"# Report"});assert.equal(Buffer.from(md.data,"base64").toString(),"# Report");});
test("unsupported formats and oversized content fail closed",()=>{assert.throws(()=>generateAiArtifact({format:"docx",content:"x"}),/Supported generated formats/);assert.throws(()=>generateAiArtifact({format:"txt",content:"x".repeat(2_000_001)}),/output limit/);});

test("CSV export neutralizes spreadsheet formula-leading cells",()=>{const file=generateAiArtifact({format:"csv",rows:[["=1+1","+SUM(A1:A2)","-cmd","@value"]]});assert.equal(Buffer.from(file.data,"base64").toString(),`"\'=1+1","\'+SUM(A1:A2)","\'-cmd","\'@value"`);});
