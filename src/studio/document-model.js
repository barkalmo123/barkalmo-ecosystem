const LAYER_TYPES=new Set(["text","rect","circle","triangle","star","line","image","path"]);
const FONT_FAMILIES=new Set(["Arial","Georgia","Verdana","Trebuchet MS","Courier New"]);
const COLOR=/^#[0-9a-f]{6}$/i;
const IMAGE=/^data:image\/webp;base64,[a-z0-9+/]+=*$/i;
const finite=(value,min,max)=>typeof value==="number"&&Number.isFinite(value)&&value>=min&&value<=max;
const text=(value,max)=>typeof value==="string"&&value.length<=max;
const fail=message=>{throw Object.assign(new TypeError(message),{code:"INVALID_CREATIVE_DOCUMENT"});};

export function validateCreativeDesignSnapshot(input){
 if(!input||typeof input!=="object"||Array.isArray(input))fail("The saved design is not a valid document.");
 let serialized;
 try{serialized=JSON.stringify(input);}catch{fail("The saved design cannot be read.");}
 if(!serialized||serialized.length>200000)fail("The saved design exceeds the supported snapshot size.");
 const {width,height,background,layers,selected}=input;
 if(!finite(width,320,3000)||!finite(height,320,3000))fail("The canvas dimensions are invalid.");
 if(typeof background!=="string"||!COLOR.test(background))fail("The canvas background colour is invalid.");
 if(!Array.isArray(layers)||layers.length>100)fail("The design layer list is invalid.");
 const clean=layers.map((layer,index)=>{
  if(!layer||typeof layer!=="object"||Array.isArray(layer)||!LAYER_TYPES.has(layer.type))fail("Design layer "+(index+1)+" has an unsupported type.");
  if(layer.visible!==undefined&&typeof layer.visible!=="boolean"||layer.locked!==undefined&&typeof layer.locked!=="boolean")fail("Design layer "+(index+1)+" has invalid visibility or lock state.");
  if(typeof layer.id!=="string"||!layer.id||layer.id.length>100)fail("Design layer "+(index+1)+" has an invalid identifier.");
  if(!finite(layer.x,-10000,10000)||!finite(layer.y,-10000,10000))fail("Design layer "+(index+1)+" has invalid coordinates.");
  const item={id:layer.id,type:layer.type,x:layer.x,y:layer.y,name:text(layer.name||"",120)?(layer.name||""):layer.type,color:typeof layer.color==="string"&&COLOR.test(layer.color)?layer.color:"#172b4d",opacity:layer.opacity===undefined?1:layer.opacity,rotation:layer.rotation===undefined?0:layer.rotation,visible:layer.visible!==false,locked:layer.locked===true};
  if(!finite(item.opacity,0,1))fail("Design layer "+(index+1)+" has invalid opacity.");
  if(!finite(item.rotation,-3600,3600))fail("Design layer "+(index+1)+" has invalid rotation.");
  if(layer.type==="text"){
   if(!text(layer.text,10000)||!finite(layer.fontSize,8,500)||!FONT_FAMILIES.has(layer.fontFamily)||!["left","center","right"].includes(layer.align||"left")||!["400","600","700"].includes(String(layer.fontWeight||"600")))fail("Text layer "+(index+1)+" contains unsupported formatting.");
   Object.assign(item,{text:layer.text,fontSize:layer.fontSize,fontFamily:layer.fontFamily,align:layer.align||"left",fontWeight:String(layer.fontWeight||"600")});
  }else if(["rect","triangle","star","image"].includes(layer.type)){
   if(!finite(layer.width,1,10000)||!finite(layer.height,1,10000))fail("Design layer "+(index+1)+" has invalid dimensions.");
   Object.assign(item,{width:layer.width,height:layer.height});
   if(layer.type==="rect")item.outline=layer.outline===true;
   if(layer.type==="image"){
    if(typeof layer.src!=="string"||layer.src.length>175000||!IMAGE.test(layer.src))fail("Image layer "+(index+1)+" is not a supported compressed WebP asset.");
    item.src=layer.src;
   }
  }else if(layer.type==="circle"){
   if(!finite(layer.radius,1,10000))fail("Circle layer "+(index+1)+" has an invalid radius.");
   item.radius=layer.radius;
  }else if(layer.type==="line"){
   if(!finite(layer.x2,-10000,10000)||!finite(layer.y2,-10000,10000)||!finite(layer.strokeWidth||5,1,100))fail("Line layer "+(index+1)+" has invalid geometry.");
   Object.assign(item,{x2:layer.x2,y2:layer.y2,strokeWidth:layer.strokeWidth||5});
  }else if(layer.type==="path"){
   if(!Array.isArray(layer.points)||layer.points.length<2||layer.points.length>100||layer.points.some(p=>!p||!finite(p.x,-10000,10000)||!finite(p.y,-10000,10000)||["in","out"].some(k=>p[k]!==undefined&&(!p[k]||!finite(p[k].x,-10000,10000)||!finite(p[k].y,-10000,10000))))||!finite(layer.strokeWidth||5,1,100)||layer.closed!==undefined&&typeof layer.closed!=="boolean")fail("Vector path "+(index+1)+" has invalid nodes or geometry.");
   Object.assign(item,{points:layer.points.map(p=>({x:p.x,y:p.y,...(p.in?{in:{x:p.in.x,y:p.in.y}}:{}),...(p.out?{out:{x:p.out.x,y:p.out.y}}:{})})),closed:layer.closed===true,strokeWidth:layer.strokeWidth||5});
  }
  return item;
 });
 const ids=new Set(clean.map(layer=>layer.id));
 if(ids.size!==clean.length)fail("The design contains duplicate layer identifiers.");
 return {width,height,background,layers:clean,selected:typeof selected==="string"&&ids.has(selected)?selected:null};
}
