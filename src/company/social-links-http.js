const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
const platforms=new Set(["facebook","instagram","x","linkedin","youtube","tiktok","whatsapp","barkalmo-connect"]);
const clean=v=>typeof v==="string"?v.trim():"";
const validUrl=value=>{try{const u=new URL(value);return u.protocol==="https:"&&Boolean(u.hostname)&&!u.username&&!u.password;}catch{return false;}};
async function readBody(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw new Error("JSON body required");let value;try{value=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new Error("Invalid JSON");}if(!object(value))throw new Error("JSON object required");return value;}
const publicFields="platform_key as \"platformKey\", display_label as \"displayLabel\", handle, destination_url as \"destinationUrl\", sort_order as \"sortOrder\"";
export function createCompanySocialLinksDispatch({pool,resolveAccess}={}){
 if(!pool?.query||typeof resolveAccess!=="function")throw new TypeError("Central database and access resolver are required.");
 return async(route,request)=>{
  try{
   if(route.id==="public-company-social-links"){
    const q=await pool.query("select "+publicFields+" from public.company_social_links where enabled=true order by sort_order,platform_key");
    return reply(200,{data:{links:q.rows||[]}});
   }
   if(route.id!=="admin-company-social-links"||!request.identity?.subject)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const access=await resolveAccess({accountId:request.identity.subject});
   if(!access?.capabilities?.includes("admin:accounts:manage"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select id,"+publicFields+",enabled from public.company_social_links order by sort_order,platform_key");
    return reply(200,{data:{links:q.rows||[]}});
   }
   if(request.method==="PUT"){
    const b=await readBody(request.body);
    if(!Array.isArray(b.links)||b.links.length>7)return reply(400,{error:{code:"INVALID_SOCIAL_LINKS",requestId:request.requestId}});
    const seen=new Set();
    for(const item of b.links){
     if(!object(item)||!platforms.has(item.platformKey)||seen.has(item.platformKey)||!clean(item.displayLabel)||clean(item.displayLabel).length>80||clean(item.handle).length>120||!validUrl(clean(item.destinationUrl))||typeof item.enabled!=="boolean"||!Number.isSafeInteger(item.sortOrder)||item.sortOrder<0||item.sortOrder>10000)
      return reply(400,{error:{code:"INVALID_SOCIAL_LINK",requestId:request.requestId}});
     seen.add(item.platformKey);
    }
    const client=await pool.connect();
    try{
     await client.query("begin");
     for(const item of b.links){
      await client.query(`insert into public.company_social_links(platform_key,display_label,handle,destination_url,enabled,sort_order,updated_by,updated_at)
       values($1,$2,$3,$4,$5,$6,$7::uuid,now())
       on conflict(platform_key) do update set display_label=excluded.display_label,handle=excluded.handle,destination_url=excluded.destination_url,enabled=excluded.enabled,sort_order=excluded.sort_order,updated_by=excluded.updated_by,updated_at=now()`,
       [item.platformKey,clean(item.displayLabel),clean(item.handle),clean(item.destinationUrl),item.enabled,item.sortOrder,request.identity.subject]);
     }
     await client.query("delete from public.company_social_links where platform_key <> 'barkalmo-connect' and not (platform_key = any($1::text[]))",[b.links.map(item=>item.platformKey)]);
     await client.query("commit");
    }catch(error){await client.query("rollback");throw error;}finally{client.release();}
    const q=await pool.query("select id,"+publicFields+",enabled from public.company_social_links order by sort_order,platform_key");
    return reply(200,{data:{links:q.rows||[]}});
   }
   return reply(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
  }catch(error){
   return reply(500,{error:{code:"COMPANY_SOCIAL_LINKS_UNAVAILABLE",message:"Company social settings are temporarily unavailable.",requestId:request.requestId}});
  }
 };
}
