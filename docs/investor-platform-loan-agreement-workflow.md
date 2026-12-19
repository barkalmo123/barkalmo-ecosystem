# Investor loan agreement workflow foundation

This phase introduces the agreement lifecycle as a separate legal-record stage after the investor accepts a formal loan offer.

## Lifecycle

1. A Super Admin creates a versioned agreement snapshot from one accepted offer version. Economic terms are copied from the accepted offer; edits require a replacement agreement version.
2. The investor receives the exact document hash and must review the agreement, type their legal name, explicitly consent, and acknowledge every required disclosure.
3. A separately authorized Super Admin countersigns. The offer creator cannot countersign their own agreement.
4. The agreement becomes executed only after both signatures are recorded. Expired agreements cannot be signed or countersigned.
5. Executed agreements remain legal records. They do not create a loan, authorize disbursement, debit savings, collect deposits, or initiate payment-provider calls.

## Integrity and audit requirements for API/database integration

- Persist the rendered agreement text, structured disclosure snapshot, accepted offer ID/version, and SHA-256 document hash.
- Never regenerate the text at signing time; verify the exact stored hash.
- Store investor and admin signature events append-only with actor, timestamp, consent, typed legal name, acknowledged disclosure IDs, and document hash.
- Enforce unique active agreement version per offer and prevent mutation/deletion of executed agreements and signature events.
- Use central Barkalmo identity. Investor can access only their own agreement; Super Admin routes require both the central product-management capability and the super-admin role.
- Require an independent Super Admin countersignature; the agreement creator cannot countersign.
- Notify investor on issue, signature receipt, countersignature, expiry, or voiding through the shared notification outbox.
- Keep agreement execution separate from loan creation and all money movement. A future loan-activation gate must independently recheck regulatory, policy, and operational authorization.

## Legal and product boundary

The generated agreement is a record of disclosed terms and consent, not a claim that a typed-name signature meets every electronic-transactions requirement in every jurisdiction. Before production use, have the final agreement wording, signature method, identity assurance, retention policy, dispute process, and applicable Kenya regulatory permissions reviewed by qualified counsel and the relevant compliance owner.
