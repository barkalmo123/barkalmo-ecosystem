import test from "node:test";
import assert from "node:assert/strict";
import {validateCreativeDesignSnapshot} from "../src/studio/document-model.js";

const base=()=>({width:1200,height:800,background:"#ffffff",selected:"text-1",layers:[{id:"text-1",type:"text",x:20,y:30,text:"Hello",fontSize:48,fontFamily:"Arial",align:"left",fontWeight:"700",color:"#172b4d",opacity:1}]});

test("validates and returns a clean version of a supported design",()=>{
 const result=validateCreativeDesignSnapshot(base());
 assert.equal(result.layers[0].text,"Hello");
 assert.equal(result.selected,"text-1");
 assert.equal(Object.hasOwn(result.layers[0],"constructor"),false);
});

test("rejects malformed dimensions, colours, layer types and duplicate IDs",()=>{
 for(const mutate of [
  d=>{d.width=0;},d=>{d.background="url(javascript:alert(1))";},
  d=>{d.layers[0].type="script";},d=>{d.layers.push({...d.layers[0]});}
 ]){const value=base();mutate(value);assert.throws(()=>validateCreativeDesignSnapshot(value),{code:"INVALID_CREATIVE_DOCUMENT"});}
});

test("rejects unsafe text formatting and out-of-range geometry",()=>{
 const font=base();font.layers[0].fontFamily="url(https://bad.test)";
 assert.throws(()=>validateCreativeDesignSnapshot(font));
 const coords=base();coords.layers[0].x=Infinity;
 assert.throws(()=>validateCreativeDesignSnapshot(coords));
});

test("accepts supported image layers and rejects arbitrary data URLs",()=>{
 const good=base();good.layers=[{id:"img-1",type:"image",x:0,y:0,width:100,height:100,src:"data:image/webp;base64,AAAA"}];
 assert.equal(validateCreativeDesignSnapshot(good).layers[0].type,"image");
 const bad=base();bad.layers=[{id:"img-1",type:"image",x:0,y:0,width:100,height:100,src:"data:image/svg+xml,<svg/>"}];
 assert.throws(()=>validateCreativeDesignSnapshot(bad));
});

test("bounds the snapshot size and normalizes unknown selection",()=>{
 const value=base();value.selected="missing";
 assert.equal(validateCreativeDesignSnapshot(value).selected,null);
 const large=base();large.layers[0].text="x".repeat(200001);
 assert.throws(()=>validateCreativeDesignSnapshot(large));
});

test("preserves layer visibility and lock state and rejects invalid flags",()=>{
 const value=base();value.layers[0].visible=false;value.layers[0].locked=true;
 const result=validateCreativeDesignSnapshot(value);
 assert.equal(result.layers[0].visible,false);
 assert.equal(result.layers[0].locked,true);
 const invalid=base();invalid.layers[0].locked="yes";
 assert.throws(()=>validateCreativeDesignSnapshot(invalid),{code:"INVALID_CREATIVE_DOCUMENT"});
});


test("normalizes rotation and rejects out-of-range layer rotation",()=>{
 const value=base();value.layers[0].rotation=45;
 assert.equal(validateCreativeDesignSnapshot(value).layers[0].rotation,45);
 const invalid=base();invalid.layers[0].rotation=3601;
 assert.throws(()=>validateCreativeDesignSnapshot(invalid),{code:"INVALID_CREATIVE_DOCUMENT"});
 const legacy=base();
 assert.equal(validateCreativeDesignSnapshot(legacy).layers[0].rotation,0);
});
