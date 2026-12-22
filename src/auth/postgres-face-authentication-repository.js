const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const CHALLENGE_CONTEXT="barkalmo-face-challenge-nonce-v1",TEMPLATE_CONTEXT="barkalmo-face-template-ref-v1";
async function query(pool,sql,params=[]){try{return await pool.query(sql,params);}catch(error){if(["42P01","42501","3F000"].includes(error?.code))fail("FACE_STORAGE_UNAVAILABLE","Face sign-in storage is not configured.");throw error;}}
const validAccount=v=>typeof v==="string"&&v.length>=3&&v.length<=128;
const validId=v=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);
export function createPostgresFaceAuthenticationRepository({pool,sealer,clock=()=>new Date().toISOString()}={}) {
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 if(!sealer||typeof sealer.seal!=="function"||typeof sealer.open!=="function")throw new TypeError("A face secret sealer is required.");
 return Object.freeze({
  async createChallenge(c) {
   if(!validId(c?.id)||!["face-enrollment","face-sign-in"].includes(c.purpose)||typeof c.nonce!=="string"||!c.nonce||!Number.isFinite(Date.parse(c.expiresAt)))fail("INVALID_CHALLENGE","Invalid face challenge.");
   if(c.purpose==="face-enrollment"&&!validAccount(c.accountId))fail("INVALID_CHALLENGE","Enrollment requires an account.");
   if(c.purpose==="face-sign-in"&&c.accountId!==null)fail("INVALID_CHALLENGE","Sign-in challenges must not be account-bound.");
   await query(pool,"insert into identity_private.face_auth_challenges(challenge_id,purpose,account_id,nonce_envelope,expires_at,created_at) values($1::uuid,$2,$3,$4,$5,$6)",[c.id,c.purpose,c.accountId,sealer.seal(c.nonce,{context:CHALLENGE_CONTEXT}),c.expiresAt,c.createdAt||clock()]);
  },
  async consumeChallenge({challengeId,purpose,accountId,now=clock()}={}) {
   if(!validId(challengeId))return null;
   const q=await query(pool,"update identity_private.face_auth_challenges set consumed_at=$4 where challenge_id=$1::uuid and purpose=$2 and account_id is not distinct from $3 and consumed_at is null and expires_at>$4 returning challenge_id::text as id,purpose,account_id as \"accountId\",nonce_envelope,created_at as \"createdAt\",expires_at as \"expiresAt\"",[challengeId,purpose,accountId,now]);
   const r=q.rows?.[0];if(!r)return null;
   return Object.freeze({id:r.id,purpose:r.purpose,accountId:r.account_id,nonce:sealer.open(r.nonce_envelope,{context:CHALLENGE_CONTEXT}),createdAt:r.created_at,expiresAt:r.expires_at});
  },
  async storeCredential({accountId,templateRef,providerId="configured-recognition-provider",enrolledAt=clock(),consentedAt=enrolledAt,consentVersion}={}) {
   if(!validAccount(accountId)||typeof templateRef!=="string"||!templateRef||templateRef.length>512||typeof consentVersion!=="string"||!consentVersion)fail("INVALID_FACE_CREDENTIAL","Invalid face credential.");
   const envelope=sealer.seal(templateRef,{context:TEMPLATE_CONTEXT});
   await query(pool,"update identity_private.face_auth_credentials set revoked_at=$2,updated_at=$2 where account_id=$1 and revoked_at is null",[accountId,enrolledAt]);
   await query(pool,"insert into identity_private.face_auth_credentials(account_id,template_envelope,provider_id,consent_version,consented_at,enrolled_at,created_at,updated_at) values($1,$2,$3,$4,$5,$6,$6,$6)",[accountId,envelope,providerId,consentVersion,consentedAt,enrolledAt]);
   await query(pool,"insert into identity_private.account_security_events(account_id,actor_id,action,reason,metadata,occurred_at) values($1,$1,'account.face.enrolled','Account owner enrolled optional face sign-in',jsonb_build_object('consentVersion',$2,'providerId',$3),$4)",[accountId,consentVersion,providerId,enrolledAt]);
  },
  async hasActiveCredential({accountId}={}) {
   if(!validAccount(accountId))return false;
   const q=await query(pool,"select exists(select 1 from identity_private.face_auth_credentials where account_id=$1 and revoked_at is null) as active",[accountId]);
   return q.rows?.[0]?.active===true;
  },
  async revokeCredential({accountId,revokedAt=clock()}={}) {
   if(!validAccount(accountId))fail("INVALID_ACCOUNT","A valid account is required.");
   const q=await query(pool,"update identity_private.face_auth_credentials set revoked_at=$2,updated_at=$2 where account_id=$1 and revoked_at is null returning credential_id",[accountId,revokedAt]);
   await query(pool,"insert into identity_private.account_security_events(account_id,actor_id,action,reason,metadata,occurred_at) values($1,$1,'account.face.revoked','Account owner revoked optional face sign-in',jsonb_build_object('revokedCredentialCount',$2),$3)",[accountId,q.rowCount||0,revokedAt]);
   return Object.freeze({revokedCount:q.rowCount||0});
  },
  async deleteRevokedCredentialMaterial({accountId,deletedAt=clock()}={}) {
   if(!validAccount(accountId))fail("INVALID_ACCOUNT","A valid account is required.");
   const q=await query(pool,"delete from identity_private.face_auth_credentials where account_id=$1 and revoked_at is not null returning credential_id",[accountId]);
   await query(pool,"insert into identity_private.account_security_events(account_id,actor_id,action,reason,metadata,occurred_at) values($1,$1,'account.face.deleted','Account owner deleted revoked biometric credential material',jsonb_build_object('deletedCredentialCount',$2),$3)",[accountId,q.rowCount||0,deletedAt]);
   return Object.freeze({deletedCount:q.rowCount||0});
  }
 });
}
