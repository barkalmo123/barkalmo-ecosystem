require("dotenv").config();
const bcrypt = require("bcryptjs");
const db = require("./db");

(async () => {
  const email = String(process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || "");
  const firstName = String(process.env.BOOTSTRAP_ADMIN_FIRST_NAME || "").trim();
  const lastName = String(process.env.BOOTSTRAP_ADMIN_LAST_NAME || "").trim();
  const dateOfBirth = String(process.env.BOOTSTRAP_ADMIN_DOB || "").trim();
  if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 14 || !firstName || !lastName || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    throw new Error("Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD (at least 14 characters), BOOTSTRAP_ADMIN_FIRST_NAME, BOOTSTRAP_ADMIN_LAST_NAME and BOOTSTRAP_ADMIN_DOB (YYYY-MM-DD).");
  }
  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query("SELECT id FROM user_accounts WHERE role='system_admin' LIMIT 1");
    if (existing.rowCount) throw new Error("A system administrator already exists. Bootstrap is disabled; use the normal admin password reset process.");
    const member = await client.query(`INSERT INTO family_members(first_name,last_name,date_of_birth,private_email,status)
      VALUES($1,$2,$3,$4,'active') RETURNING id`, [firstName,lastName,dateOfBirth,email]);
    const hash = await bcrypt.hash(password, 12);
    const account = await client.query(`INSERT INTO user_accounts(member_id,role,is_active,password_hash)
      VALUES($1,'system_admin',true,$2) RETURNING id`, [member.rows[0].id,hash]);
    await client.query("INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,details) VALUES($1,'INITIAL_SUPERADMIN_BOOTSTRAPPED','user_account',$1,$2)",
      [account.rows[0].id,JSON.stringify({email,member_id:member.rows[0].id})]);
    await client.query("COMMIT");
    process.stdout.write("Initial superadmin account created. Sign in at /#member-access using the email and password supplied to this one-time command. Remove BOOTSTRAP_ADMIN_* environment variables now.\n");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await db.pool.end();
  }
})().catch(async error => {
  console.error(error.message);
  try { await db.pool.end(); } catch {}
  process.exitCode = 1;
});
