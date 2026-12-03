# Barkalmo AI Engine integration — LMS

## General AI assistance
Authenticated route `POST /api/ai/assist` accepts `{ "prompt": "..." }` and returns `{ "answer": "...", "provider": "..." }`.

It uses the existing LMS JWT `auth` middleware, checks the authenticated account role and signs a five-minute user context server-side. It does not replace LMS authentication or alter examination, grading, payment or school-record permissions.

## Question image scanning
The existing `POST /api/scan` route now uses the shared gateway's `POST /v1/vision` endpoint when all three gateway settings are present. The route retains the existing school scan switch, exam restrictions, user authentication, daily scan limit and structured worked-solution response. If the gateway is not configured, it retains the existing Anthropic scan provider as a compatibility fallback when `ANTHROPIC_API_KEY` is set.

The gateway must have a vision-capable configured model. Gemini and Groq vision models can be selected with `GEMINI_VISION_MODEL` and `GROQ_VISION_MODEL`. Ollama requires a vision-capable model and a securely reachable endpoint.

## Render configuration
On LMS, configure:
- `BARKALMO_AI_ENGINE_URL`: deployed gateway base URL (`https://barkalmo-ai-engine-k9tz.onrender.com`)
- `BARKALMO_AI_APP_ID`: set to `lms`
- `BARKALMO_AI_APP_KEY`: LMS app credential matching gateway `APP_KEYS.lms`
- `BARKALMO_AI_CONTEXT_SECRET`: signing secret matching gateway `APP_CONTEXT_SECRETS.lms`

On the gateway configure `APP_KEYS` and `APP_CONTEXT_SECRETS` JSON maps with independently generated random values. Never commit secrets or put them in frontend variables.

AI answers are learning assistance, not authoritative grades or exam decisions. Do not send student records or identifiable personal information in prompts unless a separately reviewed feature adds consent, data minimization and access checks.

## Operational note
The LMS scan daily counter remains in-process memory in the existing LMS server. It resets when the server restarts and is not suitable for multi-instance quota enforcement. Persist it in the school's database before horizontal scaling.


The signed-in portal includes an **AI Assistant** tab for learning explanations and revision help. The route enforces the existing LMS JWT and allowed-role check; the assistant is advisory only and cannot assign official grades or modify school records.
