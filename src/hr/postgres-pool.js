import pg from "pg";

/** Dedicated Barkalmo HR database pool; never falls back to the ecosystem database. */
export function createPostgresHrPool({env=process.env,PgPool=pg.Pool}={}){
 const connectionString=env.BARKALMO_HR_DATABASE_URL;
 if(!connectionString)throw Object.assign(new Error("Dedicated HR database URL is not configured."),{code:"HR_DATABASE_NOT_CONFIGURED"});
 const ca=env.BARKALMO_HR_DATABASE_SSL_CA;
 if(typeof ca!=="string"||!ca.includes("-----BEGIN CERTIFICATE-----")||!ca.includes("-----END CERTIFICATE-----"))
  throw Object.assign(new Error("Dedicated HR database CA certificate is required."),{code:"HR_DATABASE_CA_REQUIRED"});
 return new PgPool({connectionString,ssl:{ca,rejectUnauthorized:true},max:3,idleTimeoutMillis:30000,connectionTimeoutMillis:10000,application_name:"barkalmo-hr"});
}
