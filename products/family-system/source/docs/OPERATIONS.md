# Operations and production-readiness checklist

## v1.8 database setup
The application uses Node.js 20+ and PostgreSQL. Run `npm install`, configure `DATABASE_URL` and `JWT_SECRET`, then run `npm run db:init`. Initialization installs `database/schema.sql` and applies the ordered SQL files under `database/migrations/`. Back up the database before applying migrations to an existing family dataset.


## First superadmin account (one time)
There are no default administrator credentials. Do not commit a password or place one in the repository.

1. Deploy the current code and confirm `/api/health` reports the database connected. The Render start command runs `npm run db:init` before starting the web server, applying the ordered migrations.
2. In the Render Dashboard, open the BFHMS web service and add these temporary environment variables. Use your own details:
   - `BOOTSTRAP_ADMIN_EMAIL` — the administrator email you control.
   - `BOOTSTRAP_ADMIN_PASSWORD` — a unique password of at least 14 characters.
   - `BOOTSTRAP_ADMIN_FIRST_NAME` — your first name.
   - `BOOTSTRAP_ADMIN_LAST_NAME` — your last name.
   - `BOOTSTRAP_ADMIN_DOB` — date in `YYYY-MM-DD` format.
3. Open the service Shell and run `npm run admin:bootstrap` once. It creates one active family-member record and a `system_admin` user account, hashes the password with bcrypt, and writes an audit event. The script refuses to run if a system administrator already exists.
4. Remove all five `BOOTSTRAP_ADMIN_*` variables from the Render service environment immediately after the command succeeds, then redeploy/restart the service.
5. Open the deployed BFHMS website, scroll to **Administrator access**, and sign in with the email and password you supplied. There is no preset username or password. The account role is `system_admin`. The admin login uses the private email stored on the administrator's member record; it does not mark that address as verified for member OTP or payment receipts. You can change the password after login in the control centre. If you lose access, run `npm run admin:reset-password` from the Render service Shell with the existing administrator email and a new 14+ character password, then remove the temporary environment variables.
6. Keep the password in a password manager. Do not share the account. Create separate named accounts and assign only the roles each officer needs.

If the Render service does not provide Shell access, run the same command from a trusted computer with the production `DATABASE_URL` and the five temporary variables set in that secure terminal; do not paste secrets into GitHub, chat, screenshots or source files. Restrict network access to the database while doing this, then rotate any temporary database credentials used.

The one-time bootstrap is intentionally disabled once a `system_admin` exists. A second run will fail safely. The admin login uses email plus password and issues an eight-hour session token. Existing member OTP login remains a separate flow; live OTP delivery is not yet configured by this repository.

## Administrator control centre
The initial admin screen currently provides overview counts, member activation, role changes for existing accounts, announcement publishing and recent audit activity. Activating a member record does not create a login account or verify a phone/email. Account provisioning and verified contact onboarding must be completed through a controlled process before a member can use OTP login. The superadmin cannot remove or deactivate its own account from the role editor.

## Required before family launch
- [ ] Approve the family constitution and define appointment, election, quorum, conflict-of-interest and appeal procedures.
- [ ] Verify each member and lineage relationship; do not publish unverified genealogy.
- [ ] Replace console-only development OTP with a production SMS/email provider and verify delivery, expiry and rate limiting.
- [ ] Provision initial administrator accounts through a controlled, audited process.
- [ ] Configure Paystack test keys, webhook signing secret, callback URL and KES currency. Enable Mobile Money/M-PESA in the Paystack Dashboard.
- [ ] Configure private object storage and malware scanning before enabling media uploads.
- [ ] Configure PostgreSQL automated backups and encrypted off-site backups; test restoration.
- [ ] Review public profile/photo consent, child safeguarding and retention policies.
- [ ] Complete department-specific CRUD and workflow screens, integrity assessment APIs, admin provisioning and authorization review.
- [ ] Run dependency audit, security review and penetration testing.


System administrators manage accounts and configuration but are not automatically authorized to read finance, welfare or disciplinary case records. Those departmental APIs require the corresponding department role. Unpublished leadership records also require authentication; only consent-approved public leadership is exposed publicly.

## Paystack payments — sole online gateway
Store the Paystack secret key and webhook signing secret only in Render environment variables. Configure the HTTPS webhook endpoint `/api/payments/paystack/webhook` in the Paystack Dashboard. The backend provides `POST /api/payments/paystack/initialize` with `paymentMethod: "mpesa_stk"` for M-PESA STK Push through Paystack's Charge API, or `paymentMethod: "checkout"` for Paystack-hosted card checkout. The member-facing contribution screen uses these routes. Supply the member's verified email and, for M-PESA, a Kenyan phone number. Paystack's M-PESA flow may return `pay_offline` and display text; show that instruction and wait for the signed `charge.success` webhook. `GET /api/payments/paystack/verify/:reference` is the authenticated verification endpoint, and `GET /api/payments/history` returns the signed-in member's payment history. The return page is `/payment-return.html`.

Test M-PESA, card checkout, webhook signature verification, amount/currency matching, duplicate notifications, failure handling and receipt generation in test mode before enabling live keys. Never expose the Paystack secret key in browser code. Do not use direct Safaricom Daraja credentials in this application.

## OTP and session notes
The included `OTP_PROVIDER=console` is a development-only mode: it prints codes in the server log and does not deliver SMS or email. OTPs are held in process memory, so a restart clears pending codes. Configure a real provider and a durable rate-limited OTP/session strategy before production. The browser portal keeps the short-lived JWT in session storage; review the threat model and consider secure, HttpOnly cookie sessions before broad production use.

## Governance and confidentiality
A succession entry should identify the previous officeholder, authority-transfer person, date, successor (if known), reason and resolution reference. Do not label an officeholder “impeached” without a completed constitutional process and final resolution. Keep evidence, welfare and disciplinary records restricted. The v1.8 migration adds data structures for nominations, integrity assessments, recommendations and governance decisions; complete their API/workflow and role-specific review before using them for appointments.

## Archive process
At year-end, freeze eligible records, generate a manifest, hash the export, store original attachments in immutable/versioned storage, record archive ID and test retrieval. Corrections should be appended as amendments linked to original records.
