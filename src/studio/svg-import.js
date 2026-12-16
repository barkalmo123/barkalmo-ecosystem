const NUMBER=/^[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?$/i;
export function parseSvgPathData(data){
 if(typeof data!=="string"||data.length>20000)throw new TypeError("SVG path data is missing or too large.");
 const pattern=/[a-zA-Z]|[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?/gi,tokens=[];let cursor=0;for(const match of data.matchAll(pattern)){if(!/^[\\s,]*$/.test(data.slice(cursor,match.index)))throw new TypeError("SVG path contains unsupported syntax.");tokens.push(match[0]);cursor=match.index+match[0].length;}if(!/^[\\s,]*$/.test(data.slice(cursor)))throw new TypeError("SVG path contains unsupported syntax.");
 const points=[];let i=0,command=null,x=0,y=0,start=null,closed=false;
 const isCommand=t=>/^[a-z]$/i.test(t),read=()=>{if(i>=tokens.length||isCommand(tokens[i])||!NUMBER.test(tokens[i]))throw new TypeError("SVG path command is incomplete.");const n=Number(tokens[i++]);if(!Number.isFinite(n)||Math.abs(n)>10000)throw new TypeError("SVG path coordinates exceed supported bounds.");return n;};
 while(i<tokens.length){if(isCommand(tokens[i]))command=tokens[i++];else if(!command)throw new TypeError("SVG path must start with a move command.");
  const relative=command===command.toLowerCase(),op=command.toUpperCase();
  if(op==="Z"){if(!start)throw new TypeError("SVG path close command has no start point.");closed=true;x=start.x;y=start.y;command=null;continue;}
  if(!["M","L","H","V"].includes(op))throw new TypeError("Only straight SVG path commands M, L, H, V and Z are supported.");
  if(op==="H"){const nx=read();x=relative?x+nx:nx;points.push({x,y});}
  else if(op==="V"){const ny=read();y=relative?y+ny:ny;points.push({x,y});}
  else{const nx=read(),ny=read();x=relative?x+nx:nx;y=relative?y+ny:ny;points.push({x,y});if(op==="M"){start={x,y};command=relative?"l":"L";}}
  if(points.length>100)throw new TypeError("SVG path has more than 100 nodes.");
 }
 if(points.length<2)throw new TypeError("SVG path needs at least two points.");
 return{points,closed};
}
const attrNumber=(node,name,fallback)=>{const raw=node.getAttribute(name);if(raw===null&&fallback!==undefined)return fallback;if(raw===null||!NUMBER.test(raw.trim()))throw new TypeError("SVG "+name+" attribute is invalid.");const value=Number(raw);if(!Number.isFinite(value)||Math.abs(value)>10000)throw new TypeError("SVG "+name+" exceeds supported bounds.");return value;};
const colour=(node)=>{const fill=node.getAttribute("fill"),stroke=node.getAttribute("stroke"),candidate=fill&&fill!=="none"?fill:stroke&&stroke!=="none"?stroke:"#172b4d";return /^#[0-9a-f]{6}$/i.test(candidate)?candidate:"#172b4d";};
export function parseSvgDesign(source,Parser=globalThis.DOMParser,canvas={width:1200,height:800}){
 if(typeof source!=="string"||source.length>1024*1024)throw new TypeError("SVG file must be smaller than 1 MB.");
 if(/<!\\s*(?:DOCTYPE|ENTITY)/i.test(source))throw new TypeError("SVG document type declarations and entities are not accepted.");
 if(typeof Parser!=="function")throw new TypeError("This browser does not support secure SVG import.");
 const doc=new Parser().parseFromString(source,"image/svg+xml"),root=doc.documentElement;
 if(!root||root.localName!=="svg"||doc.querySelector("parsererror"))throw new TypeError("The file is not valid SVG XML.");
 if(doc.querySelector("script,foreignObject,iframe,object,embed,image,use,style,filter,animate,animateTransform,linearGradient,radialGradient"))throw new TypeError("SVG scripts, external resources, styles and advanced effects are not accepted.");
 const rootAllowed=new Set(["xmlns","width","height","viewBox","version"]);for(const attr of [...root.attributes])if(!rootAllowed.has(attr.name))throw new TypeError("SVG root contains unsupported attributes.");
 const nodes=[...root.children];if(!nodes.length||nodes.length>100)throw new TypeError("SVG must contain between 1 and 100 top-level shapes.");
 const vb=(root.getAttribute("viewBox")||"").trim().split(/[\\s,]+/).map(Number);
 const width=vb.length===4?vb[2]:attrNumber(root,"width",1200),height=vb.length===4?vb[3]:attrNumber(root,"height",800),minX=vb.length===4?vb[0]:0,minY=vb.length===4?vb[1]:0;
 if(![width,height,minX,minY].every(Number.isFinite)||width<=0||height<=0||width>10000||height>10000||Math.abs(minX)>10000||Math.abs(minY)>10000)throw new TypeError("SVG viewBox or dimensions are invalid.");
 const canvasWidth=Math.max(320,Math.min(3000,Number(canvas.width)||1200)),canvasHeight=Math.max(320,Math.min(3000,Number(canvas.height)||800));
 const scale=Math.min(1,(canvasWidth-80)/width,(canvasHeight-80)/height),offsetX=(canvasWidth-width*scale)/2-minX*scale,offsetY=(canvasHeight-height*scale)/2-minY*scale;
 const map=pts=>pts.map(p=>({x:offsetX+p.x*scale,y:offsetY+p.y*scale}));
 return nodes.map((node,index)=>{
  const type=node.localName,allowedAttrs=new Set(["x","y","width","height","cx","cy","r","rx","ry","x1","y1","x2","y2","points","d","fill","stroke","stroke-width"]);if(node.children.length||[...node.attributes].some(a=>!allowedAttrs.has(a.name)||/^on/i.test(a.name)))throw new TypeError("Nested groups, transforms, event handlers and CSS styling are not supported. Flatten the SVG before importing.");
  let points=[],closed=false;
  if(type==="rect"){const x=attrNumber(node,"x",0),y=attrNumber(node,"y",0),w=attrNumber(node,"width"),h=attrNumber(node,"height");if(w<=0||h<=0)throw new TypeError("SVG rectangle dimensions must be positive.");points=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];closed=true;}
  else if(type==="circle"||type==="ellipse"){const cx=attrNumber(node,"cx",0),cy=attrNumber(node,"cy",0),rx=type==="circle"?attrNumber(node,"r"):attrNumber(node,"rx"),ry=type==="circle"?rx:attrNumber(node,"ry");if(rx<=0||ry<=0)throw new TypeError("SVG ellipse radii must be positive.");points=Array.from({length:32},(_,i)=>({x:cx+Math.cos(i*Math.PI/16)*rx,y:cy+Math.sin(i*Math.PI/16)*ry}));closed=true;}
  else if(type==="line"){points=[{x:attrNumber(node,"x1",0),y:attrNumber(node,"y1",0)},{x:attrNumber(node,"x2"),y:attrNumber(node,"y2")}];}
  else if(type==="polygon"||type==="polyline"){const raw=(node.getAttribute("points")||"").trim(),values=raw.split(/[\\s,]+/).map(Number);if(values.length<6||values.length%2||values.some(n=>!Number.isFinite(n)||Math.abs(n)>10000)||values.length>200)throw new TypeError("SVG polygon points are invalid.");for(let i=0;i<values.length;i+=2)points.push({x:values[i],y:values[i+1]});closed=type==="polygon";}
  else if(type==="path"){const parsed=parseSvgPathData(node.getAttribute("d")||"");points=parsed.points;closed=parsed.closed;}
  else throw new TypeError("SVG element <"+type+"> is not supported. Use rect, circle, ellipse, line, polygon, polyline or straight-segment path.");
  points=map(points);return{id:"svg-import-"+(index+1),type:"path",name:"SVG "+type+" "+(index+1),x:points[0].x,y:points[0].y,points,closed,color:colour(node),strokeWidth:Math.max(1,Math.min(100,attrNumber(node,"stroke-width",2)*scale))};
 });
}
