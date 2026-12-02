/** Contract for optional trusted external integrations used by HR onboarding. */
export function validateHrOnboardingIntegrations(value){
 if(!value||typeof value!=="object"||Array.isArray(value))throw new TypeError("HR onboarding integrations must be an object.");
 if(typeof value.careersAdapter?.getVerifiedAcceptedHireHandoff!=="function")throw new TypeError("Careers accepted-hire verification adapter is required.");
 if(!value.careersServiceActor||typeof value.careersServiceActor.accountId!=="string"||!value.careersServiceActor.accountId.trim())throw new TypeError("A trusted Careers service actor is required.");
 if(typeof value.identityAdapter?.isVerifiedCandidate!=="function"||typeof value.identityAdapter?.createActivationInvitation!=="function"||typeof value.identityAdapter?.revokeAllSessions!=="function")throw new TypeError("Identity verification, activation-invitation and session-revocation adapters are required.");
 if(typeof value.productAccessAdapter?.revokeEmployeeMemberships!=="function")throw new TypeError("Product membership revocation adapter is required.");
 if(typeof value.documentAdapter?.getPrivateFile!=="function")throw new TypeError("Private document verification adapter is required.");
 if(value.lifecycleEventPublisher!==undefined&&typeof value.lifecycleEventPublisher?.publish!=="function")throw new TypeError("Lifecycle event publisher must expose publish().");
 if(value.lifecycleEventActor!==undefined&&(!value.lifecycleEventActor||typeof value.lifecycleEventActor.accountId!=="string"||!value.lifecycleEventActor.accountId.trim()))throw new TypeError("Lifecycle event actor must contain a trusted accountId.");
 return Object.freeze({
  careersAdapter:value.careersAdapter,careersServiceActor:value.careersServiceActor,
  identityAdapter:value.identityAdapter,productAccessAdapter:value.productAccessAdapter,documentAdapter:value.documentAdapter,
  ...(value.lifecycleEventPublisher?{lifecycleEventPublisher:value.lifecycleEventPublisher}:{}),
  ...(value.lifecycleEventActor?{lifecycleEventActor:value.lifecycleEventActor}:{})
 });
}
