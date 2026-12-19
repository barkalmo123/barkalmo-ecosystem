const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
export function createOfflineCompanyLeasePolicyService({repository,authorize,clock=()=>new Date()}={}){
 if(!repository||typeof repository.getCurrent!=="function"||typeof repository.update!=="function"||typeof authorize!=="function")throw new TypeError("A persistent lease policy repository and authorization function are required.");
 async function requireManager(actor){
  if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTHENTICATION_REQUIRED","A verified Barkalmo account is required.",401);
  if(await authorize({actor,permission:"offline-company:lease-policy:manage"})!==true)fail("FORBIDDEN","Only an authorized Superadmin can manage offline lease policy.",403);
 }
 return Object.freeze({
  async get({actor}={}){await requireManager(actor);return repository.getCurrent();},
  async update({actor,maxLifetimeSeconds,expectedVersion}={}){
   await requireManager(actor);
   if(!Number.isSafeInteger(maxLifetimeSeconds)||maxLifetimeSeconds<300||maxLifetimeSeconds>30*24*3600)fail("INVALID_LEASE_POLICY","Maximum offline lease lifetime must be between 5 minutes and 30 days.");
   if(!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_POLICY_VERSION","A current policy version is required.");
   return repository.update({maxLifetimeSeconds,expectedVersion,actorAccountId:actor.accountId,updatedAt:clock().toISOString()});
  }
 });
}
