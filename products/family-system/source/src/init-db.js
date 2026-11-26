require("dotenv").config();
const fs=require("fs");
const path=require("path");
const db=require("./db");
(async()=>{
  try{
    // The shared Supabase project hosts other Barkalmo applications.
    // BFHMS uses its own schema and a migration ledger to prevent rerunning
    // completed migrations during every Render restart.
    await db.query("CREATE SCHEMA IF NOT EXISTS bfhms");
    await db.query(`
      CREATE TABLE IF NOT EXISTS bfhms.schema_migrations (
        filename TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const schema=fs.readFileSync(path.join(__dirname,"../database/schema.sql"),"utf8");
    await db.query(schema);
    const migrationsDir=path.join(__dirname,"../database/migrations");
    if(fs.existsSync(migrationsDir)){
      const crypto=require("crypto");
      const migrations=fs.readdirSync(migrationsDir).filter(f=>f.endsWith(".sql")).sort();
      for(const file of migrations){
        const sql=fs.readFileSync(path.join(migrationsDir,file),"utf8");
        const checksum=crypto.createHash("sha256").update(sql).digest("hex");
        const prior=await db.query("SELECT checksum FROM bfhms.schema_migrations WHERE filename=$1",[file]);
        if(prior.rowCount){
          if(prior.rows[0].checksum!==checksum){
            console.warn("Migration file changed after application; leaving recorded migration untouched:",file);
          }
          continue;
        }
        // Migration files manage their own transaction boundaries where needed.
        // Do not wrap them again: several already contain BEGIN/COMMIT.
        await db.query(sql);
        await db.query(
          "INSERT INTO bfhms.schema_migrations(filename,checksum) VALUES($1,$2)",
          [file,checksum]
        );
        console.log("Applied migration:",file);
      }
    }
    console.log("BFHMS database schema is ready in schema bfhms.");
  }catch(e){console.error("BFHMS database initialization failed:",e);process.exitCode=1;}
  finally{await db.pool.end();}
})();
