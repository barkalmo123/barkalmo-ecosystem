const coordinate=(value,min,max)=>value===null||value===undefined||value===""?null:Number.isFinite(Number(value))&&Number(value)>=min&&Number(value)<=max?Number(value):null;
export function createOsrmRouteProvider({baseUrl,accessToken,fetchImpl=fetch,timeoutMs=8000}={}){
 let root=null;
 if(typeof baseUrl==="string"&&baseUrl.trim()){
  try{const url=new URL(baseUrl);if(url.protocol==="https:"||(url.protocol==="http:"&&["localhost","127.0.0.1"].includes(url.hostname)))root=url.toString().replace(/\/$/,"");}catch{}
 }
 return Object.freeze({
  configured:Boolean(root),
  async getDrivingRoute({pickupLatitude,pickupLongitude,destinationLatitude,destinationLongitude}={}){
   if(!root)return {ok:false,code:"ROUTING_PROVIDER_NOT_CONFIGURED"};
   const lat1=coordinate(pickupLatitude,-90,90),lng1=coordinate(pickupLongitude,-180,180),lat2=coordinate(destinationLatitude,-90,90),lng2=coordinate(destinationLongitude,-180,180);
   if([lat1,lng1,lat2,lng2].some(x=>x===null))return {ok:false,code:"ROUTE_COORDINATES_REQUIRED"};
   const url=new URL(root+"/route/v1/driving/"+lng1+","+lat1+";"+lng2+","+lat2);
   url.searchParams.set("overview","false");url.searchParams.set("steps","false");
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
   try{
    const response=await fetchImpl(url,{method:"GET",headers:{accept:"application/json",...(accessToken?{authorization:"Bearer "+accessToken}:{})},signal:controller.signal,redirect:"error"});
    if(!response.ok)return {ok:false,code:"ROUTING_PROVIDER_UNAVAILABLE"};
    const payload=await response.json();
    const route=payload?.code==="Ok"&&Array.isArray(payload.routes)?payload.routes[0]:null;
    const distance=Number(route?.distance),duration=Number(route?.duration);
    if(!route||!Number.isFinite(distance)||distance<=0||!Number.isFinite(duration)||duration<0)return {ok:false,code:"ROUTE_NOT_FOUND"};
    return {ok:true,distanceKm:distance/1000,durationMinutes:duration/60,provider:"osrm"};
   }catch{return {ok:false,code:"ROUTING_PROVIDER_UNAVAILABLE"};}
   finally{clearTimeout(timer);}
  }
 });
}
