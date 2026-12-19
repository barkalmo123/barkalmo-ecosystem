import {createPostgresHrRepositories} from "./postgres-repositories.js";
import {createPostgresHrPool} from "./postgres-pool.js";
import {createEmployeeOperations} from "./employee-operations.js";
import {createEmployeeOperationsDispatch} from "./employee-operations-http.js";
import {createDepartmentOperations} from "./department-operations.js";
import {createDepartmentDispatch} from "./department-administration-http.js";
import {createPostgresEmployeeOnboardingRepository} from "./postgres-onboarding-repository.js";
import {createEmployeeOnboardingService} from "./employee-onboarding.js";
import {createEmployeeOnboardingDispatch} from "./employee-onboarding-http.js";
import {validateHrOnboardingIntegrations} from "./onboarding-integration-contract.js";
import {createPostgresEmployeeExitRepository} from "./postgres-employee-exit-repository.js";
import {createEmployeeExitService} from "./employee-exit.js";
import {createEmployeeExitDispatch} from "./employee-exit-http.js";
import {createPostgresHrDomainRepositories} from "./postgres-domain-repositories.js";
import {createWorkforcePlanning} from "./workforce-planning.js";
import {createWorkforcePlanningDispatch} from "./workforce-planning-http.js";
import {createPayrollVisibilityService} from "./payroll-visibility.js";
import {createPayrollPreparation} from "./payroll-preparation.js";
import {createCompanyPayrollRulesService} from "./company-payroll-rules.js";
import {createEmployeePrivateDocuments} from "./employee-private-documents.js";
import {createPrivateHrDocumentAdapter} from "./private-document-adapter.js";
import {createPayrollInputAdministration} from "./payroll-input-administration.js";
import {createPayrollVisibilityDispatch} from "./payroll-visibility-http.js";
import {createAttendanceOperations} from "./attendance-operations.js";
import {createAssetManagementService} from "./asset-management.js";
import {createPerformanceDevelopment} from "./performance-development.js";
import {createEmployeeSelfService} from "./employee-self-service.js";
import {createEmployeeRecordsWorkspace} from "./employee-records-workspace.js";
import {createHrDomainDispatch} from "./hr-domain-http.js";
import {createTeamWorkOperations} from "./team-work-operations.js";
import {createTeamWorkDispatch} from "./team-work-http.js";
import {createDepartmentManagerOperations} from "./department-manager-operations.js";
import {createDepartmentManagerDispatch} from "./department-manager-http.js";
import {createDepartmentServicePayments} from "./department-service-payments.js";
import {createPostgresDepartmentServicePaymentsRepository} from "./postgres-department-service-payments-repository.js";
import {createPayrollDisbursementBridge} from "./payroll-disbursement.js";
import {createPayrollDisbursementDispatch} from "./payroll-disbursement-http.js";
import {createEmployeePaymentDestinations} from "./employee-payment-destinations.js";
import {createEmployeePaymentDestinationDispatch} from "./employee-payment-destination-http.js";
import {createPaymentDestinationVerificationDispatch} from "./employee-payment-destination-verification-http.js";
import {createPaymentDestinationVaultCallbackDispatch} from "./employee-payment-destination-vault-callback-http.js";
import {createPaymentDestinationTokenSealer} from "./payment-destination-token-sealer.js";
import {createCompanyDisbursementService} from "../finance/company-disbursements.js";
import {createPostgresCompanyDisbursementRepository} from "../finance/postgres-company-disbursement-repository.js";
import {createCompanyPayoutProviderRegistry} from "../finance/company-payout-provider-registry.js";

/**
 * HR uses its dedicated Barkalmo HR database. It is intentionally independent
 * from the central ecosystem database. The shared platform is used only for
 * trusted identity/capability checks; all HR domain repositories use this pool.
 */
export async function createProductAdapters({env=process.env,platform,pool:ecosystemPool,hrPoolFactory=createPostgresHrPool}={}){
 const pool=hrPoolFactory({env});
 if(!platform?.access?.resolveAccess||!platform?.access?.resolveDepartmentScope)throw new TypeError("Trusted central access resolvers are required.");
 try{
  const probe=await pool.query(`select
   to_regclass('hr_private.departments') is not null as department_schema,
   to_regclass('hr_private.employees') is not null as employee_schema,
   to_regclass('hr_private.audit_events') is not null as audit_schema,
   to_regclass('hr_private.onboarding_cases') is not null as onboarding_schema,
   to_regclass('hr_private.onboarding_documents') is not null as documents_schema,
   to_regclass('hr_private.onboarding_equipment') is not null as equipment_schema,
   to_regclass('hr_private.employee_exit_cases') is not null as exit_schema,
   to_regclass('hr_private.domain_records') is not null as domain_records_schema,\n   to_regclass('hr_private.team_work_update_operations') is not null as team_work_idempotency_schema,
   pg_has_role(current_user,'barkalmo_hr_app','member') as hr_role_membership,
   has_schema_privilege(current_user,'hr_private','USAGE') as schema_usage,
   has_table_privilege(current_user,'hr_private.employees','SELECT,INSERT,UPDATE,DELETE') as employee_access,
   has_table_privilege(current_user,'hr_private.onboarding_cases','SELECT,INSERT,UPDATE,DELETE') as onboarding_access,
   has_table_privilege(current_user,'hr_private.employee_exit_cases','SELECT,INSERT,UPDATE,DELETE') as exit_access,
   has_table_privilege(current_user,'hr_private.domain_records','SELECT,INSERT,UPDATE,DELETE') as domain_records_access,\n   has_table_privilege(current_user,'hr_private.team_work_update_operations','SELECT,INSERT') as team_work_idempotency_access,\n   has_table_privilege(current_user,'hr_private.audit_events','INSERT') as audit_append_access,
   (select bool_and(relrowsecurity) from pg_class where oid in (
    'hr_private.departments'::regclass,'hr_private.employees'::regclass,
    'hr_private.audit_events'::regclass,'hr_private.onboarding_cases'::regclass,
    'hr_private.onboarding_documents'::regclass,'hr_private.onboarding_equipment'::regclass,
    'hr_private.employee_exit_cases'::regclass,'hr_private.domain_records'::regclass,\n    'hr_private.team_work_update_operations'::regclass
   )) as rls_enabled`);
  const health=probe.rows?.[0];
  if(!health||Object.values(health).some(value=>value!==true))throw Object.assign(new Error("Shared HR schema, RLS or least-privilege grants are incomplete."),{code:"HR_SCHEMA_NOT_READY"});
  console.info("HR product schema readiness verified",{schema:"hr_private",database:"dedicated-hr"});
 }catch(error){
  console.warn("HR product schema is unavailable or not ready; HR dispatchers disabled",{code:typeof error?.code==="string"?error.code:"HR_SCHEMA_UNAVAILABLE"});
  await pool.end();
  return Object.freeze({dispatchers:Object.freeze({})});
 }
 const repositories=createPostgresHrRepositories({pool});
 const domainRepositories=createPostgresHrDomainRepositories({pool});
 const authorization=async({actor,permission})=>{
  const access=await platform.access.resolveAccess({accountId:actor.accountId});
  return Array.isArray(access?.capabilities)&&access.capabilities.includes(permission);
 };
 const audit=event=>repositories.auditRepository.append(event);
 let destinationTokenSealer=null;
 if(env.BARKALMO_HR_BENEFICIARY_TOKEN_KEY){try{destinationTokenSealer=createPaymentDestinationTokenSealer({key:env.BARKALMO_HR_BENEFICIARY_TOKEN_KEY});}catch(error){console.warn("HR beneficiary token encryption is unavailable; destination verification and payroll payouts remain disabled.",{code:"BENEFICIARY_TOKEN_KEY_INVALID"});}}
 let beneficiaryVaultAdapter=null;
 if(env.BARKALMO_HR_BENEFICIARY_VAULT_MODULE){try{const {isAbsolute}=await import("node:path");const {pathToFileURL}=await import("node:url");const modulePath=env.BARKALMO_HR_BENEFICIARY_VAULT_MODULE;if(!isAbsolute(modulePath))throw new Error("Vault adapter module path must be absolute.");const mod=await import(pathToFileURL(modulePath).href);if(typeof mod.createEmployeeBeneficiaryVaultAdapter!=="function")throw new Error("Vault module must export createEmployeeBeneficiaryVaultAdapter({env,platform,pool}).");beneficiaryVaultAdapter=await mod.createEmployeeBeneficiaryVaultAdapter({env,platform,pool});if(typeof beneficiaryVaultAdapter?.verifyCallback!=="function"||typeof beneficiaryVaultAdapter?.verifyAssertion!=="function")throw new Error("Vault adapter must implement verifyCallback() and verifyAssertion().");console.info("HR beneficiary vault adapter loaded.");}catch(error){beneficiaryVaultAdapter=null;console.warn("HR beneficiary vault adapter disabled; payout destination verification remains fail-closed.",{code:"BENEFICIARY_VAULT_ADAPTER_UNAVAILABLE"});}}
 const payoutBeneficiaryResolver=typeof beneficiaryVaultAdapter?.resolveBeneficiary==="function"?{resolve:({token})=>beneficiaryVaultAdapter.resolveBeneficiary({token})}:null;
 const payoutProviders=await createCompanyPayoutProviderRegistry({env,beneficiaryResolver:payoutBeneficiaryResolver});

 const paymentDestinations=createEmployeePaymentDestinations({repository:{...domainRepositories.paymentDestinationRepository,resolveEmployee:({accountId})=>repositories.employeeRepository.getByAccountId({accountId})},authorization,tokenSealer:destinationTokenSealer,vaultAssertionVerifier:beneficiaryVaultAdapter?.verifyAssertion?.bind(beneficiaryVaultAdapter),audit:event=>repositories.auditRepository.append({actorId:event.actorId,action:event.action,targetId:event.targetId,reason:"Employee payment destination workflow",occurredAt:event.occurredAt})});
 const paymentDestinationDispatch=createEmployeePaymentDestinationDispatch({service:paymentDestinations});
 const paymentDestinationVerificationDispatch=createPaymentDestinationVerificationDispatch({service:paymentDestinations});
 const paymentDestinationVaultCallbackDispatch=beneficiaryVaultAdapter?createPaymentDestinationVaultCallbackDispatch({service:paymentDestinations,vaultAdapter:beneficiaryVaultAdapter}):async()=>new Response(JSON.stringify({error:{code:"VAULT_ADAPTER_UNAVAILABLE"}}),{status:503,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});

  const unavailable=async()=>{throw Object.assign(new Error("Payroll persistence is not configured."),{code:"PAYROLL_UNAVAILABLE"});};
 const payrollRepository={createDraft:unavailable,get:unavailable,submitForApproval:unavailable,recordApprovedPayment:unavailable};
 const employeeOperations=createEmployeeOperations({
  employeeRepository:repositories.employeeRepository,payrollRepository,
  departmentRepository:repositories.departmentRepository,positionRepository:domainRepositories.workforceRepository,authorization,audit,
  directoryScopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId}),
  departmentAccessRevocationAdapter:{revokeForTransfer:({accountId,fromDepartmentId,actorId,reason})=>platform.access.revokeDepartmentAssignments({accountId,departmentId:fromDepartmentId,revokedBy:actorId,reason})},
  accountVerifier:async({actor,accountId})=>{if(!await platform.access.verifyTargetAccount(accountId)||!await platform.access.isIdentityActive({accountId}))return false;const access=await platform.access.resolveAccess({accountId});return (access.roles||[]).some(role=>(typeof role==="string"?role:role.key)==="employee");}
 });
 const scopeResolver=({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId});
 const accessResolver=({actor})=>platform.access.resolveAccess({accountId:actor.accountId});
 const payrollRules=createCompanyPayrollRulesService({repository:domainRepositories,authorization,audit});
 const privateDocumentAdapter=createPrivateHrDocumentAdapter({env});
 console.info("HR private employee document readiness",{configured:privateDocumentAdapter.configured,storageCredentialConfigured:Boolean(env.BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY),scannerConfigured:Boolean((env.BARKALMO_HR_MALWARE_SCAN_URL||env.BARKALMO_WEBSITE_ASSET_SCANNER_URL)&&(env.BARKALMO_HR_MALWARE_SCAN_KEY||env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN))});
 const privateDocuments=createEmployeePrivateDocuments({employeeRepository:repositories.employeeRepository,repository:domainRepositories,documentAdapter:privateDocumentAdapter,authorization,scopeResolver,audit});
 const payrollPreparation=createPayrollPreparation({employeeRepository:repositories.employeeRepository,compensationRepository:domainRepositories.compensationRepository,attendanceApprovalRepository:domainRepositories.attendanceApprovalRepository,leaveRepository:domainRepositories.leaveRepository,payrollRepository:domainRepositories.payrollRepository,payslipRepository:domainRepositories.payslipRepository,companyPayrollCalculator:payrollRules,authorization,scopeResolver,audit});
 let payrollDisbursementDispatch=null;
 if(ecosystemPool){
  try{
   const centralSchema=await ecosystemPool.query("select to_regclass('finance.company_disbursements') as disbursements,to_regclass('finance.company_disbursement_events') as events");
   if(centralSchema.rows?.[0]?.disbursements&&centralSchema.rows?.[0]?.events){
    const destinationRepository={...domainRepositories.paymentDestinationRepository,getVerifiedToken:({employeeId})=>paymentDestinations.getVerifiedToken({employeeId})};
    const disbursementRepository=createPostgresCompanyDisbursementRepository({pool:ecosystemPool});
    const payrollDisbursementService=createCompanyDisbursementService({
     repository:disbursementRepository,
     sourceResolver:{async resolve({actor,sourceType,sourceId}){
      if(sourceType!=="payroll")return null;
      const split=String(sourceId).split(":");if(split.length!==2)return null;
      const [payrollId,employeeId]=split,draft=await domainRepositories.payrollRepository.get({payrollId});
      if(!draft||draft.status!=="pending_approval")return null;
      const entry=draft.entries?.find(x=>x.employeeId===employeeId);
      const trustedScope=await platform.access.resolveDepartmentScope({accountId:actor.accountId});
      if(!entry||!trustedScope||(!trustedScope.allDepartments&&!trustedScope.departmentIds?.includes(entry.departmentId)))return null;
      if(!entry||!Number.isSafeInteger(entry.netMinor)||entry.netMinor<=0)return null;
      const beneficiaryToken=await destinationRepository.getVerifiedToken({employeeId});
      const destination=await destinationRepository.getForEmployee({employeeId});
      if(!beneficiaryToken||destination?.status!=="verified"||!["mpesa","bank"].includes(destination.provider))return null;
      return {status:"approved",amountMinor:entry.netMinor,currency:entry.currency,departmentId:entry.departmentId,employeeId,beneficiaryToken,payoutRail:destination.provider};
     }},
     authorization:async({actor,permission})=>{
      const a=await platform.access.resolveAccess({accountId:actor.accountId});
      return Array.isArray(a?.capabilities)&&(a.capabilities.includes(permission)||(permission==="finance:disbursements:request"&&a.capabilities.includes("hr:payroll:submit-for-approval")));
     },
     scopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId}),
     beneficiaryTokenSealer:destinationTokenSealer,
     providerResolver:async({payoutRail})=>payoutProviders.get(payoutRail)
    });
    const bridge=createPayrollDisbursementBridge({payrollRepository:domainRepositories.payrollRepository,destinationRepository,disbursementService:payrollDisbursementService,scopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId})});
    payrollDisbursementDispatch=createPayrollDisbursementDispatch({bridge});
   }
  }catch(error){console.warn("HR payroll-to-disbursement bridge disabled until central payout schema and HR destination records are ready.",{code:error?.code||"PAYROLL_DISBURSEMENT_UNAVAILABLE"});}
 }
 const employeeDispatch=createEmployeeOperationsDispatch({employeeOperations,payrollPreparation});
 const teamWorkOperations=createTeamWorkOperations({repository:domainRepositories.teamWorkRepository,employeeRepository:repositories.employeeRepository,authorization,scopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId}),audit});
 const teamWorkDispatch=createTeamWorkDispatch({operations:teamWorkOperations});
 const departmentOperations=createDepartmentOperations({departmentRepository:repositories.departmentRepository,authorization,audit});
 const departmentDispatch=createDepartmentDispatch({departmentOperations});
 const dispatch=async(route,request)=>{
  if(route.id==="hr-payment-destination-self")return paymentDestinationDispatch(route,request);
  if(route.id==="hr-payment-destination-verification")return paymentDestinationVerificationDispatch(route,request);
  if(route.id==="hr-payment-destination-vault-callback")return paymentDestinationVaultCallbackDispatch(route,request);
  if(route.id==="hr-payroll-disbursement-request"&&payrollDisbursementDispatch)return payrollDisbursementDispatch(route,request);
  if(route.id.startsWith("hr-departments-"))return departmentDispatch(route,request);
  if(route.id==="hr-team-work-item"||route.id==="hr-team-my-work-items")return teamWorkDispatch(route,request);
  return employeeDispatch(route,request);
 };
 const dispatchers={hrEmployeeOperations:dispatch};
 const attendance=createAttendanceOperations({employeeRepository:repositories.employeeRepository,attendanceRepository:domainRepositories.attendanceRepository,shiftRepository:domainRepositories.shiftRepository,leaveRepository:domainRepositories.leaveRepository,leaveBalanceRepository:domainRepositories.leaveBalanceRepository,scopeResolver,authorization,audit});
 const assets=createAssetManagementService({assetRepository:domainRepositories.assetRepository,assignmentRepository:domainRepositories.assignmentRepository,employeeRepository:repositories.employeeRepository,exitRepository:createPostgresEmployeeExitRepository({pool}),departmentScopeResolver:scopeResolver,authorization,audit});
 const performance=createPerformanceDevelopment({repository:domainRepositories.performanceRepository,employeeRepository:repositories.employeeRepository,authorization,scopeResolver,audit});
 const selfService=createEmployeeSelfService({employeeRepository:repositories.employeeRepository,leaveRepository:domainRepositories.leaveRepository,attendanceRepository:domainRepositories.attendanceRepository,payslipRepository:domainRepositories.payslipRepository,onboardingRepository:domainRepositories.onboardingChecklistRepository,workplaceRequestRepository:domainRepositories.workplaceRequestRepository,authorization,audit});
 const records=createEmployeeRecordsWorkspace({employeeRepository:repositories.employeeRepository,lifecycleHistoryRepository:domainRepositories.lifecycleHistoryRepository,assetAssignmentRepository:domainRepositories.assignmentRepository,paymentStatusRepository:domainRepositories.paymentStatusRepository,departmentScopeResolver:scopeResolver,accessResolver,authorization,audit});
 const payrollInputs=createPayrollInputAdministration({employeeRepository:repositories.employeeRepository,compensationRepository:domainRepositories.compensationRepository,attendanceApprovalRepository:domainRepositories.attendanceApprovalRepository,attendanceRepository:domainRepositories.attendanceRepository,leaveRepository:domainRepositories.leaveRepository,paymentStatusRepository:domainRepositories.paymentStatusRepository,authorization,scopeResolver,audit});
 const auditRead=async({actor,limit=100})=>{if(!Number.isSafeInteger(limit)||limit<1||limit>500)throw Object.assign(new Error("Limit must be 1..500."),{code:"INVALID_LIMIT"});if(!await authorization({actor,permission:"hr:audit:read"}))throw Object.assign(new Error("Permission denied."),{code:"FORBIDDEN"});return repositories.auditRepository.list({limit});};
 dispatchers.hrDomainOperations=createHrDomainDispatch({attendance,assets,performance,selfService,records,auditRead,payrollInputs,payrollRules,privateDocuments,payrollPreparation});
 const departmentPaymentsRepository=createPostgresDepartmentServicePaymentsRepository({pool});
 const departmentPayments=createDepartmentServicePayments({
  repository:departmentPaymentsRepository,
  employeeResolver:({accountId})=>repositories.employeeRepository.getByAccountId({accountId}),
  departmentScopeResolver:scopeResolver,
  authorization,
  audit
 });
 dispatchers.hrDomainOperations=createHrDomainDispatch({attendance,assets,performance,selfService,records,auditRead,payrollInputs,payrollRules,privateDocuments,departmentPayments,payrollPreparation});
 const departmentManagerOperations=createDepartmentManagerOperations({
  employeeRepository:repositories.employeeRepository,
  leaveRepository:domainRepositories.leaveRepository,
  attendanceRepository:domainRepositories.attendanceRepository,
  workplaceRequestRepository:domainRepositories.workplaceRequestRepository,
  scopeResolver,authorization,audit
 });
 dispatchers.hrDepartmentManager=createDepartmentManagerDispatch({operations:departmentManagerOperations,departmentPayments});
 const payrollVisibilityService=createPayrollVisibilityService({
  employeeRepository:repositories.employeeRepository,
  paymentStatusRepository:domainRepositories.paymentStatusRepository,
  payrollAmountRepository:domainRepositories.payrollAmountRepository,
  accessResolver:async({actor})=>{const [a,s]=await Promise.all([platform.access.resolveAccess({accountId:actor.accountId}),platform.access.resolveDepartmentScope({accountId:actor.accountId})]);const roles=(a.roles||[]).map(r=>typeof r==="string"?r:r.key).filter(Boolean);return {...a,roles,primaryRole:roles[0]||null,permissions:a.capabilities||[],departmentIds:s.departmentIds||[],allDepartments:s.allDepartments===true};},
  auditRepository:{append:event=>repositories.auditRepository.append({actorId:event.actorAccountId,action:event.eventType,targetId:event.payPeriod,reason:"Payroll compensation access",occurredAt:event.occurredAt})}
 });
 dispatchers.hrPayrollVisibility=createPayrollVisibilityDispatch({payrollVisibilityService});
 const integrationPath=env.BARKALMO_HR_ONBOARDING_INTEGRATIONS_MODULE;
 if(integrationPath||ecosystemPool){
  let integrationModule;
  if(integrationPath){
   const {isAbsolute}=await import("node:path");
   const {pathToFileURL}=await import("node:url");
   if(typeof integrationPath!=="string"||!isAbsolute(integrationPath))throw new Error("BARKALMO_HR_ONBOARDING_INTEGRATIONS_MODULE must be an absolute module path.");
   integrationModule=await import(pathToFileURL(integrationPath).href);
  }else integrationModule=await import("./default-onboarding-integrations.js");
  if(typeof integrationModule.createHrOnboardingIntegrations!=="function")throw new Error("HR onboarding integration module must export createHrOnboardingIntegrations({env,platform,pool,centralPool}).");
  const integrations=validateHrOnboardingIntegrations(await integrationModule.createHrOnboardingIntegrations({env,platform,pool,centralPool:ecosystemPool}));
  console.info("HR private document readiness",{configured:integrations.documentAdapter?.configured===true,storageCredentialConfigured:Boolean(env.BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY),scannerConfigured:Boolean((env.BARKALMO_HR_MALWARE_SCAN_URL||env.BARKALMO_WEBSITE_ASSET_SCANNER_URL)&&(env.BARKALMO_HR_MALWARE_SCAN_KEY||env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN))});
  const onboardingRepository=createPostgresEmployeeOnboardingRepository({pool});
  const onboardingService=createEmployeeOnboardingService({
   repository:onboardingRepository,employeeRepository:repositories.employeeRepository,
   departmentRepository:repositories.departmentRepository,authorization,audit,
   departmentScopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId}),
   ...integrations
  });
  dispatchers.hrEmployeeOnboarding=createEmployeeOnboardingDispatch({onboardingService});
  const workforcePlanning=createWorkforcePlanning({
   repository:domainRepositories.workforceRepository,departmentRepository:repositories.departmentRepository,
   employeeRepository:repositories.employeeRepository,authorization,
   scopeResolver:({actor})=>platform.access.resolveDepartmentScope({accountId:actor.accountId}),
   audit,careersAdapter:integrations.careersAdapter
  });
  dispatchers.hrWorkforcePlanning=createWorkforcePlanningDispatch({workforcePlanning});
  if(typeof integrations.identityAdapter.revokeAllSessions==="function"&&typeof integrations.productAccessAdapter?.revokeEmployeeMemberships==="function"){
   const exitRepository=createPostgresEmployeeExitRepository({pool});
   const exitService=createEmployeeExitService({
    exitRepository,employeeRepository:repositories.employeeRepository,authorization,audit,
    identityRevocationAdapter:integrations.identityAdapter,
    productAccessAdapter:integrations.productAccessAdapter,
    careersAdapter:integrations.careersAdapter,
    lifecycleEventPublisher:integrations.lifecycleEventPublisher,
    lifecycleEventActor:integrations.lifecycleEventActor
   });
   dispatchers.hrEmployeeExit=createEmployeeExitDispatch({exitService});
  }
 }
 const recordDepartmentServicePayment=async({employeeAccountId,providerReference,serviceKey,serviceName,sourceReference,amountMinor,currency,paidAt,customerAccountId=null,metadata={}}={})=>{
  if(typeof employeeAccountId!=="string"||!employeeAccountId.trim())return Object.freeze({recorded:false,reason:"SERVICE_NOT_ASSIGNED_TO_EMPLOYEE"});
  const payment=await departmentPayments.recordConfirmed({verifiedPayment:{verified:true,provider:"paystack",providerReference,serviceKey,serviceName,employeeAccountId,sourceReference,amountMinor,currency,paidAt,customerAccountId,metadata}});
  return Object.freeze({recorded:true,payment});
 };
 return Object.freeze({dispatchers:Object.freeze(dispatchers),services:Object.freeze({recordDepartmentServicePayment})});
}
