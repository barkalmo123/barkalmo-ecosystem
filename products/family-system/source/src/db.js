const { Pool } = require("pg");

// Keep BFHMS tables separate from other Barkalmo applications sharing
// the same Supabase project. The init script creates this schema first.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
  options: "-c search_path=bfhms,public"
});
pool.on("error", err => console.error("Unexpected PostgreSQL error", err));
module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};
