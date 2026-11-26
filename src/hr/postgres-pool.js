import pg from "pg";

/** Dedicated Barkalmo HR database pool; never falls back to the ecosystem database. */
export function createPostgresHrPool({env=process.env,PgPool=pg.Pool}={}){
 const connectionString=env.BARKALMO_HR_DATABASE_URL;
 if(!connectionString)throw Object.assign(new Error("Dedicated HR database URL is not configured."),{code:"HR_DATABASE_NOT_CONFIGURED"});
 const ca=env.BARKALMO_HR_DATABASE_SSL_CA;
 if(typeof ca!=="string"||!ca.includes("-----BEGIN CERTIFICATE-----")||!ca.includes("-----END CERTIFICATE-----"))
  throw Object.assign(new Error("Dedicated HR database CA certificate is required."),{code:"HR_DATABASE_CA_REQUIRED"});
 let parsed;
 try{parsed=new URL(connectionString);}catch{throw Object.assign(new Error("Dedicated HR database URL must be a PostgreSQL URL."),{code:"HR_DATABASE_URL_INVALID"});}
 if(!["postgres:","postgresql:"].includes(parsed.protocol)||!parsed.hostname||parsed.pathname!=="/postgres")
  throw Object.assign(new Error("Dedicated HR database URL is invalid."),{code:"HR_DATABASE_URL_INVALID"});
 if(["disable","allow","prefer"].includes(parsed.searchParams.get("sslmode")))
  throw Object.assign(new Error("Dedicated HR database TLS is mandatory."),{code:"HR_DATABASE_TLS_REQUIRED"});
 // node-postgres parses sslmode from the URL after Pool options and can replace
 // the explicit ssl object (including its CA). Remove URL TLS overrides so the
 // dedicated CA below is always the trust anchor.
 for(const key of ["sslmode","sslrootcert","sslcert","sslkey"])parsed.searchParams.delete(key);
 return new PgPool({connectionString:parsed.toString(),ssl:{ca,rejectUnauthorized:true},max:3,idleTimeoutMillis:30000,connectionTimeoutMillis:10000,application_name:"barkalmo-hr"});
}
