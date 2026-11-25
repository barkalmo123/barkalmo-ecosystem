export function createHrPostgresPool({Pool,env=process.env}={}){
 if(typeof Pool!=="function")throw new TypeError("node-postgres Pool is required.");
 const value=env.BARKALMO_HR_DATABASE_URL;
 if(typeof value!=="string"||!value.trim())throw new Error("BARKALMO_HR_DATABASE_URL is required for the HR product adapter.");
 let parsed;try{parsed=new URL(value);}catch{throw new Error("BARKALMO_HR_DATABASE_URL must be a PostgreSQL URL.");}
 if(!["postgres:","postgresql:"].includes(parsed.protocol)||!parsed.hostname||parsed.pathname!=="/postgres")throw new Error("BARKALMO_HR_DATABASE_URL is invalid.");
 if(["disable","allow","prefer"].includes(parsed.searchParams.get("sslmode")))throw new Error("HR database TLS is mandatory.");
 parsed.searchParams.delete("sslmode");
 const ssl={rejectUnauthorized:true};if(env.BARKALMO_HR_DATABASE_SSL_CA)ssl.ca=env.BARKALMO_HR_DATABASE_SSL_CA;
 const pool=new Pool({connectionString:parsed.toString(),ssl,max:3,idleTimeoutMillis:30000,connectionTimeoutMillis:10000,allowExitOnIdle:true});
 pool.on?.("error",()=>{});
 return pool;
}
