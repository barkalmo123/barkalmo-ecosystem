import bcrypt from "bcryptjs";
import { createCommunityCentralSessionResolver } from "./central-session-resolver.js";
import { createCommunityIdentityAdapter } from "./community-identity-adapter.js";
import { createCommunityAuthorizationService } from "./community-authorization-service.js";
import { createCommunityAuthorizationRepository } from "./postgres-community-authorization-repository.js";
import { createCommunityIdentityMappingRepository } from "./postgres-community-identity-mapping-repository.js";
import { createCommunityFileService } from "./community-file-service.js";

function httpError(status,code,message){
  const error=new Error(message);error.status=status;error.code=code;return error;
}

/**
 * Community authorization and explicit legacy-profile linking on the shared
 * Ecosystem pool. Linking requires a verified central session and the existing
 * Community password; no email-only matching, profile creation or legacy JWT.
 */
export function createCommunityRuntimeServices({ pool, authenticate, fileStorage = null, scanner = null } = {}) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("The existing Ecosystem PostgreSQL pool with transactions is required.");
  }
  if (typeof authenticate !== "function") {
    throw new TypeError("The trusted Ecosystem Supabase Auth verifier is required.");
  }

  const resolveCentralSession = createCommunityCentralSessionResolver({ authenticate, pool });
  const mappings = createCommunityIdentityMappingRepository({ pool, schema: "community" });
  const identity = createCommunityIdentityAdapter({
    resolveCentralSession,
    verifyCommunityProof: async () => false,
    mappings
  });
  const repository = createCommunityAuthorizationRepository({ pool, schema: "community" });
  const authorization = createCommunityAuthorizationService({ identity, repository });
  const files = fileStorage && scanner ? createCommunityFileService({ pool, authorization, storage: fileStorage, scanner }) : null;
  const filesUnavailable = () => { const error = new Error("Community private file storage and malware scanning are not configured."); error.status = 503; error.code = "COMMUNITY_FILE_STORAGE_UNAVAILABLE"; throw error; };

  async function linkProfile({ identity: verifiedIdentity, identifier, password } = {}) {
    const session = await resolveCentralSession(verifiedIdentity);
    if (!session) throw httpError(401,"CENTRAL_SESSION_REQUIRED","A verified Barkalmo account session is required.");
    const login = typeof identifier === "string" ? identifier.trim().toLowerCase() : "";
    const secret = typeof password === "string" ? password : "";
    if (!login || login.length > 120 || !secret || secret.length > 1024) {
      throw httpError(400,"COMMUNITY_LINK_INPUT_INVALID","Enter your existing Community username or email and password.");
    }

    const client = await pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      const found = await client.query(
        `SELECT id,username,pass,verified,supabase_user_id
           FROM community.users
          WHERE lower(username)=$1 OR lower(email)=$1
          ORDER BY CASE WHEN lower(username)=$1 THEN 0 ELSE 1 END
          LIMIT 1 FOR UPDATE`,
        [login]
      );
      const user = found.rows?.[0];
      const passwordMatches = user && typeof user.pass === "string" &&
        await bcrypt.compare(secret,user.pass);
      if (!passwordMatches || user.verified !== true) {
        throw httpError(401,"COMMUNITY_CREDENTIALS_INVALID","The Community credentials could not be verified.");
      }
      if (user.supabase_user_id && String(user.supabase_user_id).toLowerCase() !== session.subject.toLowerCase()) {
        throw httpError(409,"COMMUNITY_PROFILE_ALREADY_LINKED","This Community profile is already linked to another Barkalmo account.");
      }
      if (!user.supabase_user_id) {
        const linked = await client.query(
          "UPDATE community.users SET supabase_user_id=$1::uuid WHERE id=$2 AND supabase_user_id IS NULL RETURNING id",
          [session.subject,String(user.id)]
        );
        if (linked.rowCount !== 1) throw httpError(409,"COMMUNITY_IDENTITY_MAPPING_CONFLICT","This Community profile could not be linked because its identity changed.");
      }
      await client.query(
        `INSERT INTO community.audit_logs(actor_id,actor_username,action,target_type,target_id,details,ts)
         VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)`,
        [user.id,user.username,"auth.account.link","user",String(user.id),
         JSON.stringify({provider:"supabase-auth",centralSubject:session.subject,method:"verified-community-password"}),Date.now()]
      );
      await client.query("COMMIT");
      inTransaction = false;
      return Object.freeze({ linked:true, communityUserId:String(user.id), username:String(user.username) });
    } catch(error) {
      if (inTransaction) await client.query("ROLLBACK").catch(()=>{});
      if (error?.code === "23505") {
        throw httpError(409,"COMMUNITY_IDENTITY_MAPPING_CONFLICT","This Barkalmo account or Community profile is already linked elsewhere.");
      }
      throw error;
    } finally {
      client.release();
    }
  }

  return Object.freeze({
    resolvePrincipal: authorization.resolvePrincipal,
    can: authorization.can,
    requireGroupAccess: authorization.requireGroupAccess,
    requirePermission: authorization.requirePermission,
    listGroups: authorization.listGroups,
    listMessages: authorization.listMessages,
    listGroupMembers: authorization.listGroupMembers,
    sendMessage: authorization.sendMessage,
    updateOwnProfile: authorization.updateOwnProfile,
    listDmConversations: authorization.listDmConversations,
    listDmMessages: authorization.listDmMessages,
    sendDmMessage: authorization.sendDmMessage,
    listAnnouncements: authorization.listAnnouncements,
    createAnnouncement: authorization.createAnnouncement,
    deleteAnnouncement: authorization.deleteAnnouncement,
    listGroupFiles: (...args) => files ? files.list(...args) : filesUnavailable(),
    uploadGroupFile: (...args) => files ? files.upload(...args) : filesUnavailable(),
    downloadGroupFile: (...args) => files ? files.download(...args) : filesUnavailable(),
    deleteGroupFile: (...args) => files ? files.remove(...args) : filesUnavailable(),
    linkProfile
  });
}
