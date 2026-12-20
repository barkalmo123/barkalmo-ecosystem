import {randomUUID,createPrivateKey,createPublicKey} from "node:crypto";
import {createSupabaseAuthVerifier} from "./supabase-auth.js";
import {createCommunityRuntimeServices} from "../community/community-runtime-services.js";
import {createCommunityCentralDispatcher} from "../community/community-central-dispatch.js";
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
import {createEcosystemHelpResponder} from "../ai/ecosystem-help-responder.js";
import {createAiAdminDispatch} from "../ai/ai-admin-http.js";
import {createAiConversationsDispatch} from "../ai/ai-conversations-http.js";
import {createAiArtifactsDispatch} from "../ai/ai-artifacts-http.js";
import {createAiSubscriptionDispatch} from "../billing/ai-subscription-dispatch.js";
import {createAiBillingOperationalHealth} from "../billing/ai-billing-operational-health.js";
import {createPostgresAiBillingRepositories} from "../ai/postgres-ai-billing-repositories.js";
import {createEffectiveEntitlementService} from "../billing/effective-entitlements.js";
import {createUsageMeteringService} from "../billing/usage-metering.js";
import {createCodeStudioRuntimeDispatch} from "../code-studio/runtime-http.js";
import {createCentralCareersDispatcher} from "../careers/central-careers-adapter.js";
import {createCareersCvService} from "../careers/careers-cv-service.js";
import {createCommerceDispatcher} from "../commerce/commerce-dispatch.js";
import {createCommercePaymentAdminDispatch} from "../commerce/commerce-payment-admin-http.js";
import {createMerchantCommerceDispatch} from "../commerce/merchant-commerce-http.js";
import {createMerchantPaymentSettingsDispatch} from "../commerce/merchant-payment-settings-http.js";
import {createMerchantOnboardingDispatch} from "../commerce/merchant-onboarding-http.js";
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
import {createCentralPaystackAccountResolver} from "../billing/central-paystack-account.js";
import {createRideBookingDispatch} from "../ride/ride-booking-http.js";
import {createRideDriverDispatch} from "../ride/ride-driver-http.js";
import {createOsrmRouteProvider} from "../ride/osrm-route-provider.js";
import {loadBuiltInHrDispatchers} from "./hr-adapter-loader.js";
import {createLmsSchoolAdminDispatch} from "../lms-school/admin-bridge-dispatch.js";
import {createLmsSchoolTenantDispatch} from "../lms-school/central-tenant-dispatch.js";
import {createLmsSchoolPaymentCredentialVault} from "../lms-school/school-payment-credential-vault.js";
import {createLmsSchoolAccountBillingDispatch} from "../lms-school/account-billing-dispatch.js";
import {createIntegrationReadinessDispatch} from "../admin/integration-readiness.js";
import {createPublicCompanyTeamDispatch} from "../company/public-team-http.js";
import {createCompanySocialLinksDispatch} from "../company/social-links-http.js";
import {createCompanyPartnersDispatch} from "../company/partners-http.js";
import {createFinancePostgresRepositories} from "../finance/postgres-repositories.js";
import {createFinanceOperationalRepositories} from "../finance/postgres-operational-repositories.js";
import {createPostgresCompanyFinanceControl} from "../finance/postgres-company-finance-facade.js";
import {createCompanyFinanceDispatch} from "../finance/company-finance-http.js";
import {createExpenseClaimSettlementService} from "../finance/expense-claim-settlement.js";
import {createPostgresExpenseClaimSettlementRepository} from "../finance/postgres-expense-claim-settlement-repository.js";
import {createCompanyDisbursementService} from "../finance/company-disbursements.js";
import {createPostgresCompanyDisbursementRepository} from "../finance/postgres-company-disbursement-repository.js";
import {createCompanyDisbursementDispatch} from "../finance/company-disbursement-http.js";
import {createPaymentDestinationTokenSealer} from "../hr/payment-destination-token-sealer.js";
import {createCompanyPayoutProviderRegistry} from "../finance/company-payout-provider-registry.js";
import {createCompanyPayoutCallbackDispatch} from "../finance/company-payout-callback-http.js";
import {createCinemaStudioDispatch} from "../cinema-studio/cinema-studio-http.js";
import {createInvestorPlatformDispatch} from "../investor-platform/investor-platform-http.js";
import {createSharedNotificationPublisher} from "../notifications/shared-notification-publisher.js";
import {createFalQueueProvider} from "../cinema-studio/fal-queue-provider.js";
import {createCinemaStorageRuntime} from "../cinema-studio/cinema-storage-runtime.js";
import {createCinemaGenerationWorker} from "../cinema-studio/cinema-generation-worker.js";
import {createCinemaOutputModerator} from "../cinema-studio/cinema-output-moderator.js";
import {createBouncerWebsiteAssetScanner} from "../builder/bouncer-website-asset-scanner.js";
import {createOfflineCompanyDeviceService} from "../offline-company/device-registry-service.js";
import {createOfflineCompanyLeaseService} from "../offline-company/offline-authorization-lease.js";
import {createOfflineCompanyLeaseKeySet} from "../offline-company/lease-key-set.js";
import {createPostgresOfflineCompanyLeasePolicyRepository} from "../offline-company/postgres-lease-policy-repository.js";
import {createOfflineCompanyLeasePolicyService} from "../offline-company/lease-policy-service.js";
import {createPostgresOfflineCompanyDeviceRepository} from "../offline-company/postgres-device-registry-repository.js";
import {createOfflineCompanyDeviceDispatch} from "../offline-company/device-registry-http.js";
import {createOfflineCompanyReleaseService} from "../offline-company/release-service.js";
import {createPostgresOfflineCompanyReleaseRepository} from "../offline-company/postgres-release-repository.js";
import {createOfflineCompanyReleaseStorage} from "../offline-company/release-storage.js";
import {createOfflineCompanyReferenceService} from "../offline-company/reference-service.js";
import {createPostgresOfflineCompanyReferenceRepository} from "../offline-company/postgres-reference-repository.js";

export async function createPlatformAdapters({pool,env=process.env,fetchImpl=fetch}={}){
 const resolveCentralPaystackAccount=createCentralPaystackAccountResolver({pool,env});
 const companyPayoutProviders=await createCompanyPayoutProviderRegistry({env,fetchImpl});
 const auth=createSupabaseAuthVerifier({supabaseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY,fetchImpl,isSessionActive:async({sessionId,subject})=>{const q=await pool.query("select identity_private.is_auth_session_active($1::uuid,$2::uuid) as active",[sessionId,subject]);return q.rows?.[0]?.active===true;}});
 const access=createPostgresAccessRepository({pool});
 const offlineCompanyDeviceRepository=createPostgresOfflineCompanyDeviceRepository({pool});
 const offlineCompanyReferenceRepository=createPostgresOfflineCompanyReferenceRepository({pool});
 const offlineCompanyReleaseRepository=createPostgresOfflineCompanyReleaseRepository({pool});
 const offlineCompanyReleaseStorage=await createOfflineCompanyReleaseStorage({env});
 const offlineCompanyLeasePolicyRepository=createPostgresOfflineCompanyLeasePolicyRepository({pool});
 const authorizeOfflineCompany=async({actor,permission})=>{const resolved=await access.resolveAccess({accountId:actor.accountId});return Array.isArray(resolved?.capabilities)&&resolved.capabilities.includes(permission)};
 const offlineCompanyLeasePolicyService=createOfflineCompanyLeasePolicyService({repository:offlineCompanyLeasePolicyRepository,authorize:authorizeOfflineCompany});
 let offlineCompanyLeaseService=null;
 let offlineCompanyLeaseKeySet=null;
 const leasePrivatePem=env.BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_PRIVATE_KEY;
 const leaseKeyId=env.BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_KEY_ID;
 if(leasePrivatePem||leaseKeyId){
  if(typeof leasePrivatePem!=="string"||!leasePrivatePem.trim()||typeof leaseKeyId!=="string"||!leaseKeyId.trim())throw new Error("Offline Company lease signing requires both BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_PRIVATE_KEY and BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_KEY_ID.");
  const leasePrivateKey=createPrivateKey(leasePrivatePem.replace(/\\n/g,"\n"));
  const leasePublicKey=createPublicKey(leasePrivateKey);
  let previousLeaseKeys=[];
  try{previousLeaseKeys=JSON.parse(env.BARKALMO_OFFLINE_COMPANY_LEASE_PREVIOUS_PUBLIC_KEYS_JSON||"[]");}catch{throw new Error("BARKALMO_OFFLINE_COMPANY_LEASE_PREVIOUS_PUBLIC_KEYS_JSON must contain a valid JSON array of public verification keys.");}
  offlineCompanyLeaseKeySet=createOfflineCompanyLeaseKeySet({activeKeyId:leaseKeyId,activePublicKey:leasePublicKey,previousKeys:previousLeaseKeys});
  offlineCompanyLeaseService=createOfflineCompanyLeaseService({keyId:leaseKeyId,privateKey:leasePrivateKey,publicKey:leasePublicKey,policy:()=>offlineCompanyLeasePolicyRepository.getCurrent()});
 }
 const offlineCompanyDeviceService=createOfflineCompanyDeviceService({repository:offlineCompanyDeviceRepository,authorize:authorizeOfflineCompany,leaseService:offlineCompanyLeaseService});
 let offlineCompanyReleaseService=null;
 let offlineCompanyReleaseKeySet=null;
 const releasePrivatePem=env.BARKALMO_OFFLINE_COMPANY_RELEASE_SIGNING_PRIVATE_KEY;
 const releaseKeyId=env.BARKALMO_OFFLINE_COMPANY_RELEASE_SIGNING_KEY_ID;
 if(releasePrivatePem||releaseKeyId){
  if(typeof releasePrivatePem!=="string"||!releasePrivatePem.trim()||typeof releaseKeyId!=="string"||!releaseKeyId.trim())throw new Error("Offline Company release signing requires both BARKALMO_OFFLINE_COMPANY_RELEASE_SIGNING_PRIVATE_KEY and BARKALMO_OFFLINE_COMPANY_RELEASE_SIGNING_KEY_ID.");
  const releasePrivateKey=createPrivateKey(releasePrivatePem.replace(/\\n/g,"\n"));
  const releasePublicKey=createPublicKey(releasePrivateKey);
  offlineCompanyReleaseKeySet=Object.freeze({keys:[{keyId:releaseKeyId,algorithm:"Ed25519",publicKeyPem:releasePublicKey.export({type:"spki",format:"pem"}).toString()}]});
  if(offlineCompanyReleaseStorage)offlineCompanyReleaseService=createOfflineCompanyReleaseService({repository:offlineCompanyReleaseRepository,storage:offlineCompanyReleaseStorage,authorize:authorizeOfflineCompany,signingKey:releasePrivateKey,keyId:releaseKeyId});
 }
 const offlineCompanyReferenceService=createOfflineCompanyReferenceService({repository:offlineCompanyReferenceRepository,authorize:authorizeOfflineCompany});
 const offlineCompanyDevices=createOfflineCompanyDeviceDispatch({service:offlineCompanyDeviceService,policyService:offlineCompanyLeasePolicyService,leaseKeySet:offlineCompanyLeaseKeySet,releaseService:offlineCompanyReleaseService,releaseKeySet:offlineCompanyReleaseKeySet,referenceService:offlineCompanyReferenceService});
 const websiteAssetRuntime=await createWebsiteAssetRuntime({pool,env,fetchImpl});
 const communityAuthorization=createCommunityRuntimeServices({pool,authenticate:auth,fileStorage:websiteAssetRuntime?.storage,scanner:websiteAssetRuntime?.scanner});
 const communityCentral=createCommunityCentralDispatcher({authorization:communityAuthorization});
 let companyBeneficiaryTokenSealer=null;
 if(env.BARKALMO_HR_BENEFICIARY_TOKEN_KEY){try{companyBeneficiaryTokenSealer=createPaymentDestinationTokenSealer({key:env.BARKALMO_HR_BENEFICIARY_TOKEN_KEY});}catch{console.warn("Company disbursement beneficiary encryption unavailable; payout requests remain disabled.",{code:"BENEFICIARY_TOKEN_KEY_INVALID"});}}

 if(env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT){await bootstrapFirstAdministrator({pool,accountId:env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT});env.BARKALMO_BOOTSTRAP_ADMIN_SUBJECT="";}
 const roleService=createRolePermissionsService({repository:access,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,verifyTargetAccount:access.verifyTargetAccount});
 const adminRolePermissions=createRolePermissionsDispatch({service:roleService});
 const aiBillingHealth=createAiBillingOperationalHealth({pool});
 const dashboardService=createOperationalDashboardService({
  authorize:async({actor,permission})=>(await access.resolveAccess({accountId:actor.accountId})).capabilities.includes(permission),
  scopeResolver:({actor})=>access.resolveDepartmentScope({accountId:actor.accountId}),
  sources:{
   ecosystem:{read:({departmentIds})=>access.readAdminOverview({departmentIds})},
   operations:{read:async()=>{
    const snapshot=await aiBillingHealth.snapshot();
    return {
     status:snapshot.status==="healthy"?"healthy":"attention_required",
     updatedAt:snapshot.generatedAt,
     counts:{
      aiBillingStaleCheckouts:snapshot.checkouts.stale,
      aiBillingInitializingCheckouts:snapshot.checkouts.initializing,
      aiBillingInitializedCheckouts:snapshot.checkouts.initialized,
      aiBillingPaidUnarchivedCheckouts:snapshot.checkouts.paidUnarchived,
      aiBillingFailedWebhooks:snapshot.webhooks.failed,
      aiBillingReceivedWebhooks:snapshot.webhooks.received,
      aiBillingStaleWebhookLocks:snapshot.webhooks.staleLocks,
      aiBillingWebhookRetriesDue:snapshot.webhooks.retryDue,
      aiBillingWebhookRetriesExhausted:snapshot.webhooks.exhausted,
      aiBillingSubscriptionsPastDue:snapshot.subscriptions.pastDue,
      aiBillingSubscriptionsInGrace:snapshot.subscriptions.grace,
      aiBillingSubscriptionsSuspended:snapshot.subscriptions.suspended,
      aiBillingSubscriptionsUnchanged24h:snapshot.subscriptions.unchanged24h
     }
    };
   }}
  }
 });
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
 const platform=Object.freeze({access,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,authorize:access.authorize,identityService,communityAuthorization});
 const notificationPublisher=createSharedNotificationPublisher({pool});
 const investorPlatform=createInvestorPlatformDispatch({pool,resolveAccess:access.resolveAccess,publishNotification:notificationPublisher.publish});
 const productDispatchers=await loadProductDispatchers({env,pool,platform});
 const builtInHrAdapter=await loadBuiltInHrDispatchers({env,platform,pool,existing:productDispatchers});
 const builtInHrDispatchers=builtInHrAdapter.dispatchers;
 const sharedAiClient=createSharedAiClient({env,fetchImpl});
 const careersCv=createCareersCvService({pool,storage:websiteAssetRuntime?.storage,scanner:websiteAssetRuntime?.scanner,aiClient:sharedAiClient,fetchImpl});
 console.info("Independent Barkalmo AI connector initialized",{configured:sharedAiClient.configured,engineUrlConfigured:typeof env.BARKALMO_AI_ENGINE_URL==="string"&&env.BARKALMO_AI_ENGINE_URL.length>0,appId:env.BARKALMO_AI_APP_ID||null});
 let aiChat;
 const aiAdmin=createAiAdminDispatch({client:sharedAiClient});
 const aiConversations=createAiConversationsDispatch({client:sharedAiClient});
 let aiArtifacts;
 let aiProjectMetering=null,resolveAiProjectLimits=null,resolveAiFeatureLimits=null;
 if(typeof env.BARKALMO_AI_PLAN_CATALOGUE_JSON==="string"&&env.BARKALMO_AI_PLAN_CATALOGUE_JSON.trim()){
  try{
   const catalogue=JSON.parse(env.BARKALMO_AI_PLAN_CATALOGUE_JSON);
   if(!catalogue||!Array.isArray(catalogue.plans))throw new Error("Invalid AI plan catalogue.");
   const byId=new Map(catalogue.plans.map(plan=>[plan.id,plan]));
   const planResolver={
    async resolve({planId}){const plan=byId.get(planId);return plan?{id:plan.id,products:plan.products||{}}:null;},
    async resolveFree(){const plan=byId.get("free");return plan?{id:plan.id,products:plan.products||{}}:null;}
   };
   const repositories=createPostgresAiBillingRepositories({pool});
   const effective=createEffectiveEntitlementService({subscriptionRepository:repositories.subscriptionRepository,planResolver,usageResolver:repositories.usageResolver});
   aiProjectMetering=createUsageMeteringService({entitlementRepository:effective,reservationRepository:repositories.reservationRepository});
   resolveAiProjectLimits=async({userId,requestedFiles,idempotencyKey,reserve=true})=>{
    const effectivePlan=await effective.getEffectivePlan({accountId:userId,productId:"barkalmo-ai"});
    const product=effectivePlan.plan.products?.["barkalmo-ai"];
    const quotas=product?.quotas||{};
    const limits={maxFiles:quotas["ai.project.files"],maxInputBytes:quotas["ai.project.source_bytes"],maxOutputBytes:quotas["ai.project.archive_bytes"]};
    if(!product?.features?.includes("ai.project.generate")||!Number.isSafeInteger(limits.maxFiles)||!Number.isSafeInteger(limits.maxInputBytes)||!Number.isSafeInteger(limits.maxOutputBytes))return {allowed:false,reason:"AI_PROJECT_ENTITLEMENTS_INCOMPLETE"};
    if(requestedFiles>limits.maxFiles)return {allowed:false,reason:"AI_PROJECT_FILE_QUOTA_EXCEEDED",limit:limits.maxFiles,remaining:limits.maxFiles};
    if(reserve===false)return {allowed:true,limits};
    const reservation=await aiProjectMetering.reserve({accountId:userId,productId:"barkalmo-ai",feature:"ai.project.generate",units:1,idempotencyKey});
    return reservation.allowed?{allowed:true,reservationId:reservation.reservationId,limits}:{allowed:false,reason:reservation.reason,limit:reservation.limit,remaining:reservation.remaining};
   };
   resolveAiFeatureLimits=async({userId,feature,idempotencyKey,units=1})=>{
    if(typeof userId!=="string"||!userId.trim()||typeof feature!=="string"||!feature.trim())return {allowed:false,reason:"INVALID_AI_ENTITLEMENT_REQUEST"};
    const effectivePlan=await effective.getEffectivePlan({accountId:userId,productId:"barkalmo-ai"});
    const product=effectivePlan.plan.products?.["barkalmo-ai"];
    if(!product||!Array.isArray(product.features)||!product.features.includes(feature))return {allowed:false,reason:"AI_FEATURE_NOT_INCLUDED"};
    const reservation=await aiProjectMetering.reserve({accountId:userId,productId:"barkalmo-ai",feature,units,idempotencyKey});
    return reservation.allowed?{allowed:true,reservationId:reservation.reservationId,planId:effectivePlan.plan.id}:{allowed:false,reason:reservation.reason,limit:reservation.limit,remaining:reservation.remaining,planId:effectivePlan.plan.id};
   };
   console.info("Barkalmo AI plan metering initialized",{configured:true});
  }catch(error){console.warn("Barkalmo AI plan metering disabled",{code:"AI_BILLING_CONFIGURATION_INVALID"});}
 }else console.warn("Barkalmo AI plan metering disabled",{code:"AI_PLAN_CATALOGUE_NOT_CONFIGURED"});
 aiArtifacts=createAiArtifactsDispatch({client:sharedAiClient,resolveProjectLimits:resolveAiProjectLimits,resolveFeatureLimits:resolveAiFeatureLimits,metering:aiProjectMetering});
 aiChat=createAiChatDispatch({client:sharedAiClient,pool,helpResponder:createEcosystemHelpResponder(),resolveFeatureLimits:resolveAiFeatureLimits,metering:aiProjectMetering,resolveAccess:access.resolveAccess,env});
 const aiSubscriptions=createAiSubscriptionDispatch({pool,env,fetchImpl,resolveCentralPaystackAccount});
 const codeStudioRuntime=createCodeStudioRuntimeDispatch({env,fetchImpl});
 const cinemaProvider=createFalQueueProvider({apiKey:env.BARKALMO_CINEMA_FAL_API_KEY,modelId:env.BARKALMO_CINEMA_FAL_VIDEO_MODEL_ID||env.BARKALMO_CINEMA_FAL_MODEL_ID||"fal-ai/wan/v2.7/text-to-video",fetchImpl,fieldMap:{prompt:env.BARKALMO_CINEMA_FAL_PROMPT_FIELD,duration:env.BARKALMO_CINEMA_FAL_DURATION_FIELD,aspectRatio:env.BARKALMO_CINEMA_FAL_ASPECT_RATIO_FIELD,referenceImage:env.BARKALMO_CINEMA_FAL_REFERENCE_IMAGE_FIELD,resolution:env.BARKALMO_CINEMA_FAL_RESOLUTION_FIELD,audio:env.BARKALMO_CINEMA_FAL_AUDIO_URL_FIELD,generateAudio:env.BARKALMO_CINEMA_FAL_GENERATE_AUDIO_FIELD,safetyChecker:env.BARKALMO_CINEMA_FAL_SAFETY_FIELD||"enable_safety_checker"}});
 const cinemaReferenceVideoProvider=createFalQueueProvider({apiKey:env.BARKALMO_CINEMA_FAL_API_KEY,modelId:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_MODEL_ID||"fal-ai/wan/v2.7/reference-to-video",fetchImpl,fieldMap:{prompt:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_PROMPT_FIELD||"prompt",duration:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_DURATION_FIELD||"duration",aspectRatio:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_ASPECT_RATIO_FIELD||"aspect_ratio",referenceImage:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_IMAGE_FIELD||"reference_image_urls",resolution:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_RESOLUTION_FIELD||"resolution",audio:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_AUDIO_URL_FIELD||null,generateAudio:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_GENERATE_AUDIO_FIELD||env.BARKALMO_CINEMA_FAL_GENERATE_AUDIO_FIELD||null,safetyChecker:env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_SAFETY_FIELD||"enable_safety_checker"}});
 const cinemaImageProvider=createFalQueueProvider({apiKey:env.BARKALMO_CINEMA_FAL_API_KEY,modelId:env.BARKALMO_CINEMA_FAL_IMAGE_MODEL_ID||"fal-ai/nano-banana-2",fetchImpl,fieldMap:{prompt:env.BARKALMO_CINEMA_FAL_IMAGE_PROMPT_FIELD||"prompt",duration:env.BARKALMO_CINEMA_FAL_IMAGE_DURATION_FIELD||null,aspectRatio:env.BARKALMO_CINEMA_FAL_IMAGE_ASPECT_RATIO_FIELD||"aspect_ratio",referenceImage:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_FIELD||null,resolution:env.BARKALMO_CINEMA_FAL_IMAGE_RESOLUTION_FIELD||null,safetyTolerance:env.BARKALMO_CINEMA_FAL_IMAGE_SAFETY_FIELD||"safety_tolerance",safetyToleranceValue:env.BARKALMO_CINEMA_FAL_IMAGE_SAFETY_VALUE||"2"}});
 const cinemaImageReferenceProvider=createFalQueueProvider({apiKey:env.BARKALMO_CINEMA_FAL_API_KEY,modelId:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_MODEL_ID||"fal-ai/nano-banana-2/edit",fetchImpl,fieldMap:{prompt:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_PROMPT_FIELD||"prompt",duration:null,aspectRatio:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_ASPECT_RATIO_FIELD||"aspect_ratio",referenceImage:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_FIELD||"image_urls",resolution:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_RESOLUTION_FIELD||null,safetyTolerance:env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_SAFETY_FIELD||"safety_tolerance",safetyToleranceValue:env.BARKALMO_CINEMA_FAL_IMAGE_SAFETY_VALUE||"2"}});
 const cinemaModerator=createCinemaOutputModerator({endpoint:env.BARKALMO_CINEMA_MODERATION_URL,apiKey:env.BARKALMO_CINEMA_MODERATION_TOKEN,fetchImpl});
 let cinemaStorageRuntime=null,cinemaGenerationWorker=null;
 try{cinemaStorageRuntime=await createCinemaStorageRuntime({env});}catch(error){console.warn("Cinema Studio private storage disabled",{code:"CINEMA_STORAGE_CONFIGURATION_INVALID"});}
 let cinemaScanner=websiteAssetRuntime?.scanner||null;
 if(!cinemaScanner&&cinemaStorageRuntime&&env.BARKALMO_WEBSITE_ASSET_SCANNER_URL&&env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN){try{cinemaScanner=createBouncerWebsiteAssetScanner({endpoint:env.BARKALMO_WEBSITE_ASSET_SCANNER_URL,apiKey:env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN,objectStorage:cinemaStorageRuntime,fetchImpl});}catch{console.warn("Cinema Studio upload scanning disabled",{code:"CINEMA_SCANNER_CONFIGURATION_INVALID"});}}
 const cinemaStudio=createCinemaStudioDispatch({pool,env,resolveAccess:access.resolveAccess,storage:cinemaStorageRuntime,scanner:cinemaScanner});
 if((cinemaProvider.configured||cinemaImageProvider.configured)&&cinemaStorageRuntime?.configured&&cinemaModerator.configured){cinemaGenerationWorker=createCinemaGenerationWorker({pool,provider:cinemaProvider,imageProvider:cinemaImageProvider,referenceVideoProvider:cinemaReferenceVideoProvider,imageReferenceProvider:cinemaImageReferenceProvider,storage:cinemaStorageRuntime,moderator:cinemaModerator,fetchImpl});}
 console.info("Cinema Studio generation readiness",{providerConfigured:cinemaProvider.configured,imageProviderConfigured:cinemaImageProvider.configured,referenceVideoProviderConfigured:cinemaReferenceVideoProvider.configured,privateStorageConfigured:Boolean(cinemaStorageRuntime?.configured),moderationConfigured:Boolean(cinemaModerator.configured),workerEnabled:Boolean(cinemaGenerationWorker)});
 const careers=createCentralCareersDispatcher({pool,cvService:careersCv});
 const commerce=createCommerceDispatcher({pool,env});
 const commercePayments=createCommercePaymentAdminDispatch({pool});
 const merchantCommerce=createMerchantCommerceDispatch({pool,env});
 const merchantPaymentSettings=createMerchantPaymentSettingsDispatch({pool,env});
 const merchantOnboarding=createMerchantOnboardingDispatch({pool});
 const merchantFulfilment=createMerchantFulfilmentDispatch({pool});
 const commerceMerchantPaymentReview=createMerchantPaymentReviewDispatch({pool});
 const commerceCatalogueAdmin=createCommerceCatalogueAdminDispatch({pool});
 const hybridCyber=createHybridCyberDispatch({pool,resolveAccess:access.resolveAccess,resolveCentralPaystackAccount,recordDepartmentServicePayment:builtInHrAdapter.services?.recordDepartmentServicePayment});
 const customerCare=createCustomerCareDispatch({pool,resolveAccess:access.resolveAccess});
 const websiteBuilder=createWebsiteBuilderDispatch({pool,assetService:websiteAssetRuntime?.service});
 const lmsSchoolAdmin=createLmsSchoolAdminDispatch({env,fetchImpl,pool});
 let lmsSchoolPaymentCredentialVault=null;
 if(env.BARKALMO_LMS_SCHOOL_PAYMENT_VAULT_KEY){try{lmsSchoolPaymentCredentialVault=createLmsSchoolPaymentCredentialVault({key:env.BARKALMO_LMS_SCHOOL_PAYMENT_VAULT_KEY});}catch{console.warn("LMS school payment credential vault unavailable; credential writes remain disabled.",{code:"LMS_SCHOOL_VAULT_KEY_INVALID"});}}
 const lmsSchoolTenant=createLmsSchoolTenantDispatch({pool,resolveAccess:access.resolveAccess,credentialVault:lmsSchoolPaymentCredentialVault,env,fetchImpl});
 const lmsSchoolBilling=createLmsSchoolAccountBillingDispatch({pool,env,fetchImpl});
 const integrationReadiness=createIntegrationReadinessDispatch({env,resolveAccess:access.resolveAccess,getPaymentReadiness:async()=>{
  const key=typeof env.BARKALMO_HR_BENEFICIARY_TOKEN_KEY==="string"?Buffer.from(env.BARKALMO_HR_BENEFICIARY_TOKEN_KEY,"base64"):Buffer.alloc(0);
  let schema={status:"unknown",detail:"Central payout schema could not be inspected."};
  try{
   const q=await pool.query("select to_regclass('finance.company_disbursements') as disbursements,to_regclass('finance.company_disbursement_events') as events,exists(select 1 from information_schema.columns where table_schema='finance' and table_name='company_disbursements' and column_name='beneficiary_token_ciphertext') as encrypted_column,exists(select 1 from information_schema.columns where table_schema='finance' and table_name='company_disbursements' and column_name='provider_event_id') as provider_event_id,exists(select 1 from information_schema.columns where table_schema='finance' and table_name='company_disbursements' and column_name='provider_verified_at') as provider_verified_at,exists(select 1 from information_schema.columns where table_schema='finance' and table_name='company_disbursements' and column_name='provider_paid_at') as provider_paid_at");
   const ready=Boolean(q.rows?.[0]?.disbursements&&q.rows?.[0]?.events&&q.rows?.[0]?.encrypted_column&&q.rows?.[0]?.provider_event_id&&q.rows?.[0]?.provider_verified_at&&q.rows?.[0]?.provider_paid_at);
   schema={status:ready?"configured":"needs_migration",detail:ready?"Central disbursement tables and encrypted beneficiary column are present.":"Required central disbursement tables or encrypted beneficiary column are missing; the reviewed schema migrations have not been verified as applied."};
  }catch{schema={status:"unknown",detail:"Database schema inspection failed; do not initiate payouts."};}
  const payoutRails=await companyPayoutProviders.readiness();
  return {
   mpesaB2c:payoutRails.mpesa,
   bankTransfer:payoutRails.bank,
   encryption:{status:key.length===32?"configured":"needs_configuration",detail:key.length===32?"A valid 256-bit encryption key is present; its value is never returned.":"A valid base64-encoded 32-byte BARKALMO_HR_BENEFICIARY_TOKEN_KEY is not present."},
   vault:{status:env.BARKALMO_HR_BENEFICIARY_VAULT_MODULE?"configuration_present":"needs_configuration",detail:env.BARKALMO_HR_BENEFICIARY_VAULT_MODULE?"Vault adapter module path is set; successful module loading and callback verification must still be confirmed in HR runtime logs.":"Trusted beneficiary vault adapter module is not configured."},
   payoutProvider:{status:"rail_specific",detail:"M-Pesa B2C and bank transfer adapter status is reported separately above. Each rail remains independently gated."},
   schema
  };
 }});
 const publicCompanyTeam=createPublicCompanyTeamDispatch({pool,resolveAccess:access.resolveAccess});
 const companySocialLinks=createCompanySocialLinksDispatch({pool,resolveAccess:access.resolveAccess});
 const companyPartners=createCompanyPartnersDispatch({pool,resolveAccess:access.resolveAccess});
 console.info("Website Builder private media runtime",{configured:Boolean(websiteAssetRuntime),storageConfigured:Boolean(websiteAssetRuntime?.storage),scannerConfigured:Boolean(websiteAssetRuntime?.scanner)});
 const professionalServices=createProfessionalServicesDispatch({pool,resolveAccess:access.resolveAccess});
 const academy=createAcademyDispatch({pool});
 const academyBilling=createAcademyBillingDispatch({pool,resolveAccess:access.resolveAccess,env,fetchImpl});
 const academyOperations=createAcademyOperationsDispatch({pool,resolveAccess:access.resolveAccess});
 const academyEnrollmentOperations=createAcademyEnrollmentOperationsDispatch({pool,resolveAccess:access.resolveAccess});
 const academyAssessments=createAcademyAssessmentDispatch({pool,resolveAccess:access.resolveAccess});
 const academySchedules=createAcademyScheduleDispatch({pool,resolveAccess:access.resolveAccess});
 const academyFiles=createAcademyFileDispatch({pool,resolveAccess:access.resolveAccess,env,scanner:websiteAssetRuntime?.scanner||null});
 const servicePricing=createServicePricingDispatch({pool,resolveAccess:access.resolveAccess});
 const paymentProviderSettings=createPaymentProviderSettingsDispatch({pool,resolveAccess:access.resolveAccess,env,fetchImpl});
 const routeProvider=createOsrmRouteProvider({baseUrl:env.BARKALMO_ROUTING_API_URL,accessToken:env.BARKALMO_ROUTING_API_TOKEN,fetchImpl});
 const rideBooking=createRideBookingDispatch({pool,resolveAccess:access.resolveAccess,routeProvider});
 const rideDriver=createRideDriverDispatch({pool,resolveAccess:access.resolveAccess});
 let companyFinance=null,companyDisbursements=null,companyPayoutCallback=null;
 try{
  const schema=await pool.query("select to_regclass('finance.approval_requests') as approvals,to_regclass('finance.expense_claim_settlements') as reimbursements,to_regclass('finance.audit_events') as audit_events,to_regclass('finance.outbox_events') as outbox_events,to_regclass('finance.company_disbursements') as disbursements,to_regclass('finance.company_disbursement_events') as disbursement_events");
  const financeReady=["approvals","reimbursements","audit_events","outbox_events"].every(key=>Boolean(schema.rows?.[0]?.[key]));
  const disbursementReady=Boolean(schema.rows?.[0]?.disbursements&&schema.rows?.[0]?.disbursement_events);
  const disbursementRepository=disbursementReady?createPostgresCompanyDisbursementRepository({pool}):null;
  if(disbursementRepository)companyPayoutCallback=createCompanyPayoutCallbackDispatch({registry:companyPayoutProviders,repository:disbursementRepository});
  if(financeReady){
   const baseFinanceRepositories=createFinancePostgresRepositories({pool});
   const financeRepositories=createFinanceOperationalRepositories({pool,baseRepositories:baseFinanceRepositories});
   const financeControl=createPostgresCompanyFinanceControl({pool,operationalRepositories:financeRepositories,authorization:async({actor,permission})=>(await access.resolveAccess({accountId:actor.accountId})).capabilities.includes(permission),scopeResolver:({actor})=>access.resolveDepartmentScope({accountId:actor.accountId})});
   const reimbursementService=createExpenseClaimSettlementService({approvalRepository:financeControl.repositories.approvalRepository,repository:createPostgresExpenseClaimSettlementRepository({pool}),authorization:async({actor,permission})=>(await access.resolveAccess({accountId:actor.accountId})).capabilities.includes(permission),scopeResolver:({actor})=>access.resolveDepartmentScope({accountId:actor.accountId})});
   companyFinance=createCompanyFinanceDispatch({service:financeControl.service,expenseClaimSettlements:reimbursementService});
   if(disbursementReady){
    const disbursementService=createCompanyDisbursementService({repository:disbursementRepository,sourceResolver:{resolve:async({sourceType,sourceId})=>{
     if(sourceType!=="employee_reimbursement")return null;
     const approval=await financeControl.repositories.approvalRepository.get({approvalId:sourceId,scope:"barkalmo_company"});
     if(!approval||approval.kind!=="expense_claim"||approval.status!=="approved")return null;
     if(!approval.departmentId||!Number.isSafeInteger(Number(approval.amountMinor))||Number(approval.amountMinor)<=0||! /^[A-Z]{3}$/.test(approval.currency||""))return null;
     return {status:"approved",amountMinor:Number(approval.amountMinor),currency:approval.currency,departmentId:approval.departmentId,employeeId:null,beneficiaryToken:"hr-expense-claim:"+approval.referenceId};
    }},authorization:async({actor,permission})=>(await access.resolveAccess({accountId:actor.accountId})).capabilities.includes(permission),scopeResolver:({actor})=>access.resolveDepartmentScope({accountId:actor.accountId}),beneficiaryTokenSealer:companyBeneficiaryTokenSealer,providerResolver:async()=>null});
    companyDisbursements=createCompanyDisbursementDispatch({service:disbursementService});
   }
   console.info("Company Finance and employee reimbursement APIs enabled; provider verification remains separate.");
  }else console.warn("Company Finance API disabled until reviewed finance migrations 007 and 031 are applied.");
  if(!disbursementReady)console.warn("Super Admin disbursement API disabled until reviewed finance migrations 032 and 033 are applied.");
 }catch(error){console.warn("Company Finance API disabled; schema or repository setup is incomplete.",{code:error?.code||"FINANCE_SCHEMA_UNAVAILABLE"});}
 return Object.freeze({authenticate:auth,communityAuthorization,cinemaGenerationWorker,cinemaStorageRuntime,notificationPublisher,authorize:(route,identity)=>["ai-chat","ai-subscription-paystack-webhook"].includes(route?.id)&&!identity?true:access.authorize(route,identity),rateLimit:access.rateLimit,resolveAccess:access.resolveAccess,resolveDepartmentScope:access.resolveDepartmentScope,resolveProducerSecret,dispatchers:Object.freeze({communityCentral,cinemaStudio,...(companyFinance?{companyFinance}:{}),...(companyDisbursements?{companyDisbursements}:{}),...(companyPayoutCallback?{companyPayoutCallback}:{}),publicCompanyTeam,companySocialLinks,companyPartners,investorPlatform,offlineCompanyDevices,adminRolePermissions,adminDashboard,adminWorkspace,workspaceHome,aiChat,aiAdmin,aiConversations,aiArtifacts,aiSubscriptions,codeStudioRuntime,...builtInHrDispatchers,...productDispatchers,careers,commerce,commercePayments,merchantCommerce,merchantPaymentSettings,merchantOnboarding,merchantFulfilment,commerceMerchantPaymentReview,commerceCatalogueAdmin,hybridCyber,customerCare,websiteBuilder,lmsSchoolAdmin,lmsSchoolTenant,lmsSchoolBilling,professionalServices,integrationReadiness,academy,academyBilling,academyOperations,academyEnrollmentOperations,academyAssessments,academySchedules,academyFiles,servicePricing,paymentProviderSettings,rideBooking,rideDriver,adminAccountAdministration:identityAdministration,identityAdministration})});
}
