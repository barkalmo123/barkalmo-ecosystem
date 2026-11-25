/**
 * Finance persistence adapter conformance contract.
 * Shape checks do not prove SQL isolation, transaction atomicity or authorization.
 */
const METHODS=Object.freeze({
 chartAccountRepository:["create","get","list","updateStatus"],
 journalRepository:["createDraft","get","list","addLine","postWithinTransaction","reverseWithinTransaction","getReversalForOriginal"],
 companyEntryRepository:["append","get","list"],
 budgetRepository:["create","get","list","update"],
 supplierRepository:["create","get","list","updateVerification"],
 approvalRepository:["create","get","list","decide"],
 settlementEvidenceRepository:["record","getUnmatched","list"],
 bankStatementRepository:["createImport","addLines","getUnmatched","getImport"],
 reconciliationRepository:["matchAtomically","listExceptions"],
 auditRepository:["append","list"],
 outboxRepository:["createIfAbsent","leaseDue","markDelivered","markFailed","getByIdempotencyKey"]
});
function validate(name,adapter,required){
 if(!adapter||typeof adapter!=="object"||Array.isArray(adapter))throw new TypeError(name+" must be an adapter object.");
 const missing=required.filter(method=>typeof adapter[method]!=="function");
 if(missing.length)throw new TypeError(name+" is missing: "+missing.join(", ")+".");
}
export function assertFinanceRepositoryBundle(bundle){
 if(!bundle||typeof bundle!=="object"||Array.isArray(bundle))throw new TypeError("Finance repository bundle is required.");
 validate("transactionRunner",bundle.transactionRunner,["withTransaction"]);
 for(const [name,methods] of Object.entries(METHODS))validate(name,bundle[name],methods);
 return true;
}
export function createFinanceRepositoryBundle(bundle){
 assertFinanceRepositoryBundle(bundle);
 return Object.freeze(Object.fromEntries(Object.entries(bundle).map(([key,value])=>[key,value])));
}
/**
 * Production adapter guarantees:
 * - withTransaction pins one connection for every repository in the callback.
 * - posting locks a draft journal and writes posted state, audit and outbox atomically.
 * - deferred DB constraint trigger is final journal balance authority at commit.
 * - idempotency is unique per legal entity; reversal_of has a unique partial index.
 * - posted journals/lines are immutable; corrections create one reversing journal.
 * - budgets and approvals use UPDATE ... WHERE id=? AND version=? and increment version.
 * - approval decision rejects requester=self and applies department scope in SQL.
 * - reconciliation atomically claims both unmatched rows; unique constraints prevent double match.
 * - statement import digest and external line references are unique; raw files stay in private object storage.
 * - audit/outbox inserts share business transaction; audit is append-only.
 * - list queries apply legal-entity and trusted department scope before pagination.
 * - supplier registration/tax/contact references are encrypted by application/KMS layer.
 * - integer minor units are used everywhere; currencies are never netted together.
 * - merchant balances, payouts and customer funds are not company ledger rows.
 * - salary amounts stay in separately permissioned payroll repository.
 * - no adapter initiates bank transfers, payroll payments or merchant payouts.
 */
export const FINANCE_REPOSITORY_METHODS=METHODS;
