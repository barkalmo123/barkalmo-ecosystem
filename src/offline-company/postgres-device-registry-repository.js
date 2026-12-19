const map=row=>row?({
 deviceId:row.device_id,accountId:row.account_id,publicKey:row.public_key_pem,
 keyFingerprint:row.key_fingerprint,platform:row.platform,architecture:row.architecture,
 deviceLabel:row.device_label,releaseId:row.release_id,state:row.state,credentialHash:row.credential_hash,
 requestedAt:row.requested_at,approvedAt:row.approved_at,updatedAt:row.updated_at,
 lastSeenAt:row.last_seen_at
}):null;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const columns="device_id,account_id,public_key_pem,key_fingerprint,platform,architecture,device_label,release_id,state,credential_hash,requested_at,approved_at,updated_at,last_seen_at";
const transitions={approve:{from:["pending_approval"],to:"approved"},reject:{from:["pending_approval"],to:"rejected"},suspend:{from:["approved"],to:"suspended"},revoke:{from:["approved","suspended"],to:"revoked"}};
export function createPostgresOfflineCompanyDeviceRepository({pool}={}){
 if(!pool||typeof pool.connect!=="function"||typeof pool.query!=="function")throw new TypeError("A transaction-capable PostgreSQL pool is required.");
 async function transaction(work){
  const client=await pool.connect();
  try{await client.query("begin");const value=await work(client);await client.query("commit");return value;}
  catch(error){await client.query("rollback").catch(()=>{});throw error;}
  finally{client.release?.();}
 }
 async function audit(client,{accountId,actorId,action,reason,deviceId,metadata={},at}){
  await client.query("insert into identity_private.account_security_events(account_id,actor_id,action,reason,metadata,before_state,after_state,occurred_at) values($1,$2,$3,$4,$5::jsonb,null,$6::jsonb,$7)",
   [accountId,actorId,action,reason||action,JSON.stringify({deviceId,...metadata}),JSON.stringify({deviceId,...metadata}),at]);
 }
 return Object.freeze({
  async issueActivationKey(d){
   return transaction(async c=>{
    const q=await c.query("insert into identity_private.offline_company_activation_keys(activation_key_id,account_id,release_id,platform,key_hash,state,issued_by,issued_at,expires_at) values($1,$2,$3,$4,$5,'issued',$6,$7,$8) returning activation_key_id,issued_at,expires_at",
     [d.activationKeyId,d.accountId,d.releaseId,d.platform,d.keyHash,d.issuedBy,d.issuedAt,d.expiresAt]);
    await audit(c,{accountId:d.accountId,actorId:d.issuedBy,action:"offline_company.activation_key.issued",reason:"Offline Company activation key issued",metadata:{activationKeyId:d.activationKeyId,releaseId:d.releaseId,platform:d.platform},at:d.issuedAt});
    return {activationKeyId:q.rows[0].activation_key_id,issuedAt:q.rows[0].issued_at,expiresAt:q.rows[0].expires_at};
   });
  },
  async consumeActivationAndCreatePending({activationKeyHash,device:d}){
   return transaction(async c=>{
    const selected=await c.query("select activation_key_id,issued_by,release_id from identity_private.offline_company_activation_keys where key_hash=$1 and account_id=$2 and (platform is null or platform=$3) and state='issued' and expires_at>$4 for update",
     [activationKeyHash,d.accountId,d.platform,d.requestedAt]);
    const activationRow=selected.rows?.[0];
    if(!activationRow)return null;
    const consumed=await c.query("update identity_private.offline_company_activation_keys set state='consumed',consumed_at=$2,consumed_by_device_id=$3 where activation_key_id=$1 and state='issued' returning activation_key_id,issued_by,release_id",
     [activationRow.activation_key_id,d.requestedAt,d.deviceId]);
    const key=consumed.rows?.[0];
    if(!key)return null;
    const inserted=await c.query("insert into identity_private.offline_company_devices(device_id,account_id,public_key_pem,key_fingerprint,platform,architecture,device_label,release_id,state,requested_at,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,'pending_approval',$9,$9) returning device_id,requested_at,release_id",
     [d.deviceId,d.accountId,d.publicKey,d.keyFingerprint,d.platform,d.architecture,d.deviceLabel,key.release_id,d.requestedAt]);
    await audit(c,{accountId:d.accountId,actorId:d.accountId,action:"offline_company.device.enrolled",reason:"Device enrollment requested using a one-time activation key",deviceId:d.deviceId,metadata:{platform:d.platform,releaseId:key.release_id,activationKeyId:key.activation_key_id},at:d.requestedAt});
    await audit(c,{accountId:d.accountId,actorId:d.accountId,action:"offline_company.activation_key.consumed",reason:"Activation key consumed by device enrollment",deviceId:d.deviceId,metadata:{activationKeyId:key.activation_key_id},at:d.requestedAt});
    return {deviceId:inserted.rows[0].device_id,requestedAt:inserted.rows[0].requested_at,releaseId:inserted.rows[0].release_id};
   });
  },
  async createPending(d){
   return transaction(async c=>{
    const q=await c.query("insert into identity_private.offline_company_devices(device_id,account_id,public_key_pem,key_fingerprint,platform,architecture,device_label,release_id,state,requested_at,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,'pending_approval',$9,$9) returning device_id,requested_at",
     [d.deviceId,d.accountId,d.publicKey,d.keyFingerprint,d.platform,d.architecture,d.deviceLabel,d.releaseId,d.requestedAt]);
    await audit(c,{accountId:d.accountId,actorId:d.accountId,action:"offline_company.device.enrolled",reason:"Device enrollment requested",deviceId:d.deviceId,metadata:{platform:d.platform,releaseId:d.releaseId},at:d.requestedAt});
    return {deviceId:q.rows[0].device_id,requestedAt:q.rows[0].requested_at};
   });
  },
  async listForAccount({accountId}){
   const q=await pool.query("select "+columns+" from identity_private.offline_company_devices where account_id=$1 order by requested_at desc,device_id",[accountId]);
   return (q.rows||[]).map(map);
  },
  async listPending(){
   const q=await pool.query("select "+columns+" from identity_private.offline_company_devices where state='pending_approval' order by requested_at,device_id");
   return (q.rows||[]).map(map);
  },
  async getById({deviceId}){
   const q=await pool.query("select "+columns+" from identity_private.offline_company_devices where device_id=$1",[deviceId]);
   return map(q.rows?.[0]);
  },
  async decide({deviceId,decision,actorAccountId,reason,credentialHash,decidedAt}){
   const transition=transitions[decision];if(!transition)fail("INVALID_DEVICE_DECISION","Unsupported device decision.");
   return transaction(async c=>{
    const q=await c.query("select "+columns+" from identity_private.offline_company_devices where device_id=$1 for update",[deviceId]);
    const current=q.rows?.[0];if(!current)return null;
    if(!transition.from.includes(current.state))fail("INVALID_DEVICE_TRANSITION","This device state cannot receive that decision.");
    if(decision==="approve"&&(!credentialHash||!/^[a-f0-9]{64}$/.test(credentialHash)))fail("INVALID_CREDENTIAL_HASH","Approval requires a SHA-256 credential hash.");
    const next=transition.to;
    const updated=await c.query("update identity_private.offline_company_devices set state=$2,credential_hash=$3,approved_at=case when $2='approved' then $4 else null end,updated_at=$4,decided_by=$5,decision_reason=$6 where device_id=$1 returning "+columns,
     [deviceId,next,decision==="approve"?credentialHash:null,decidedAt,actorAccountId,reason||null]);
    await audit(c,{accountId:current.account_id,actorId:actorAccountId,action:"offline_company.device."+decision,reason:reason||("Device "+decision),deviceId,metadata:{from:current.state,to:next,keyFingerprint:current.key_fingerprint},at:decidedAt});
    return map(updated.rows?.[0]);
   });
  },
  async createChallenge({challengeId,deviceId,challengeHash,expiresAt,createdAt}){
   await pool.query("insert into identity_private.offline_company_device_challenges(challenge_id,device_id,challenge_hash,expires_at,created_at) select $1,$2,$3,$4,$5 where exists(select 1 from identity_private.offline_company_devices where device_id=$2 and state='approved')",[challengeId,deviceId,challengeHash,expiresAt,createdAt]);
   const q=await pool.query("select 1 from identity_private.offline_company_device_challenges where challenge_id=$1",[challengeId]);
   if(!q.rows?.length)fail("DEVICE_NOT_APPROVED","Only an approved device can request a challenge.");
  },
  async consumeChallenge({challengeId,deviceId,accountId,consumedAt}){
   const q=await pool.query("update identity_private.offline_company_device_challenges c set consumed_at=$3 from identity_private.offline_company_devices d where c.challenge_id=$1 and c.device_id=$2 and d.device_id=c.device_id and d.account_id=$4 and d.state='approved' and c.consumed_at is null and c.expires_at>$3 returning c.challenge_hash,c.expires_at,d.public_key_pem",[challengeId,deviceId,consumedAt,accountId]);
   const row=q.rows?.[0];
   return row?{challengeHash:row.challenge_hash,expiresAt:row.expires_at,publicKey:row.public_key_pem}:null;
  },
  async markDeviceVerified({deviceId,accountId,verifiedAt}){
   return transaction(async c=>{
    const q=await c.query("update identity_private.offline_company_devices set last_seen_at=$3,updated_at=$3 where device_id=$1 and account_id=$2 and state='approved' returning account_id",[deviceId,accountId,verifiedAt]);
    if(!q.rows?.length)return false;
    await audit(c,{accountId,actorId:accountId,action:"offline_company.device.proof_verified",reason:"Device proof-of-possession verified",deviceId,metadata:{verified:true},at:verifiedAt});
    return true;
   });
  },
  async rotateCredential({deviceId,actorAccountId,credentialHash,rotatedAt}){
   if(!/^[a-f0-9]{64}$/.test(credentialHash||""))fail("INVALID_CREDENTIAL_HASH","A SHA-256 credential hash is required.");
   return transaction(async c=>{
    const q=await c.query("select "+columns+" from identity_private.offline_company_devices where device_id=$1 for update",[deviceId]);
    const current=q.rows?.[0];if(!current||current.state!=="approved")return null;
    const updated=await c.query("update identity_private.offline_company_devices set credential_hash=$2,updated_at=$3 where device_id=$1 returning device_id,updated_at",[deviceId,credentialHash,rotatedAt]);
    await audit(c,{accountId:current.account_id,actorId:actorAccountId,action:"offline_company.device.credential_rotated",reason:"Device credential rotated",deviceId,metadata:{keyFingerprint:current.key_fingerprint},at:rotatedAt});
    return {deviceId:updated.rows[0].device_id,updatedAt:updated.rows[0].updated_at};
   });
  }
 });
}
