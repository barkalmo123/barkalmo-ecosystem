import {randomUUID} from "node:crypto";
import {createSupabaseAuthVerifier} from "./supabase-auth.js";
import {createPostgresAccountAdministrationRepository} from "../identity/postgres-account-administration-repository.js";
import {createAccountAdministrationService} from "../identity/account-administration-service.js";
import {createAccountAdministrationDispatch} from "../identity/account-administration-http.js";
import {createInvitationTokenSealer} from "../identity/invitation-token-sealer.js";
import {createPostgresAccessRepository} from "./postgres-access-repository.js";
import {createRolePermissionsService} from "../admin/role-permissions-service.js";
import {createRolePermissionsDispatch} from "../admin/role-permissions-dispatch.js";
import {bootstrapFirstAdministrator} from "./bootstrap-admin.js";
import {createOperationalDashboardService} from "../admin/operational-dashboard-service.js";
import {createOperationalDashboardDispatch} from "../admin/operational-dashboard-http.js";
import {createWorkspaceBootstrapService} from "../admin/workspace-bootstrap-service.js";
import {createWorkspaceBootstrapDispatch} from "../admin/workspace-bootstrap-http.js";
import {createWorkspaceHomeService} from "../admin/workspace-home-service.js";
import {createWorkspaceHomeDispatch} from "../admin/workspace-home-http.js";
import {loadProductDispatchers} from "./product-adapter-contract.js";
import {createSharedAiClient} from "../ai/shared-ai-client.js";
import {createAiChatDispatch} from "../ai/ai-chat-http.js";
import {createAiAdminDispatch} from "../ai/ai-admin-http.js";
import {createAiConversationsDispatch} from "../ai/ai-conversations-http.js";
import {createCentralCareersDispatcher} from "../careers/central-careers-adapter.js";

export async function createPlatformAdapters({pool,env=process.env,fetchImpl=fetch}={}){
 const auth=createSupabaseAuthVerifier({supabaseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,fetchImpl,isSessionActive:async({sessionId,subject})=>{const q=await pool.query("select identity_private.is_auth_session_active($1::uuid,$2::uuid) as active",[sessionId,subject]);return q.rows?.[0]?.active===true;}});
 const access=createPostgresAccessRepository({pool});
 if(env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT){
  await bootstrapFirstAdministrator({pool,accountId:env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT});
  env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT="";
 }
 const roleService=createRolePermissionsService({repository:access,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,verifyTargetAccount:access.verifyTargetAccount});
 const adminRolePermissions=createRolePermissionsDispatch({service:roleService});
 const dashboardService=createOperationalDashboardService({authorize:async({actor,permission})=>(await access.resolveAccess({accountId:actor.accountId})).capabilities.includes(permission),scopeResolver:({actor})=>access.resolveDepartmentScope({accountId:actor.accountId}),sources:{ecosystem:{read:({departmentIds})=>access.readAdminOverview({departmentIds})}}});
 const adminDashboard=createOperationalDashboardDispatch({dashboardService});
 const workspaceService=createWorkspaceBootstrapService({resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope});
 const adminWorkspace=createWorkspaceBootstrapDispatch({service:workspaceService});
 const workspaceHome=createWorkspaceHomeDispatch({service:createWorkspaceHomeService({resolveAccess:access.resolveAccess})});
 const resolveProducerSecret=async({producerId,keyVersion})=>{
  if(typeof producerId!=="string"||!/^[a-z0-9][a-z0-9._-]{1,79}$/.test(producerId)||!Number.isInteger(keyVersion))return null;
  const suffix=producerId.toUpperCase().replace(/[^A-Z0-9]/g,"_");
  return env["BARKALMO_PRODUCER_SECRET__"+suffix+"__V"+keyVersion]||null;
 };
 const identityRepository=createPostgresAccountAdministrationRepository({pool});
 let invitationSealer=null;
 const sealInvitationToken=async context=>{invitationSealer??=createInvitationTokenSealer({key:env.BARKALMO_INVITATION_ENCRYPTION_KEY});return invitationSealer.seal(context);};
 const identityService=createAccountAdministrationService({repository:identityRepository,resolveAccess:access.resolveAccess,verifyProviderAssertion:async()=>null,idFactory:randomUUID,sealInvitationToken});
 const identityAdministration=createAccountAdministrationDispatch({service:identityService});
 const platform=Object.freeze({access,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,authorize:access.authorize,identityService});
 const productDispatchers=await loadProductDispatchers({env,pool,platform});
 const sharedAiClient=createSharedAiClient({env,fetchImpl});
 console.info("Independent Barkalmo AI connector initialized",{configured:sharedAiClient.configured,engineUrlConfigured:typeof env.BARKALMO_AI_ENGINE_URL==="string"&&env.BARKALMO_AI_ENGINE_URL.length>0,appId:env.BARKALMO_AI_APP_ID||null});
 const aiChat=createAiChatDispatch({client:sharedAiClient});
 const aiAdmin=createAiAdminDispatch({client:sharedAiClient});
 const aiConversations=createAiConversationsDispatch({client:sharedAiClient});
 const careers=createCentralCareersDispatcher({pool});
 return Object.freeze({
  authenticate:auth,
  authorize:access.authorize,
  rateLimit:access.rateLimit,
  resolveAccess:access.resolveAccess,
  resolveDepartmentScope:access.resolveDepartmentScope,
  resolveProducerSecret,
  dispatchers:Object.freeze({adminRolePermissions,adminDashboard,adminWorkspace,workspaceHome,aiChat,aiAdmin,aiConversations,...productDispatchers,careers,adminAccountAdministration:identityAdministration,identityAdministration})
 });
}
