import {createHash,randomBytes,timingSafeEqual} from "node:crypto";

const PRODUCT_ENV=Object.freeze({
  "community-hub":"COMMUNITY_HUB",
  "lms-school":"LMS_SCHOOL",
  "careers":"CAREERS",
  "code-studio":"CODE_STUDIO",
  "connect":"CONNECT"
});
const text=value=>typeof value==="string"&&value.trim().length>0;
const b64url=value=>Buffer.from(value).toString("base64url");
const sha256=value=>createHash("sha256").update(value).digest("hex");

function safeEqual(a,b){
  if(!text(a)||!text(b))return false;
  const left=Buffer.from(a),right=Buffer.from(b);
  return left.length===right.length&&timingSafeEqual(left,right);
}
function productConfig(env,productId){
  const suffix=PRODUCT_ENV[productId];
  if(!suffix)return null;
  const redirects=String(env[`BARKALMO_SSO_REDIRECTS__${suffix}`]||"").split(",").map(x=>x.trim()).filter(Boolean);
  const secret=env[`BARKALMO_SSO_CLIENT_SECRET__${suffix}`];
  return {redirects,secret:text(secret)&&secret.length>=43?secret:null};
}
function validRedirect(value,redirects){
  if(!text(value)||!redirects.includes(value))return false;
  try{const u=new URL(value);return u.protocol==="https:"&&u.username===""&&u.password===""&&u.hash==="";}catch{return false;}
}

export function createProductSsoService({pool,authenticate,env=process.env,now=()=>Date.now(),random=()=>randomBytes(32)}={}){
  if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
  if(typeof authenticate!=="function")throw new TypeError("A trusted access-token verifier is required.");
  async function authorize({accessToken,productId,redirectUri,codeChallenge,state}={}){
    const config=productConfig(env,productId);
    if(!config||!config.secret||!validRedirect(redirectUri,config.redirects))throw Object.assign(new Error("This product redirect is not registered."),{status:400,code:"INVALID_SSO_CLIENT"});
    if(!text(codeChallenge)||!/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)||!text(state)||!/^[A-Za-z0-9_-]{16,128}$/.test(state))throw Object.assign(new Error("The sign-in request is invalid."),{status:400,code:"INVALID_SSO_REQUEST"});
    const identity=await authenticate(accessToken,{audience:"barkalmo-api"});
    if(!identity||!text(identity.subject))throw Object.assign(new Error("A valid Barkalmo account session is required."),{status:401,code:"AUTHENTICATION_REQUIRED"});
    const code=b64url(random());
    const expiresAt=new Date(now()+90_000);
    await pool.query(
      "insert into identity_private.product_sso_authorization_codes (code_hash, account_id, product_id, redirect_uri, code_challenge, expires_at) values ($1, $2, $3, $4, $5, $6)",
      [sha256(code),identity.subject,productId,redirectUri,codeChallenge,expiresAt]
    );
    return Object.freeze({code,state,expiresIn:90,redirectUri});
  }
  async function exchange({authorization,code,redirectUri,codeVerifier}={}){
    if(!text(authorization)||!/^Basic [A-Za-z0-9+/=]+$/.test(authorization))throw Object.assign(new Error("Product client authentication is required."),{status:401,code:"CLIENT_AUTHENTICATION_REQUIRED"});
    let decoded;try{decoded=Buffer.from(authorization.slice(6),"base64").toString("utf8");}catch{decoded="";}
    const split=decoded.indexOf(":");
    const clientId=split>0?decoded.slice(0,split):"";
    const clientSecret=split>0?decoded.slice(split+1):"";
    const config=productConfig(env,clientId);
    if(!config||!safeEqual(clientSecret,config.secret))throw Object.assign(new Error("Product client authentication failed."),{status:401,code:"INVALID_CLIENT"});
    if(!validRedirect(redirectUri,config.redirects)||!text(code)||code.length>128||!text(codeVerifier)||!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier))throw Object.assign(new Error("The authorization code request is invalid."),{status:400,code:"INVALID_SSO_REQUEST"});
    const challenge=b64url(createHash("sha256").update(codeVerifier).digest());
    const result=await pool.query(
      "delete from identity_private.product_sso_authorization_codes where code_hash=$1 and product_id=$2 and redirect_uri=$3 and code_challenge=$4 and expires_at>now() returning account_id",
      [sha256(code),clientId,redirectUri,challenge]
    );
    if(result.rowCount!==1)throw Object.assign(new Error("The authorization code is invalid, expired, or already used."),{status:400,code:"INVALID_OR_EXPIRED_CODE"});
    const accountId=result.rows[0].account_id;
    const profile=await pool.query(`select lower(coalesce(u.email,a.email)) as email,
      coalesce(u.raw_user_meta_data->>'display_name',u.raw_user_meta_data->>'full_name',a.display_name,'') as display_name,
      coalesce(bool_or(r.role_key='super-admin') filter(where ra.revoked_at is null),false) as is_super_admin,
      coalesce(jsonb_agg(distinct jsonb_build_object('key',r.role_key,'name',r.name)) filter(where $2::text='connect' and ra.revoked_at is null and r.role_key is not null and (r.role_key='super-admin' or exists(select 1 from access_private.role_capabilities rc2 where rc2.role_id=r.id and rc2.capability_key like 'connect:%'))),'[]'::jsonb) as roles,
      coalesce(array_agg(distinct rc.capability_key) filter(where $2::text='connect' and ra.revoked_at is null and rc.capability_key like 'connect:%'),array[]::text[]) as capabilities
      from auth.users u
      join identity_private.accounts a on a.id=u.id::text
      left join access_private.role_assignments ra on ra.account_id=a.id
      left join access_private.roles r on r.id=ra.role_id
      left join access_private.role_capabilities rc on rc.role_id=r.id
      where u.id=$1::uuid and a.status='active'
      group by u.id,a.email,a.display_name`,[accountId,clientId]);
    const email=String(profile.rows?.[0]?.email||"").trim().toLowerCase();
    if(profile.rowCount!==1||!email)throw Object.assign(new Error("The verified account profile is unavailable."),{status:401,code:"ACCOUNT_PROFILE_UNAVAILABLE"});
    return Object.freeze({
      accountId,productId:clientId,email,
      displayName:String(profile.rows[0].display_name||"").slice(0,100),
      isSuperAdmin:profile.rows[0].is_super_admin===true,
      roles:Object.freeze(Array.isArray(profile.rows[0].roles)?profile.rows[0].roles:[]),
      capabilities:Object.freeze(Array.isArray(profile.rows[0].capabilities)?profile.rows[0].capabilities:[])
    });
  }
  return Object.freeze({authorize,exchange});
}
