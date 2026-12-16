import test from "node:test";
import assert from "node:assert/strict";
import {parseSvgPathData,parseSvgDesign} from "../src/studio/svg-import.js";

test("parses supported absolute and relative straight-segment SVG paths",()=>{
 const absolute=parseSvgPathData("M 10 10 L 30 10 H 40 V 30 Z");
 assert.equal(absolute.closed,true);assert.deepEqual(absolute.points,[{x:10,y:10},{x:30,y:10},{x:40,y:10},{x:40,y:30}]);
 const relative=parseSvgPathData("m10 10 l5 0 l0 5 z");
 assert.equal(relative.closed,true);assert.deepEqual(relative.points,[{x:10,y:10},{x:15,y:10},{x:15,y:15}]);
});
test("rejects SVG curves, malformed commands, oversized paths and unsafe coordinates",()=>{
 assert.throws(()=>parseSvgPathData("M0 0 C1 2 3 4 5 6"),/Only straight SVG path commands/);
 assert.throws(()=>parseSvgPathData("M0 0 L"),/incomplete/);
 assert.throws(()=>parseSvgPathData("M0 0 L10001 0"),/bounds/);
 assert.throws(()=>parseSvgPathData("M0 0 L1 1<script>"),/unsupported syntax/);
});
test("requires a browser XML parser instead of unsafe string-to-DOM shortcuts",()=>{
 assert.throws(()=>parseSvgDesign("<svg/>",null),/does not support secure SVG import/);
});
