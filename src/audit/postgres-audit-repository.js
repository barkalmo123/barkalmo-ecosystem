const F=["id","producer_id","product_id","event_type","category","severity","actor_ref","target_ref","department_id","summary","metadata","occurred_at","received_at","chain_sequence","previous_hash","event_hash"];
const project=r=>({id:r.id,productId:r.product_id,eventType:r.event_type,category:r.category,severity:r.severity,actorRef:r.actor_ref,targetRef:r.target_ref,departmentId:r.department_id,summary:r.summary,metadata:r.metadata,occurredAt:r.occurred_at,receivedAt:r.received_at,chainSequence:Number(r.chain_sequence),previousHash:r.previous_hash,eventHash:r.event_hash});
const enc=r=>Buffer.from(r.received_at+"|"+r.id).toString("base64url");
const dec=v=>{if(!v)return null;try{const [time,id]=Buffer.from(v,"base64url").toString().split("|");if(!time||!id)throw 0;return {time,id};}catch{throw Object.assign(new Error("Invalid audit cursor."),{code:"INVALID_QUERY"});}};
export function createPostgresAuditRepository({pool}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool with transaction-capable connections is required.");
 return Object.freeze({
  async appendEvent(e){
   const c=await pool.connect();
   try{
    await c.query("begin");
    const v=[e.producerId,e.productId,e.idempotencyKey,e.eventType,e.category,e.severity,e.actorRef,e.targetRef,e.departmentId,e.summary,JSON.stringify(e.metadata),e.occurredAt,e.receivedAt];
    const q=await c.query("insert into audit_private.audit_events(producer_id,product_id,idempotency_key,event_type,category,severity,actor_ref,target_ref,department_id,summary,metadata,occurred_at,received_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13) on conflict(producer_id,idempotency_key) do nothing returning "+F.join(","),v);
    if(q.rows?.[0]){await c.query("commit");return {event:project(q.rows[0]),duplicate:false};}
    const prior=await c.query("select "+F.join(",")+",idempotency_key from audit_private.audit_events where producer_id=$1 and idempotency_key=$2",[e.producerId,e.idempotencyKey]);
    if(!prior.rows?.[0])throw new Error("Audit insert was not committed.");
    const r=prior.rows[0],same=r.product_id===e.productId&&r.event_type===e.eventType&&r.category===e.category&&r.severity===e.severity&&r.actor_ref===e.actorRef&&r.target_ref===e.targetRef&&r.department_id===e.departmentId&&r.summary===e.summary&&JSON.stringify(Object.fromEntries(Object.entries(r.metadata||{}).sort()))===JSON.stringify(Object.fromEntries(Object.entries(e.metadata||{}).sort()))&&new Date(r.occurred_at).toISOString()===e.occurredAt;
    if(!same)throw Object.assign(new Error("Idempotency key was already used for a different event."),{code:"IDEMPOTENCY_CONFLICT"});
    await c.query("commit");return {event:project(r),duplicate:true};
   }catch(error){await c.query("rollback");throw error;}finally{c.release?.();}
  },
  async listEvents({categories,departmentIds,productId,severity,from,to,limit=50,cursor}={}){
   if(!Number.isInteger(limit)||limit<1||limit>100)throw Object.assign(new Error("Invalid page size."),{code:"INVALID_QUERY"});
   const w=["category = any($1::text[])"],v=[categories||[]];let n=2;
   if(departmentIds!==null){w.push("department_id = any($"+n+++"::text[])");v.push(departmentIds||[]);}
   if(productId){w.push("product_id = $"+n++);v.push(productId);}
   if(severity){w.push("severity = $"+n++);v.push(severity);}
   if(from){w.push("received_at >= $"+n++);v.push(from);}
   if(to){w.push("received_at <= $"+n++);v.push(to);}
   const cur=dec(cursor);if(cur){w.push("(received_at,id) < ($"+n+++"::timestamptz,$"+n+++"::uuid)");v.push(cur.time,cur.id);}
   v.push(limit+1);const q=await pool.query("select "+F.join(",")+" from audit_private.audit_events where "+w.join(" and ")+" order by received_at desc,id desc limit $"+n,v);
   const rows=q.rows||[],more=rows.length>limit,items=rows.slice(0,limit);return {events:items.map(project),nextCursor:more?enc(items[items.length-1]):null};
  },
  async getSecurityOverview({departmentIds,since}={}){
   const v=[since];let sql="select severity,event_type,count(*)::int as total from audit_private.audit_events where category='security' and severity in ('high','critical') and received_at >= $1";
   if(departmentIds!==null){sql+=" and department_id = any($2::text[])";v.push(departmentIds||[]);}
   sql+=" group by severity,event_type order by total desc";
   const q=await pool.query(sql,v),alerts=(q.rows||[]).map(r=>({severity:r.severity,eventType:r.event_type,count:r.total}));
   return {window:"24h",highRiskEventCount:alerts.reduce((n,x)=>n+x.count,0),alerts};
  }
 });
}
