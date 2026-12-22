import {ecosystemDispatcherMap} from "../gateway/ecosystem-routes.js";
const MODULE_BY_DISPATCHER=Object.freeze({
 commerce:"business-commerce",commercePayments:"business-commerce",merchantCommerce:"business-commerce",merchantFulfilment:"business-commerce",merchantOnboarding:"business-commerce",merchantPaymentSettings:"business-commerce",commerceCatalogueAdmin:"business-commerce",commerceMerchantPaymentReview:"business-commerce",
 academy:"academy",academyAssessments:"academy",academyBilling:"academy",academyEnrollmentOperations:"academy",academyFiles:"academy",academyOperations:"academy",academySchedules:"academy",
 aiAdmin:"barkalmo-ai",aiArtifacts:"barkalmo-ai",aiChat:"barkalmo-ai",aiConversations:"barkalmo-ai",aiSubscriptions:"barkalmo-ai",codeStudioRuntime:"code-studio",
 careers:"careers",cinemaStudio:"cinema-studio",communityCentral:"community",connectWorkspaceAdmin:"barkalmo-connect",
 companyDisbursements:"finance",companyFinance:"finance",companyPayoutCallback:"finance",
 hrDepartmentManager:"hr",hrDomainOperations:"hr",hrEmployeeExit:"hr",hrEmployeeOnboarding:"hr",hrEmployeeOperations:"hr",hrPayrollVisibility:"hr",hrWorkforcePlanning:"hr",
 hybridCyber:"hybrid-cyber",investorPlatform:"investor-platform",lmsSchoolAdmin:"lms-school",lmsSchoolBilling:"lms-school",lmsSchoolTenant:"lms-school",
 professionalServices:"professional-services",rideBooking:"ride",rideDriver:"ride",websiteBuilder:"website-builder"
});
export function getModuleIdForGatewayRoute(route){const key=route?.id?ecosystemDispatcherMap[route.id]:null;return key?MODULE_BY_DISPATCHER[key]??null:null;}
export function createModuleAvailabilityGatewayPolicy({service}={}){if(!service||typeof service.getPublicState!=="function")throw new TypeError("Module availability service is required.");return async function check({route,identity,method}={}){const moduleId=getModuleIdForGatewayRoute(route);if(!moduleId)return null;return service.getPublicState({moduleId,accountId:identity?.subject??null,method});};}
export const MODULE_AVAILABILITY_DISPATCHERS=MODULE_BY_DISPATCHER;
