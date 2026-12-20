import { employeeOperationsRoutes } from "./employee-operations-routes.js";
import { publicCompanyTeamRoutes } from "./public-company-team-routes.js";
import { companySocialLinksRoutes } from "./company-social-links-routes.js";
import { companyPartnersRoutes } from "./company-partners-routes.js";
import { hrDepartmentRoutes } from "./hr-department-routes.js";
import { departmentManagerRoutes } from "./department-manager-routes.js";
import { workforcePlanningRoutes } from "./workforce-planning-routes.js";
import { payrollVisibilityRoutes } from "./payroll-visibility-routes.js";
import { companyFinanceGatewayRoutes } from "./company-finance-gateway-routes.js";
import { companyDisbursementRoutes } from "./company-disbursement-routes.js";
import { payrollDisbursementRoutes } from "./payroll-disbursement-routes.js";
import { employeePaymentDestinationRoutes } from "./employee-payment-destination-routes.js";
import { employeePaymentDestinationVerificationRoutes } from "./employee-payment-destination-verification-routes.js";
import { employeePaymentDestinationVaultCallbackRoutes } from "./employee-payment-destination-vault-callback-routes.js";
import { careersGatewayRoutes } from "./careers-routes.js";
import { hybridCyberRoutes } from "./hybrid-cyber-routes.js";
import { customerCareRoutes } from "./customer-care-routes.js";
import { websiteBuilderRoutes } from "./website-builder-routes.js";
import { lmsSchoolAdminRoutes } from "./lms-school-admin-routes.js";
import { lmsSchoolTenantRoutes } from "./lms-school-tenant-routes.js";
import { lmsSchoolBillingRoutes } from "./lms-school-billing-routes.js";
import { professionalServicesRoutes } from "./professional-services-routes.js";
import { academyRoutes } from "./academy-routes.js";
import { academyBillingRoutes } from "./academy-billing-routes.js";
import { academyOperationsRoutes } from "./academy-operations-routes.js";
import { academyEnrollmentOperationsRoutes } from "./academy-enrollment-operations-routes.js";
import { academyAssessmentRoutes } from "./academy-assessment-routes.js";
import { academyScheduleRoutes } from "./academy-schedule-routes.js";
import { academyFileRoutes } from "./academy-file-routes.js";
import { adminDashboardRoutes } from "./admin-dashboard-routes.js";
import { adminWorkspaceRoutes } from "./admin-workspace-routes.js";
import { adminRolePermissionRoutes } from "./admin-role-permissions-routes.js";
import { adminAccountAdministrationRoutes } from "./admin-account-administration-routes.js";
import { identityInvitationRoutes } from "./identity-invitation-routes.js";
import { auditSecurityRoutes } from "./audit-security-routes.js";
import { workspaceHomeRoutes } from "./workspace-home-routes.js";
import { employeeOnboardingRoutes } from "./employee-onboarding-routes.js";
import { employeeExitRoutes } from "./employee-exit-routes.js";
import { hrDomainRoutes } from "./hr-domain-routes.js";
import { validateGatewayRoutes } from "./route-policy.js";
import { aiGatewayRoutes } from "./ai-routes.js";
import { aiSubscriptionRoutes } from "./ai-subscription-routes.js";
import { codeStudioRuntimeRoutes } from "./code-studio-runtime-routes.js";
import { commerceCheckoutRoutes } from "./commerce-checkout-routes.js";
import { commercePaymentAdminRoutes } from "./commerce-payment-admin-routes.js";
import { merchantCommerceRoutes } from "./merchant-commerce-routes.js";
import { merchantPaymentSettingsRoutes } from "./merchant-payment-settings-routes.js";
import { merchantOnboardingRoutes } from "./merchant-onboarding-routes.js";

import { merchantFulfilmentRoutes } from "./merchant-fulfilment-routes.js";
import { commerceCatalogueAdminRoutes } from "./commerce-catalogue-admin-routes.js";
import { merchantPaymentReviewRoutes } from "./merchant-payment-review-routes.js";
import { customerCommerceRoutes } from "./customer-commerce-routes.js";
import { merchantProductReviewsRoutes } from "./merchant-product-reviews-routes.js";
import { publicProductReviewsRoutes } from "./public-product-reviews-routes.js";
import { servicePricingRoutes } from "./service-pricing-routes.js";
import { paymentProviderSettingsRoutes } from "./payment-provider-settings-routes.js";
import { rideBookingRoutes } from "./ride-booking-routes.js";
import { rideDriverRoutes } from "./ride-driver-routes.js";
import { integrationReadinessRoutes } from "./integration-readiness-routes.js";
import { communityGatewayRoutes } from "./community-routes.js";
import { cinemaStudioRoutes } from "./cinema-studio-routes.js";
import { investorPlatformRoutes } from "./investor-platform-routes.js";
import { offlineCompanyDeviceRoutes } from "./offline-company-device-routes.js";

export const ecosystemRoutes = Object.freeze([
  ...publicCompanyTeamRoutes, ...companySocialLinksRoutes, ...companyPartnersRoutes, ...employeeOperationsRoutes, ...hrDepartmentRoutes, ...departmentManagerRoutes, ...workforcePlanningRoutes,
  ...payrollVisibilityRoutes, ...payrollDisbursementRoutes, ...employeePaymentDestinationRoutes, ...employeePaymentDestinationVaultCallbackRoutes, ...employeePaymentDestinationVerificationRoutes, ...companyFinanceGatewayRoutes, ...companyDisbursementRoutes, ...careersGatewayRoutes, ...adminDashboardRoutes, ...adminWorkspaceRoutes, ...adminRolePermissionRoutes, ...adminAccountAdministrationRoutes, ...identityInvitationRoutes, ...auditSecurityRoutes, ...workspaceHomeRoutes, ...employeeOnboardingRoutes, ...employeeExitRoutes, ...hrDomainRoutes, ...customerCareRoutes, ...hybridCyberRoutes, ...websiteBuilderRoutes, ...lmsSchoolAdminRoutes, ...lmsSchoolTenantRoutes, ...lmsSchoolBillingRoutes, ...professionalServicesRoutes, ...academyRoutes, ...academyBillingRoutes, ...academyOperationsRoutes, ...academyEnrollmentOperationsRoutes, ...academyAssessmentRoutes, ...academyScheduleRoutes, ...academyFileRoutes, ...aiGatewayRoutes, ...aiSubscriptionRoutes, ...commerceCheckoutRoutes, ...commercePaymentAdminRoutes, ...merchantPaymentSettingsRoutes, ...merchantOnboardingRoutes, ...merchantFulfilmentRoutes, ...merchantProductReviewsRoutes, ...merchantCommerceRoutes, ...commerceCatalogueAdminRoutes, ...merchantPaymentReviewRoutes, ...customerCommerceRoutes, ...publicProductReviewsRoutes, ...servicePricingRoutes, ...paymentProviderSettingsRoutes, ...rideBookingRoutes, ...rideDriverRoutes, ...codeStudioRuntimeRoutes, ...integrationReadinessRoutes, ...communityGatewayRoutes, ...cinemaStudioRoutes, ...investorPlatformRoutes, ...offlineCompanyDeviceRoutes
].map(route => Object.freeze({ ...route, methods: Object.freeze([...route.methods]), requiredCapabilities: Object.freeze([...route.requiredCapabilities]) })));

export function validateEcosystemRoutes(routes = ecosystemRoutes) {
  const errors = validateGatewayRoutes(routes);
  const ids = new Set();
  for (const route of routes) { if (ids.has(route.id)) errors.push("Duplicate ecosystem route id: " + route.id); ids.add(route.id); }
  for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
    const a = routes[i], b = routes[j];
    const overlaps = a.pathPrefix === b.pathPrefix || a.pathPrefix.startsWith(b.pathPrefix + "/") || b.pathPrefix.startsWith(a.pathPrefix + "/");
    const pair=[a.id,b.id].sort().join("|");
    const explicitlyNested=["marketplace-storefront-detail|marketplace-storefront-list","merchant-commerce-api|merchant-onboarding-api","merchant-commerce-api|merchant-payment-settings","merchant-commerce-api|merchant-fulfilment-settings","commerce-admin-catalogue|commerce-merchant-payment-account-review","merchant-commerce-api|merchant-product-reviews-api","academy-course-content|academy-learner-assessments","academy-tutor-assessments|academy-tutor-modules","academy-tutor-sessions|academy-tutor-attendance","hybrid-cyber-customer-create|hybrid-cyber-deliverable-download","finance-reimbursement-reference|finance-reimbursements-list","finance-reimbursement-reference|finance-reimbursements-prepare","company-disbursements-decision|company-disbursements-list","company-disbursements-decision|company-disbursements-request","company-disbursements-request|company-payout-provider-callback","company-disbursements-decision|company-payout-provider-callback","hr-employee-account-link|hr-employee-create","hr-payment-destination-self|hr-payment-destination-verification","hr-payment-destination-vault-callback|hr-payment-destination-verification","cinema-studio-api|cinema-studio-payments-webhook","ai-subscription-paystack-webhook|ai-subscriptions"].includes(pair);
    if (overlaps && a.methods.some(method => b.methods.includes(method)) && !explicitlyNested) errors.push("Ambiguous route match: " + a.id + " and " + b.id);
  }
  return errors;
}
const routeDispatcherIds = Object.freeze({
  "public-company-team":"publicCompanyTeam", "admin-company-team":"publicCompanyTeam",
  "public-company-social-links":"companySocialLinks", "admin-company-social-links":"companySocialLinks",
  "public-company-partners":"companyPartners", "admin-company-partners":"companyPartners",
  "hr-employee-directory":"hrEmployeeOperations","hr-employee-create":"hrEmployeeOperations","hr-employee-item-write":"hrEmployeeOperations","hr-employee-account-link":"hrEmployeeOperations",
  "hr-departments-list":"hrEmployeeOperations","hr-departments-create":"hrEmployeeOperations","hr-departments-update":"hrEmployeeOperations","hr-departments-archive":"hrEmployeeOperations",
  "hr-payment-destination-self":"hrEmployeeOperations","hr-payment-destination-verification":"hrEmployeeOperations","hr-payment-destination-vault-callback":"hrEmployeeOperations","hr-payroll-workflow":"hrEmployeeOperations","hr-payroll-draft-list":"hrEmployeeOperations","hr-payroll-disbursement-request":"hrEmployeeOperations","hr-careers-vacancy-sync":"hrEmployeeOperations","hr-team-work-item":"hrEmployeeOperations","hr-team-my-work-items":"hrEmployeeOperations",
  "hr-workforce-positions":"hrWorkforcePlanning","hr-workforce-position-write":"hrWorkforcePlanning","hr-workforce-requisition-bulk":"hrWorkforcePlanning","hr-workforce-budgets":"hrWorkforcePlanning",
  "hr-workforce-budget-write":"hrWorkforcePlanning","hr-workforce-analysis":"hrWorkforcePlanning",
  "payroll-team-payment-status":"hrPayrollVisibility","payroll-compensation-amounts":"hrPayrollVisibility",
  "finance-entry":"companyFinance","finance-settlement":"companyFinance","finance-merchant-liability":"companyFinance",
  "finance-budget-write":"companyFinance","finance-supplier":"companyFinance","finance-approval-write":"companyFinance","finance-approval-list":"companyFinance","finance-dashboard":"companyFinance","finance-reimbursements-list":"companyFinance","finance-reimbursements-prepare":"companyFinance","finance-reimbursement-reference":"companyFinance",
  "company-disbursements-list":"companyDisbursements","company-disbursements-request":"companyDisbursements","company-disbursements-decision":"companyDisbursements","company-payout-provider-callback":"companyPayoutCallback",
  "community-central-session":"communityCentral",
  "community-profile-update":"communityCentral",
  "community-central-link":"communityCentral",
  "community-groups-read":"communityCentral",
  "community-messages-read":"communityCentral",
  "community-message-create":"communityCentral",
  "community-members-read":"communityCentral",
  "community-dm-conversations":"communityCentral",
  "community-dm-messages-read":"communityCentral",
  "community-dm-message-create":"communityCentral",
  "community-announcements-read":"communityCentral",
  "community-announcement-create":"communityCentral",
  "community-announcement-delete":"communityCentral",
  "community-files-read":"communityCentral",
  "community-file-upload":"communityCentral",
  "community-file-delete":"communityCentral",
  "careers-public-vacancies":"careers","careers-public-updates":"careers","careers-public-alerts":"careers","careers-public-jobs-compat":"careers","careers-candidate-api":"careers","careers-admin-api":"careers",
  "admin-operational-dashboard":"adminDashboard","admin-workspace-bootstrap":"adminWorkspace","workspace-home":"workspaceHome",
  "ai-chat":"aiChat","ai-connect-delegated":"aiChat","ai-subscriptions":"aiSubscriptions","ai-subscription-paystack-webhook":"aiSubscriptions","ai-admin":"aiAdmin","ai-conversations":"aiConversations","ai-artifacts":"aiArtifacts","ai-python":"aiArtifacts","code-studio-runtime-jobs":"codeStudioRuntime",
  "admin-role-permissions":"adminRolePermissions","admin-account-directory":"adminAccountAdministration","admin-account-administration":"adminAccountAdministration",
  "identity-invitation-accept":"identityAdministration","audit-event-ingest":"auditSecurity","admin-audit-events":"auditSecurity","admin-security-overview":"auditSecurity",
  "hr-onboarding-receive-hire":"hrEmployeeOnboarding","hr-onboarding-departments":"hrEmployeeOnboarding","hr-onboarding-approve-create-employee":"hrEmployeeOnboarding",
  "hr-onboarding-tasks":"hrEmployeeOnboarding","hr-onboarding-documents":"hrEmployeeOnboarding","hr-onboarding-equipment":"hrEmployeeOnboarding","hr-onboarding-account-activation":"hrEmployeeOnboarding","hr-onboarding-directory":"hrEmployeeOnboarding",
  "hr-domain-operations":"hrDomainOperations","hr-manager-team":"hrDepartmentManager","hr-manager-leave-queue":"hrDepartmentManager","hr-manager-leave-review":"hrDepartmentManager","hr-manager-attendance":"hrDepartmentManager","hr-manager-daily-payments":"hrDepartmentManager","hr-manager-workplace-requests":"hrDepartmentManager","hr-manager-workplace-request-review":"hrDepartmentManager","hr-finance-approved-expense-claims":"hrDepartmentManager",
  "hr-exit-directory":"hrEmployeeExit","hr-exit-request":"hrEmployeeExit","hr-exit-decision":"hrEmployeeExit","hr-exit-clearance":"hrEmployeeExit","hr-exit-final-payroll-review":"hrEmployeeExit","hr-exit-process":"hrEmployeeExit","hr-exit-revoke-retry":"hrEmployeeExit","hr-exit-replacement-draft":"hrEmployeeExit",
  "marketplace-storefront-list":"commerce","marketplace-product-list":"commerce","checkout-order-create":"commerce","checkout-order-read":"commerce","commerce-payment-module-settings":"commercePayments","merchant-commerce-api":"merchantCommerce","merchant-payment-settings":"merchantPaymentSettings","merchant-onboarding-api":"merchantOnboarding","merchant-fulfilment-settings":"merchantFulfilment","commerce-admin-catalogue":"commerceCatalogueAdmin","commerce-merchant-payment-account-review":"commerceMerchantPaymentReview","customer-commerce-api":"commerce","merchant-product-reviews-api":"commerce","public-product-reviews-api":"commerce",
  "website-builder-projects":"websiteBuilder","website-builder-assets":"websiteBuilder","website-builder-publication":"websiteBuilder","website-builder-admin-publications":"websiteBuilder","website-builder-admin-publication-action":"websiteBuilder",
  "lms-school-tenant-api":"lmsSchoolTenant", "lms-school-payment-webhook":"lmsSchoolTenant",
  "lms-school-admin-directory":"lmsSchoolAdmin","lms-school-admin-users":"lmsSchoolAdmin","lms-school-admin-user-approve":"lmsSchoolAdmin","lms-school-admin-actions":"lmsSchoolAdmin","lms-school-admin-account-link":"lmsSchoolAdmin",
  "lms-school-billing-plans":"lmsSchoolBilling","lms-school-billing-subscriptions":"lmsSchoolBilling","lms-school-billing-sync":"lmsSchoolBilling",
  "academy-public-catalogue":"academy","academy-enrollments":"academy","academy-learner-billing":"academyBilling","academy-payment-initialize":"academyBilling","academy-payment-verify":"academyBilling","academy-paystack-webhook":"academyBilling","academy-admin-billing-settings":"academyBilling",
  "academy-admin-billing-payments":"academyBilling","academy-course-content":"academy","academy-progress":"academy",
  "academy-payment-submissions":"academy","academy-admin-enrollment-queue":"academyEnrollmentOperations","academy-admin-enrollment-quote":"academyEnrollmentOperations","academy-admin-payment-review":"academyEnrollmentOperations","academy-tutor-assessments":"academyAssessments","academy-tutor-assessment-reviews":"academyAssessments","academy-tutor-question-bank":"academyAssessments","academy-tutor-assessment-publish":"academyAssessments","academy-learner-assessments":"academyAssessments","academy-learner-assessment-attempt":"academyAssessments",
  "academy-tutor-sessions":"academySchedules","academy-tutor-session-update":"academySchedules","academy-tutor-attendance":"academySchedules","academy-learner-sessions":"academySchedules","academy-learner-attendance":"academySchedules","academy-learner-completion":"academySchedules","academy-admin-completion-candidates":"academySchedules","academy-admin-completion-override":"academySchedules","academy-certificate-verify":"academySchedules",
  "academy-admin-certificate-revoke":"academySchedules","academy-file-list":"academyFiles","academy-file-upload-init":"academyFiles","academy-file-finalize":"academyFiles","academy-file-download":"academyFiles","academy-admin-courses":"academyOperations","academy-admin-course-update":"academyOperations","academy-tutor-courses":"academyOperations","academy-tutor-modules":"academyOperations","academy-tutor-lesson-create":"academyOperations","academy-tutor-module-publish":"academyOperations","academy-tutor-lesson-publish":"academyOperations",
  "admin-service-pricing":"servicePricing",
  "admin-payment-provider-settings":"paymentProviderSettings",
  "ride-notifications":"rideBooking","ride-customer-booking":"rideBooking","ride-admin-operations":"rideBooking",
  "ride-driver-profile":"rideDriver","ride-driver-location":"rideDriver","ride-driver-availability":"rideDriver","ride-driver-trips":"rideDriver","ride-admin-drivers":"rideDriver",
  "professional-services-public-catalogue":"professionalServices","professional-services-customer-create":"professionalServices","professional-services-customer-list":"professionalServices","professional-services-operations-queue":"professionalServices","professional-services-operations-update":"professionalServices","professional-services-catalogue-admin":"professionalServices","admin-ecosystem-integrations":"integrationReadiness",
  "customer-care-case-create":"customerCare","customer-care-conversation-access":"customerCare","customer-care-conversation-reply":"customerCare","customer-care-public-settings":"customerCare","customer-care-admin-settings":"customerCare","customer-care-admin-cases":"customerCare","customer-care-admin-conversation":"customerCare",
  "hybrid-cyber-public-catalogue":"hybridCyber","hybrid-cyber-public-options":"hybridCyber","hybrid-cyber-admin-options":"hybridCyber","hybrid-cyber-deliverable-download":"hybridCyber","hybrid-cyber-payment-initialize":"hybridCyber","hybrid-cyber-payment-verify":"hybridCyber","hybrid-cyber-paystack-webhook":"hybridCyber","hybrid-cyber-public-updates":"hybridCyber","hybrid-cyber-public-contacts":"hybridCyber","hybrid-cyber-customer-create":"hybridCyber","hybrid-cyber-customer-list":"hybridCyber","hybrid-cyber-guest-track":"hybridCyber","hybrid-cyber-admin-catalogue":"hybridCyber","hybrid-cyber-admin-catalogue-update":"hybridCyber","hybrid-cyber-operations-queue":"hybridCyber","hybrid-cyber-operations-update":"hybridCyber","hybrid-cyber-admin-updates":"hybridCyber","hybrid-cyber-admin-contacts":"hybridCyber","hybrid-cyber-care-create":"hybridCyber","hybrid-cyber-care-thread":"hybridCyber","hybrid-cyber-care-message":"hybridCyber","hybrid-cyber-care-admin-thread":"hybridCyber","hybrid-cyber-care-admin-message":"hybridCyber","hybrid-cyber-care-queue":"hybridCyber","hybrid-cyber-care-update":"hybridCyber", "cinema-studio-api":"cinemaStudio","cinema-studio-payments-webhook":"cinemaStudio",
  "investor-public-opportunities":"investorPlatform","investor-profile":"investorPlatform","investor-applications":"investorPlatform","investor-issuers":"investorPlatform","investor-issuer-opportunities":"investorPlatform","investor-admin-review":"investorPlatform","investor-loan-account":"investorPlatform","investor-account-progress":"investorPlatform","investor-notifications":"investorPlatform","investor-loan-requests":"investorPlatform","investor-admin-loan-policy":"investorPlatform","investor-admin-loan-review":"investorPlatform","investor-loan-offers":"investorPlatform","investor-admin-loan-offers":"investorPlatform","investor-loan-agreements":"investorPlatform","investor-admin-loan-agreements":"investorPlatform","investor-contribution-evidence":"investorPlatform","investor-admin-contribution-evidence":"investorPlatform","investor-repayment-evidence":"investorPlatform","investor-admin-repayment-evidence":"investorPlatform","investor-admin-due-date-settlements":"investorPlatform","investor-admin-earnings":"investorPlatform",
  "offline-company-reference-published":"offlineCompanyDevices", "offline-company-reference-admin-list":"offlineCompanyDevices", "offline-company-reference-create":"offlineCompanyDevices", "offline-company-reference-update":"offlineCompanyDevices", "offline-company-reference-publish":"offlineCompanyDevices", "offline-company-reference-withdraw":"offlineCompanyDevices",
  "offline-company-release-keys":"offlineCompanyDevices", "offline-company-release-upload":"offlineCompanyDevices", "offline-company-release-finalize":"offlineCompanyDevices", "offline-company-release-publish":"offlineCompanyDevices", "offline-company-release-withdraw":"offlineCompanyDevices", "offline-company-release-list":"offlineCompanyDevices", "offline-company-release-download":"offlineCompanyDevices", "offline-company-lease-keys":"offlineCompanyDevices", "offline-company-lease-policy":"offlineCompanyDevices", "offline-company-activation-key-issue":"offlineCompanyDevices", "offline-company-device-challenge":"offlineCompanyDevices", "offline-company-device-verify":"offlineCompanyDevices", "offline-company-device-lease":"offlineCompanyDevices", "offline-company-device-enroll":"offlineCompanyDevices", "offline-company-device-self":"offlineCompanyDevices", "offline-company-device-pending":"offlineCompanyDevices", "offline-company-device-decision":"offlineCompanyDevices", "offline-company-device-credential-rotate":"offlineCompanyDevices", "investor-earnings":"investorPlatform"
});
export function createEcosystemDispatch({ dispatchers = {} } = {}) {
  return async function dispatch(route, request) {
    const key = routeDispatcherIds[route?.id];
    if (!key || typeof dispatchers[key] !== "function") return new Response(JSON.stringify({ error: { code:"PRODUCT_ADAPTER_UNAVAILABLE", message:"The requested product adapter is not configured.", requestId:request?.requestId }}), { status:503, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"} });
    return dispatchers[key](route, request);
  };
}
export const ecosystemDispatcherMap = routeDispatcherIds;
export function getEcosystemDispatcherCoverage(dispatchers = {}, routes = ecosystemRoutes) {
  const knownRouteIds = new Set(routes.map(route => route.id));
  const missing = routes.filter(route => { const key = routeDispatcherIds[route.id]; return !key || typeof dispatchers[key] !== "function"; }).map(route => route.id);
  const staleMappings = Object.keys(routeDispatcherIds).filter(routeId => !knownRouteIds.has(routeId));
  return Object.freeze({complete:missing.length===0&&staleMappings.length===0,totalRoutes:routes.length,configuredRoutes:routes.length-missing.length,missingRouteIds:Object.freeze(missing),staleMappingIds:Object.freeze(staleMappings)});
}
