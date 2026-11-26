require("dotenv").config();
const bcrypt = require("bcryptjs");
const db = require("./db");

(async () => {
  const email = String(process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || "");
  if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 14) {
    throw new Error("Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD (at least 14 characters).");
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    const client = await db.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(`UPDATE user_accounts u SET password_hash=$2
        FROM family_members m
        WHERE u.member_id=m.id AND u.role='system_admin' AND lower(m.private_email)=lower($1)
        RETURNING u.id`, [email,hash]);
      if (!result.rowCount) throw new Error("No superadmin account matches that private email.");
      await client.query("INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,details) VALUES($1,'ADMIN_PASSWORD_RESET','user_account',$1,$2)",
        [result.rows[0].id,JSON.stringify({email})]);
      await client.query("COMMIT");
      process.stdout.write("Superadmin password reset successfully. Remove temporary BOOTSTRAP_ADMIN_* environment variables now.\n");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  } finally { await db.pool.end(); }
})().catch(async error => {
  console.error(error.message);
  try { await db.pool.end(); } catch {}
  process.exitCode = 1;
});
