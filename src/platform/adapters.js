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
import {createCodeStudioRuntimeDispatch} from "../code-studio/runtime-http.js";
import {createCentralCareersDispatcher} from "../careers/central-careers-adapter.js";
import {createCareersCvService} from "../careers/careers-cv-service.js";
import {createCommerceDispatcher} from "../commerce/commerce-dispatch.js";
import {createCommercePaymentAdminDispatch} from "../commerce/commerce-payment-admin-http.js";
import {createMerchantCommerceDispatch} from "../commerce/merchant-commerce-http.js";
import {createMerchantPaymentSettingsDispatch} from "../commerce/merchant-payment-settings-http.js";
import {createMerchantOnboardingDispatch} from "../commerce/merchant-onboarding-http.js";
import {createDarajaStkPushDispatch} from "../commerce/daraja-stk-push-http.js";
import {createMerchantFulfilmentDispatch} from "../commerce/merchant-fulfilment-http.js";
import {createMerchantPaymentReviewDispatch} from "../commerce/merchant-payment-review-http.js";
import {createCommerceCatalogueAdminDispatch} from "../commerce/commerce-catalogue-admin-http.js";
import {createHybridCyberDispatch} from "../cyber/hybrid-cyber-http.js";
import {createCustomerCareDispatch} from "../support/customer-care-http.js";
import {createWebsiteBuilderDispatch} from "../builder/website-builder-dispatch.js";
import {createWebsiteAssetRuntime} from "../builder/asset-runtime.js";
import {createProfessionalServicesDispatch} from "../services/professional-services-http.js";
import {createAcademyDispatch} from "../academy/academy-http.js";
import {createAcademyBillingDispatch} from "../academy/academy-billing-http.js";
import {createAcademyOperationsDispatch} from "../academy/academy-operations-http.js";
import {createAcademyEnrollmentOperationsDispatch} from "../academy/academy-enrollment-operations-http.js";
import {createAcademyAssessmentDispatch} from "../academy/academy-assessment-http.js";
import {createAcademyScheduleDispatch} from "../academy/academy-schedule-http.js";
import {createAcademyFileDispatch} from "../academy/academy-file-http.js";
import {createServicePricingDispatch} from "../billing/service-pricing-http.js";
import {createPaymentProviderSettingsDispatch} from "../billing/payment-provider-settings-http.js";
import {createRideBookingDispatch} from "../ride/ride-booking-http.js";
import {createRideDriverDispatch} from "../ride/ride-driver-http.js";
import {createOsrmRouteProvider} from "../ride/osrm-route-provider.js";
import {createProductAdapters as createHrProductAdapters} from "../hr/product-adapter.js";

export async function createPlatformAdapters({pool,env=process.env,fetchImpl=fetch}={}){
 const auth=createSupabaseAuthVerifier({supabaseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,fetchImpl,isSessionActive:async({sessionId,subject})=>{const q=await pool.query("select identity_private.is_auth_session_active($1::uuid,$2::uuid) as active",[sessionId,subject]);return q.rows?.[0]?.active===true;}});
 const access=createPostgresAccessRepository({pool});
 if(env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT){await bootstrapFirstAdministrator({pool,accountId:env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT});env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT="";}
 const roleService=createRolePermissionsService({repository:access,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,verifyTargetAccount:access.verifyTargetAccount});
 const adminRolePermissions=createRolePermissionsDispatch({service:roleService});
 const dashboardService=createOperationalDashboardService({authorize:async({actor,permission})=>(await access.resolveAccess({accountId:actor.accountId})).capabilities.includes(permission),scopeResolver:({actor})=>access.resolveDepartmentScope({accountId:actor.accountId}),sources:{ecosystem:{read:({departmentIds})=>access.readAdminOverview({departmentIds})}}});
 const adminDashboard=createOperationalDashboardDispatch({dashboardService});
 const workspaceService=createWorkspaceBootstrapService({resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope});
 const adminWorkspace=createWorkspaceBootstrapDispatch({service:workspaceService});
 const workspaceHome=createWorkspaceHomeDispatch({service:createWorkspaceHomeService({resolveAccess:access.resolveAccess})});
 const resolveProducerSecret=async({producerId,keyVersion})=>{if(typeof producerId!=="string"||!/^[a-z0-9][a-z0-9._-]{1,79}$/.test(producerId)||!Number.isInteger(keyVersion))return null;const suffix=producerId.toUpperCase().replace(/[^A-Z0-9]/g,"_");return env["BARKALMO_PRODUCER_SECRET__"+suffix+"__V"+keyVersion]||null;};
 const identityRepository=createPostgresAccountAdministrationRepository({pool});
 let invitationSealer=null;
 const sealInvitationToken=async context=>{invitationSealer??=createInvitationTokenSealer({key:env.BARKALMO_INVITATION_ENCRYPTION_KEY});return invitationSealer.seal(context);};
 const identityService=createAccountAdministrationService({repository:identityRepository,resolveAccess:access.resolveAccess,verifyProviderAssertion:async()=>null,idFactory:randomUUID,sealInvitationToken});
 const identityAdministration=createAccountAdministrationDispatch({service:identityService});
 const platform=Object.freeze({access,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,authorize:access.authorize,identityService});
 const productDispatchers=await loadProductDispatchers({env,pool,platform});
 // HR is a first-party product with its own database. Mount it directly when
 // configured, while preserving the generic adapter loader for other products.
 let builtInHrDispatchers=Object.freeze({});
 if(!productDispatchers.hrEmployeeOperations&&env.BARKALMO_HR_DATABASE_URL){
  try{
   const hr=await createHrProductAdapters({env,platform,pool});
   builtInHrDispatchers=hr.dispatchers||Object.freeze({});
  }catch(error){
   console.warn("Dedicated HR adapter was not mounted; HR routes remain unavailable until its database and TLS configuration are valid.",{code:typeof error?.code==="string"?error.code:"HR_ADAPTER_UNAVAILABLE"});
  }
 }
 const sharedAiClient=createSharedAiClient({env,fetchImpl});
 const websiteAssetRuntime=await createWebsiteAssetRuntime({pool,env,fetchImpl});
 const careersCv=createCareersCvService({pool,storage:websiteAssetRuntime?.storage,scanner:websiteAssetRuntime?.scanner,aiClient:sharedAiClient,fetchImpl});
 console.info("Independent Barkalmo AI connector initialized",{configured:sharedAiClient.configured,engineUrlConfigured:typeof env.BARKALMO_AI_ENGINE_URL==="string"&&env.BARKALMO_AI_ENGINE_URL.length>0,appId:env.BARKALMO_AI_APP_ID||null});
 const aiChat=createAiChatDispatch({client:sharedAiClient,pool});
 const aiAdmin=createAiAdminDispatch({client:sharedAiClient});
 const aiConversations=createAiConversationsDispatch({client:sharedAiClient});
 const codeStudioRuntime=createCodeStudioRuntimeDispatch({env,fetchImpl});
 const careers=createCentralCareersDispatcher({pool,cvService:careersCv});
 const commerce=createCommerceDispatcher({pool,env});
 const commercePayments=createCommercePaymentAdminDispatch({pool});
 const merchantCommerce=createMerchantCommerceDispatch({pool,env});
 const merchantPaymentSettings=createMerchantPaymentSettingsDispatch({pool,env});
 const merchantOnboarding=createMerchantOnboardingDispatch({pool});
 const merchantDarajaPayments=createDarajaStkPushDispatch({pool,env,fetchImpl});
 const merchantFulfilment=createMerchantFulfilmentDispatch({pool});
 const commerceMerchantPaymentReview=createMerchantPaymentReviewDispatch({pool});
 const commerceCatalogueAdmin=createCommerceCatalogueAdminDispatch({pool});
 const hybridCyber=createHybridCyberDispatch({pool,resolveAccess:access.resolveAccess});
 const customerCare=createCustomerCareDispatch({pool,resolveAccess:access.resolveAccess});
 const websiteBuilder=createWebsiteBuilderDispatch({pool,assetService:websiteAssetRuntime?.service});
 console.info("Website Builder private media runtime",{configured:Boolean(websiteAssetRuntime),storageConfigured:Boolean(websiteAssetRuntime?.storage),scannerConfigured:Boolean(websiteAssetRuntime?.scanner)});
 const professionalServices=createProfessionalServicesDispatch({pool,resolveAccess:access.resolveAccess});
 const academy=createAcademyDispatch({pool});
 const academyBilling=createAcademyBillingDispatch({pool,resolveAccess:access.resolveAccess,env,fetchImpl});
 const academyOperations=createAcademyOperationsDispatch({pool,resolveAccess:access.resolveAccess});
 const academyEnrollmentOperations=createAcademyEnrollmentOperationsDispatch({pool,resolveAccess:access.resolveAccess});
 const academyAssessments=createAcademyAssessmentDispatch({pool,resolveAccess:access.resolveAccess});
 const academySchedules=createAcademyScheduleDispatch({pool,resolveAccess:access.resolveAccess});
 const academyFiles=createAcademyFileDispatch({pool,resolveAccess:access.resolveAccess,env});
 const servicePricing=createServicePricingDispatch({pool,resolveAccess:access.resolveAccess});
 const paymentProviderSettings=createPaymentProviderSettingsDispatch({pool,resolveAccess:access.resolveAccess});
 const routeProvider=createOsrmRouteProvider({baseUrl:env.BARKALMO_ROUTING_API_URL,accessToken:env.BARKALMO_ROUTING_API_TOKEN,fetchImpl});
 const rideBooking=createRideBookingDispatch({pool,resolveAccess:access.resolveAccess,routeProvider});
 const rideDriver=createRideDriverDispatch({pool,resolveAccess:access.resolveAccess});
 return Object.freeze({authenticate:auth,authorize:access.authorize,rateLimit:access.rateLimit,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,resolveProducerSecret,dispatchers:Object.freeze({adminRolePermissions,adminDashboard,adminWorkspace,workspaceHome,aiChat,aiAdmin,aiConversations,codeStudioRuntime,...builtInHrDispatchers,...productDispatchers,careers,commerce,commercePayments,merchantCommerce,merchantPaymentSettings,merchantOnboarding,merchantDarajaPayments,merchantFulfilment,commerceMerchantPaymentReview,commerceCatalogueAdmin,hybridCyber,customerCare,websiteBuilder,professionalServices,academy,academyBilling,academyOperations,academyEnrollmentOperations,academyAssessments,academySchedules,academyFiles,servicePricing,paymentProviderSettings,rideBooking,rideDriver,adminAccountAdministration:identityAdministration,identityAdministration})});
}
