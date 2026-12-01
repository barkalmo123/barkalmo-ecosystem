const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
const allowedRoles=new Set(["system_administrator","ceo_director","department_head","customer_care","system_troubleshooter"]);
const clean=v=>typeof v==="string"?v.trim():"";
async function body(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(new Error("JSON body required"),{code:"INVALID_BODY"});let v;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Invalid JSON"),{code:"INVALID_BODY"});}if(!object(v))throw Object.assign(new Error("JSON object required"),{code:"INVALID_BODY"});return v;}
/** Public output is an explicit allowlist; private HR and identity columns are never selected or returned. */
export function createPublicCompanyTeamDispatch({pool,resolveAccess}={}){
 if(!pool?.query||typeof resolveAccess!=="function")throw new TypeError("Central database and access resolver are required.");
 return async(route,request)=>{
  try{
   if(route.id==="public-company-team"){
    const q=await pool.query("select id, role_key as \"roleKey\", display_name as \"displayName\", job_title as \"jobTitle\", department_name as \"departmentName\", sort_order as \"sortOrder\" from company_public_team where published=true order by sort_order, display_name");
    return reply(200,{data:{members:q.rows||[]}});
   }
   if(route.id!=="admin-company-team"||!request.identity?.subject)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const access=await resolveAccess({accountId:request.identity.subject});
   if(!access?.capabilities?.includes("admin:accounts:manage"))return reply(403,{error:{code:"FORBIDDEN",requestId:request.requestId}});
   if(request.method==="GET"){
    const q=await pool.query("select id,role_key as \"roleKey\",display_name as \"displayName\",job_title as \"jobTitle\",department_name as \"departmentName\",sort_order as \"sortOrder\",published from company_public_team order by sort_order,display_name");
    return reply(200,{data:{members:q.rows||[]}});
   }
   if(request.method==="POST"){
    const b=await body(request.body),roleKey=clean(b.roleKey),displayName=clean(b.displayName),jobTitle=clean(b.jobTitle),departmentName=clean(b.departmentName);
    if(!allowedRoles.has(roleKey)||!displayName||displayName.length>120||!jobTitle||jobTitle.length>160||departmentName.length>100||!Number.isSafeInteger(b.sortOrder??100)||typeof (b.published??true)!=="boolean")return reply(400,{error:{code:"INVALID_TEAM_MEMBER",requestId:request.requestId}});
    const q=await pool.query("insert into company_public_team(role_key,display_name,job_title,department_name,sort_order,published,updated_by) values($1,$2,$3,$4,$5,$6,$7::uuid) returning id,role_key as \"roleKey\",display_name as \"displayName\",job_title as \"jobTitle\",department_name as \"departmentName\",sort_order as \"sortOrder\",published",[roleKey,displayName,jobTitle,departmentName,b.sortOrder??100,b.published??true,request.identity.subject]);
    return reply(201,{data:{member:q.rows[0]}});
   }
   const match=request.pathname.match(/^\/v1\/admin\/company\/team\/([0-9a-f-]{36})$/);
   if(!match)return reply(404,{error:{code:"NOT_FOUND",requestId:request.requestId}});
   if(request.method==="PATCH"){
    const b=await body(request.body),fields=["roleKey","displayName","jobTitle","departmentName","sortOrder","published"];
    if(Object.keys(b).some(k=>!fields.includes(k)))return reply(400,{error:{code:"INVALID_TEAM_MEMBER",requestId:request.requestId}});
    if(b.roleKey!==undefined&&!allowedRoles.has(b.roleKey)||b.displayName!==undefined&&(!clean(b.displayName)||b.displayName.length>120)||b.jobTitle!==undefined&&(!clean(b.jobTitle)||b.jobTitle.length>160)||b.departmentName!==undefined&&clean(b.departmentName).length>100||b.sortOrder!==undefined&&!Number.isSafeInteger(b.sortOrder)||b.published!==undefined&&typeof b.published!=="boolean")return reply(400,{error:{code:"INVALID_TEAM_MEMBER",requestId:request.requestId}});
    const q=await pool.query("update company_public_team set role_key=coalesce($2,role_key),display_name=coalesce($3,display_name),job_title=coalesce($4,job_title),department_name=coalesce($5,department_name),sort_order=coalesce($6,sort_order),published=coalesce($7,published),updated_by=$8::uuid,updated_at=now() where id=$1::uuid returning id,role_key as \"roleKey\",display_name as \"displayName\",job_title as \"jobTitle\",department_name as \"departmentName\",sort_order as \"sortOrder\",published",[match[1],b.roleKey??null,b.displayName??null,b.jobTitle??null,b.departmentName??null,b.sortOrder??null,b.published??null,request.identity.subject]);
    return q.rowCount?reply(200,{data:{member:q.rows[0]}}):reply(404,{error:{code:"NOT_FOUND",requestId:request.requestId}});
   }
   if(request.method==="DELETE"){
    const q=await pool.query("delete from company_public_team where id=$1::uuid returning id",[match[1]]);
    return q.rowCount?reply(200,{data:{deleted:true}}):reply(404,{error:{code:"NOT_FOUND",requestId:request.requestId}});
   }
   return reply(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
  }catch(error){return reply(500,{error:{code:"COMPANY_TEAM_UNAVAILABLE",message:"Company team directory is temporarily unavailable.",requestId:request.requestId}});}
 };
}
