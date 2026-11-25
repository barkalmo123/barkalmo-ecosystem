/**
 * Read-only customer billing portal and permission-checked billing operations.
 * Revenue queries are explicitly scoped to Barkalmo subscription billing.
 */
const fail = (code,message) => { throw Object.assign(new Error(message),{code}); };
const nonEmpty = value => typeof value==="string" && value.trim().length>0;
const safeLimit = value => Number.isSafeInteger(value)&&value>=1&&value<=100;

export function createBillingPortalService({repository,authorize,clock=()=>new Date()}={}) {
  if(!repository) throw new TypeError("A billing repository is required.");
  const required=["getCustomerBilling","listCustomerInvoices","getSubscriptionMetrics","listSubscriptions","listReconciliationCases"];
  for(const method of required) if(typeof repository[method]!=="function") throw new TypeError("repository."+method+" is required.");
  if(typeof authorize!=="function") throw new TypeError("A trusted authorization adapter is required.");

  async function requirePermission(identity,permission) {
    if(!identity || !nonEmpty(identity.accountId)) fail("AUTHENTICATION_REQUIRED","A verified account identity is required.");
    let allowed=false;
    try { allowed=await authorize({identity,permission}); } catch { allowed=false; }
    if(allowed!==true) fail("FORBIDDEN","The required billing permission is missing.");
  }
  return Object.freeze({
    async customerOverview({identity}) {
      if(!identity || !nonEmpty(identity.accountId)) fail("AUTHENTICATION_REQUIRED","A verified account identity is required.");
      const [billing,invoices]=await Promise.all([
        repository.getCustomerBilling({accountId:identity.accountId}),
        repository.listCustomerInvoices({accountId:identity.accountId,limit:20,scope:"barkalmo_subscription"})
      ]);
      return Object.freeze({billing:billing??null,invoices:Object.freeze(invoices??[])});
    },
    async adminOverview({identity}) {
      await requirePermission(identity,"admin:billing:manage");
      const metrics=await repository.getSubscriptionMetrics({scope:"barkalmo_subscription"});
      if(!metrics || metrics.scope!=="barkalmo_subscription") fail("INVALID_BILLING_SCOPE","Subscription revenue scope is required.");
      return Object.freeze({generatedAt:clock().toISOString(),scope:metrics.scope,metrics});
    },
    async adminSubscriptions({identity,status=null,limit=50}) {
      await requirePermission(identity,"admin:billing:manage");
      if(status!==null && !["pending","active","past_due","grace","suspended","cancelled","expired"].includes(status)) fail("INVALID_FILTER","Unsupported subscription status.");
      if(!safeLimit(limit)) fail("INVALID_LIMIT","Limit must be between 1 and 100.");
      const items=await repository.listSubscriptions({status,limit,scope:"barkalmo_subscription"});
      return Object.freeze({items:Object.freeze(items??[]),scope:"barkalmo_subscription"});
    },
    async reconciliationQueue({identity,limit=50}) {
      await requirePermission(identity,"admin:billing:manage");
      if(!safeLimit(limit)) fail("INVALID_LIMIT","Limit must be between 1 and 100.");
      const items=await repository.listReconciliationCases({limit,scope:"barkalmo_subscription"});
      return Object.freeze({items:Object.freeze(items??[]),scope:"barkalmo_subscription"});
    }
  });
}
