# Barkalmo AI — Ecosystem Integration

## Integration status

Barkalmo AI is a connected ecosystem module. The assistant experience is served at `/ai-assistant/`; the AI Engine remains an independently deployed service. The ecosystem never stores provider API keys or directly connects product pages to AI providers.

## Request path

1. The user signs in through the shared Barkalmo account experience.
2. The browser obtains a short-lived access token from the existing authenticated session.
3. The browser submits a prompt to `POST /api/ai/chat` with explicit `consent: true`, `product: "barkalmo-ai"`, the message and a bounded recent history.
4. The ecosystem gateway authenticates the session, checks `ai:assistant:use`, validates consent and request size, and derives the account ID from the verified identity—not from browser-supplied identity.
5. The server-side shared AI client signs a short-lived account context and calls the independent engine's `POST /v1/chat` endpoint using app ID `ecosystem`.
6. Provider/model metadata and a safe response are returned to the browser. Provider credentials and upstream error bodies are never exposed.

## Environment configuration

Set these variables on the Ecosystem API service only:

- `BARKALMO_AI_ENGINE_URL`: HTTPS base URL of the independent Barkalmo AI Engine.
- `BARKALMO_AI_APP_ID`: must be `ecosystem`.
- `BARKALMO_AI_APP_KEY`: server-side application key issued by the AI Engine.
- `BARKALMO_AI_CONTEXT_SECRET`: server-side HMAC secret of at least 32 characters, shared with the engine's context verifier.

The API startup log reports only whether the connector is configured; it must never log key or secret values. Provider credentials stay in the independent AI Engine environment.

## Conversation storage

The authenticated conversation endpoints are:

- `GET /api/ai/conversations` — list the signed-in user's conversations.
- `POST /api/ai/conversations` — create a conversation.
- `GET /api/ai/conversations/:id` — read one owned conversation.
- `POST /api/ai/conversations/:id/messages` — append validated user/assistant messages.
- `DELETE /api/ai/conversations/:id` — delete an owned conversation.

The assistant page only saves history when the user explicitly opts in. The user-facing retention notice is 30 days. The browser must not send system-role messages or another user's account identifier.

## Administration

The restricted administrator console is `/admin-ai.html`. It uses:

- `GET /api/admin/ai/overview`
- `GET /api/admin/ai/settings`
- `PATCH /api/admin/ai/settings`

These routes require `admin:ai:manage`. Provider secrets and individual user prompts are not exposed by the console.

## Pricing and fail-closed behaviour

The chat dispatcher checks the configured service pricing key `ai.assistant-access`. An unset pricing record blocks requests. A paid pricing mode also blocks requests until an approved checkout/usage-billing flow exists; no charge is attempted by the assistant endpoint. Configure the service as free in the Ecosystem pricing administration if the assistant is intended to be free to use at this stage.

## Security boundaries

- The AI Engine remains independent; this integration does not merge its database into the Ecosystem database.
- HR, payroll, identity, merchant and customer records are not automatically attached to prompts.
- The browser sends the prompt and bounded conversation history for ordinary chat; project prompts and generated source files are sent only when the user explicitly chooses a project-generation capability. Barkalmo AI requests must not route through the separate Help Assistant catalogue responder.
- Consent is required for every chat request.
- Upstream failures return safe messages without provider diagnostics.
- The shared AI client supports the same controlled app identity for later Code Studio, Careers and Community integrations; each product must use its own approved scope and capability checks.

## Acceptance still required

The Render API startup log has confirmed `configured: true`, `engineUrlConfigured: true`, and app ID `ecosystem`. This verifies connector configuration, not a successful provider response. Complete an authenticated browser acceptance test with a normal user account:

1. Sign in and open `/ai-assistant/`.
2. Send a harmless test prompt after accepting the consent notice.
3. Confirm a response is returned and provider metadata is shown.
4. Opt in to saving a conversation, refresh the page and verify the conversation can be retrieved from the account.
5. Clear the conversation and verify it is deleted.
6. Confirm an account without `ai:assistant:use` is denied and an account without `admin:ai:manage` cannot open the AI administration API.

The focused AI test files are included in the repository test script. They have not been represented here as executed. Do not mark the module customer-ready until the authenticated acceptance checks and relevant tests pass.


## Ecosystem-owned file and Python capabilities

The Ecosystem API exposes authenticated, server-mediated endpoints for the Barkalmo AI workspace:

- `POST /api/ai/files` — upload a file as `{filename,mime_type,data,consent:true}`, where data is base64.
- `GET /api/ai/files` — list the current account's private artifacts.
- `DELETE /api/ai/files` — remove an owned artifact using `storage_path`.
- `POST /api/ai/python/execute` — run bounded Python source using `{code,input,consent:true}`.

The ecosystem derives the account ID from its verified session and signs the context server-to-server. The browser never receives engine credentials or sandbox tokens. File downloads are exposed through the authenticated binary download endpoint with bounded response size, safe filenames and no-store headers; file listing and deletion are account-scoped. The engine's private artifact bucket and isolated Python runner must be configured before these endpoints can succeed. They fail closed while unavailable. Do not pass HR, payroll, identity or tenant records into Python implicitly; users must deliberately upload or provide data within the approved workspace.


## Generated downloadable artifacts

The ecosystem AI file endpoint supports `POST /api/ai/files/download` with `{storage_path}` for authenticated binary downloads, and `POST /api/ai/files` with `{action:"generate",format,title,content|data|rows,consent:true}`. Supported formats in this server-side generator are PDF, DOCX, XLSX, PPTX, CSV, JSON, Markdown and TXT. Office files are generated as editable OOXML packages; the first PowerPoint output is a simple single-slide deck and the first Excel output is a basic worksheet. Project exports use compressed ZIP archives with a manifest, README, path traversal protection, and exclusion of environment/credential files. Binary assets can be supplied as explicit base64 file entries. Generated bytes are uploaded through the same private, account-scoped AI Engine artifact API; the response returns stored artifact metadata rather than embedding file bytes in the browser response. PDF is a compact text report renderer (not a pixel-perfect office layout engine). Advanced office layouts, multi-slide presentation authoring, formulas/charts/styles, rich document templates and direct browser workspace integration remain subsequent phases. The generator rejects unsupported formats and applies content and output-size limits.


## Project generation, ZIP exports and plan quotas

`POST /api/ai/files` with `action: "generate-project-from-prompt"` accepts a project prompt and type, calls the independent AI Engine, validates the returned file map, creates a compressed ZIP, stores it in the authenticated user private AI workspace, and returns source files plus preview metadata. `action: "package-project"` packages edited source files into a new ZIP. The existing Barkalmo AI chat composer selects website, web application or platform generation and displays preview and export controls in the same conversation experience. This is distinct from the standalone Website Builder. The preview must be rendered by the client in an iframe with the supplied sandbox policy; generated code must never execute in the ecosystem origin. The server requires a trusted `resolveProjectLimits` callback and does not accept quota values from the browser. That callback must resolve the account's current subscription plan, enforce project/file/byte allowances and atomically reserve usage through the central usage-metering service. Explicitly configured `null` quotas may mean unlimited; missing or unset entitlements must deny the operation.

Current transport boundaries are not yet removed: the gateway file route has a 22 MB request-body ceiling, the shared AI client currently accepts at most 21 MB of base64 upload data, and the download adapter currently has a 15 MB decoded-file ceiling. Large-file delivery therefore still requires resumable chunk upload/download sessions in the AI Engine companion service, followed by streamed archive assembly and authenticated range/chunk downloads in the Ecosystem API. Do not raise these limits independently of memory, storage, rate-limit and subscription enforcement.
