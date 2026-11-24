# Barkalmo Creative Studio — Front-end Foundation

## Included

- A separate `/studio.html` workspace linked from the ecosystem service directory.
- CV/resume form with a live A4-style preview and browser print-to-PDF workflow.
- Application-letter input form, editable starter draft, copy and print actions.
- Local image upload, filter, rotation and PNG export using the browser canvas.
- Responsive layout and clear prototype notices.

## AI application letters

The application-letter interface currently creates an editable starter draft from information supplied by the user. It is **not AI-generated**. The production AI action must call the authenticated Barkalmo AI service through a server-side integration, apply usage entitlements, and return a draft that the user can edit. Never fabricate employment history, qualifications, dates or achievements.

## Storage and privacy

The prototype stores no CV, letter or image on a server. Images are processed locally in the browser. Production must use authenticated tenant-owned storage, explicit retention/deletion controls, malware scanning for uploaded files and strict access policies.

## Monetization

The free-with-limits model is a product requirement, not enforced in this prototype. Production quotas must be checked server-side and usage events must be recorded by the entitlement service. The interface must clearly show remaining usage and the cost of any paid action before charging.

## Not yet implemented

- Account sign-in and cloud document storage.
- AI provider connection and authenticated generation endpoint.
- PDF generation service and polished export templates.
- Image crop, resize, layers, text, background removal and advanced editing.
- Subscription billing, usage quotas and credit deductions.
- Production security, accessibility and cross-browser tests.
