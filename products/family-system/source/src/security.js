const jwt = require("jsonwebtoken");
const db = require("./db");
function signToken(user) {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not configured");
  return jwt.sign({ sub: user.id, role: user.role, memberId: user.member_id }, process.env.JWT_SECRET, { expiresIn: "8h" });
}
async function authenticate(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Authentication required" });
  try {
    const claims = jwt.verify(token, process.env.JWT_SECRET);
    const account = await db.query(`SELECT u.id,u.role,u.member_id
      FROM user_accounts u JOIN family_members m ON m.id=u.member_id
      WHERE u.id=$1 AND u.is_active=true AND m.status='active'`, [claims.sub]);
    if (!account.rowCount) return res.status(401).json({ error: "Account is inactive or unavailable" });
    req.auth = { ...claims, sub: account.rows[0].id, role: account.rows[0].role, memberId: account.rows[0].member_id };
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") return res.status(401).json({ error: "Session expired or invalid" });
    next(error);
  }
}
function authorize(permission) {
  return async (req,res,next) => {
    if (req.auth?.role === "system_admin") return next();
    try {
      const result = await db.query(`SELECT COALESCE(ap.granted,rp.granted,false) AS granted FROM user_accounts u LEFT JOIN role_permissions rp ON rp.role=u.role AND rp.permission=$2 LEFT JOIN account_permissions ap ON ap.user_id=u.id AND ap.permission=$2 WHERE u.id=$1`,[req.auth.sub,permission]);
      if (result.rows[0]?.granted) return next();
      return res.status(403).json({error:"Permission required: "+permission});
    } catch(error) { next(error); }
  };
}
function allow(...roles) {
  return (req, res, next) => roles.includes(req.auth?.role) ? next() : res.status(403).json({ error: "Insufficient permission" });
}
async function audit(actorId, action, entityType, entityId, details = {}) {
  await db.query(`INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, details)
     VALUES($1,$2,$3,$4,$5)`, [actorId || null, action, entityType, entityId || null, JSON.stringify(details)]);
}
module.exports = { signToken, authenticate, allow, authorize, audit };
