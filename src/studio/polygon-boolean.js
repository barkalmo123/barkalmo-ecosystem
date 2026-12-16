const EPS=1e-7;
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const same=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<1e-5;
const area=poly=>poly.reduce((sum,p,i)=>{const q=poly[(i+1)%poly.length];return sum+p.x*q.y-q.x*p.y;},0)/2;
const normalize=poly=>area(poly)<0?[...poly].reverse():[...poly];
function inside(p,poly){let result=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)result=!result;}return result;}
function intersections(a,b,c,d){const r={x:b.x-a.x,y:b.y-a.y},s={x:d.x-c.x,y:d.y-c.y},den=r.x*s.y-r.y*s.x;if(Math.abs(den)<EPS)return null;const q={x:c.x-a.x,y:c.y-a.y},t=(q.x*s.y-q.y*s.x)/den,u=(q.x*r.y-q.y*r.x)/den;if(t<=EPS||t>=1-EPS||u<=EPS||u>=1-EPS)return null;return{t,u,p:{x:a.x+t*r.x,y:a.y+t*r.y}};}
function split(poly,other){const edges=poly.map((a,i)=>({a,b:poly[(i+1)%poly.length],cuts:[{t:0,p:a},{t:1,p:poly[(i+1)%poly.length]}]}));let count=0;for(const e of edges)for(let j=0;j<other.length;j++){const hit=intersections(e.a,e.b,other[j],other[(j+1)%other.length]);if(hit){e.cuts.push({t:hit.t,p:hit.p});count++;}}return{edges,count};}
function segments(edges,other,mode,reverse=false){const out=[];for(const edge of edges){edge.cuts.sort((a,b)=>a.t-b.t);for(let i=1;i<edge.cuts.length;i++){const a=edge.cuts[i-1].p,b=edge.cuts[i].p;if(same(a,b))continue;const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},isInside=inside(mid,other),keep=mode==="inside"?isInside:!isInside;if(keep)out.push(reverse?{a:b,b:a}:{a,b});}}return out;}
function stitch(edges){const loops=[];while(edges.length){const first=edges.pop(),loop=[first.a,first.b];let guard=0;while(!same(loop[loop.length-1],loop[0])&&guard++<edges.length+10){const end=loop[loop.length-1],idx=edges.findIndex(e=>same(e.a,end));if(idx<0)throw new Error("The selected shapes produce an ambiguous boundary. Simplify the paths and try again.");const next=edges.splice(idx,1)[0];loop.push(next.b);}if(!same(loop[loop.length-1],loop[0]))throw new Error("The selected shapes produce an open boundary.");loop.pop();if(loop.length>=3&&Math.abs(area(loop))>EPS)loops.push(loop);}if(loops.length!==1)throw new Error("This operation creates multiple contours or holes, which this editor cannot yet represent as one path.");return loops[0];}
export function booleanPolygonPaths(first,second,operation){
 if(!["union","subtract","intersect"].includes(operation))throw new TypeError("Choose union, subtract or intersect.");
 const valid=p=>Array.isArray(p)&&p.length>=3&&p.length<=200&&p.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y));
 if(!valid(first)||!valid(second))throw new TypeError("Boolean operations require two closed polygon paths with at least three valid points.");
 const a=normalize(first),b=normalize(second),sa=split(a,b),sb=split(b,a),crossings=sa.count;
 if(!crossings){
  const aInB=inside(a[0],b),bInA=inside(b[0],a);
  if(aInB||bInA){if(operation==="union")return (aInB?b:a).map(p=>({...p}));if(operation==="intersect")return (aInB?a:b).map(p=>({...p}));if(bInA)return[];throw new Error("Subtracting a fully enclosed shape creates a hole; hole editing is not yet supported.");}
  if(operation==="subtract"){if(aInB)return[];throw new Error("Subtracting a fully enclosed shape creates a hole; hole editing is not yet supported.");}
  if(operation==="intersect")return[];
  throw new Error("Union of separate shapes would create multiple contours; select overlapping shapes.");
 }
 const edges=operation==="intersect"?[...segments(sa.edges,b,"inside"),...segments(sb.edges,a,"inside")]:operation==="union"?[...segments(sa.edges,b,"outside"),...segments(sb.edges,a,"outside")]:[...segments(sa.edges,b,"outside"),...segments(sb.edges,a,"inside",true)];
 if(!edges.length)return[];
 return stitch(edges);
}
