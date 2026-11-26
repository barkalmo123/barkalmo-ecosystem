# Hybrid Cyber — service intake foundation

This milestone adds the first live workflow for Hybrid Cyber inside the Ecosystem gateway.

## Customer functions
- Read the active service catalogue without exposing private customer data.
- Submit a request from a verified Ecosystem account.
- Choose remote or onsite delivery where supported.
- Supply a concise brief, optional details, preferred contact channel and callback number.
- View only requests belonging to the authenticated account.

## Operations functions
- View the service queue through the cyber-operations capability.
- Move a request through an explicit status state machine.
- Assign an operator and issue a quote.
- Use optimistic version checks to prevent stale updates.
- Keep a durable request event timeline.

## Initial service catalogue
Document/CV support, online applications and e-government guidance, computer/software support, data-entry and spreadsheet support, small-business digital support, and cybersecurity awareness. No printing service is included. Customers must not share passwords or one-time codes in request descriptions.

Payments, inventory, staff shifts, receipts and reporting are later Hybrid Cyber milestones; this API does not claim those functions are live yet.

## Security and persistence
All service records live in the cyber_private schema. RLS is enabled and forced; browser roles have no direct table grants. The trusted Ecosystem backend is the only data path. Customer list queries are account-scoped. Customer creation requires a verified Ecosystem account. Operations routes perform a second trusted permission check and accept either cyber:operations:use or admin:cyber:manage; no browser-supplied role or capability is trusted.

## API
- GET /api/public/hybrid-cyber/services
- POST /api/hybrid-cyber/requests
- GET /api/hybrid-cyber/requests
- GET /api/admin/hybrid-cyber/requests
- PATCH /api/admin/hybrid-cyber/requests/:id

Status transitions are constrained and updates require expectedVersion.
