export function createHrPostgresPool({Pool,env=process.env}={}){
 if(typeof Pool!=="function")throw new TypeError("node-postgres Pool is required.");
 const ca=env.BARKALMO_HR_DATABASE_SSL_CA;
 if(typeof ca!=="string"||!ca.includes("-----BEGIN CERTIFICATE-----")||!ca.includes("-----END CERTIFICATE-----"))throw Object.assign(new Error("BARKALMO_HR_DATABASE_SSL_CA must contain the Supabase root CA PEM certificate."),{code:"HR_DATABASE_CA_REQUIRED"});
 const hasUrl=typeof env.BARKALMO_HR_DATABASE_URL==="string"&&env.BARKALMO_HR_DATABASE_URL.trim().length>0;
 const hasParts=[env.BARKALMO_HR_DATABASE_HOST,env.BARKALMO_HR_DATABASE_USER,env.BARKALMO_HR_DATABASE_PASSWORD].some(v=>typeof v==="string"&&v.length>0);
 let value=hasUrl?env.BARKALMO_HR_DATABASE_URL:undefined;
 if(!hasUrl){
  const host=env.BARKALMO_HR_DATABASE_HOST,user=env.BARKALMO_HR_DATABASE_USER,password=env.BARKALMO_HR_DATABASE_PASSWORD;
  if(!host||!user||!password)throw new Error("BARKALMO_HR_DATABASE_URL or all of BARKALMO_HR_DATABASE_HOST, BARKALMO_HR_DATABASE_USER and BARKALMO_HR_DATABASE_PASSWORD are required.");
  let parsedHost;try{parsedHost=new URL("https://"+host);}catch{throw new Error("BARKALMO_HR_DATABASE_HOST must be a valid Supabase session-pooler host.");}
  if(parsedHost.hostname!==host||!parsedHost.hostname.endsWith(".pooler.supabase.com")||parsedHost.port||parsedHost.pathname!=="/")throw new Error("BARKALMO_HR_DATABASE_HOST must be the exact Supabase shared session-pooler hostname.");
  value="postgresql://"+encodeURIComponent(user)+":"+encodeURIComponent(password)+"@"+host+":5432/postgres";
 }
 let parsed;try{parsed=new URL(value);}catch{throw new Error("HR database connection must be a PostgreSQL URL.");}
 if(!["postgres:","postgresql:"].includes(parsed.protocol)||!parsed.hostname||parsed.pathname!=="/postgres")throw new Error("BARKALMO_HR_DATABASE_URL is invalid.");
 if(["disable","allow","prefer"].includes(parsed.searchParams.get("sslmode")))throw new Error("HR database TLS is mandatory.");
 parsed.searchParams.delete("sslmode");
 const ssl={rejectUnauthorized:true};if(env.BARKALMO_HR_DATABASE_SSL_CA)ssl.ca=env.BARKALMO_HR_DATABASE_SSL_CA;
 const pool=new Pool({connectionString:parsed.toString(),ssl,max:3,idleTimeoutMillis:30000,connectionTimeoutMillis:10000,allowExitOnIdle:true});
 pool.on?.("error",()=>{});
 return pool;
}
