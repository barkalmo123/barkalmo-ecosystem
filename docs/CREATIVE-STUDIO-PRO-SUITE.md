# Barkalmo Creative Studio — Professional Creative Suite Specification

**Status:** Product specification / implementation gate  
**Target:** A unified, browser-first professional creative environment within the existing Barkalmo ecosystem.  
**Positioning:** An original product that aims to compete with and exceed the breadth of mainstream design suites. This is a product ambition, not a claim of current feature parity.

## Product principles

1. One workspace for raster image editing, vector design, page layout, presentations, documents, motion/video, and AI-assisted creation.
2. Manual creative control remains available. AI suggestions and generated content are editable where the underlying format permits.
3. Nondestructive editing, reversible history, deterministic exports and preservation of source assets are core requirements.
4. Cloud projects and media are private, account-owned and tenant-isolated. Local/offline work must survive connection loss and reconcile safely.
5. Feature availability, storage, AI usage, export limits and paid entitlements are enforced server-side.
6. Do not claim support for a file format, colour workflow, export profile or editing operation until compatibility tests pass.

## Product workspaces

### A. Raster / photo editor
- Layer stack with groups, visibility, lock, opacity, blend modes, clipping masks and adjustment layers.
- Pixel masks, vector masks, alpha channels, selections, refine edge, feather, invert, transform and selection persistence.
- Crop, straighten, perspective, warp, transform, resize, resample and canvas expansion.
- Healing, clone, dodge/burn, brush, eraser, gradients, fills, smudge and configurable brushes.
- Curves, levels, exposure, white balance, hue/saturation, colour balance, channel mixer, LUTs and non-destructive filters.
- Text layers, smart linked assets, guides, rulers, grids, snapping and alignment.
- RAW import is a separately gated capability; preserve original source and document camera/profile support.
- Colour-managed preview/export with explicit sRGB first; add wider-gamut/print workflows only after ICC validation.

### B. Vector and illustration
- Bézier pen, node editing, paths, boolean operations, strokes, fills, gradients, patterns and symbols.
- SVG import/export with round-trip tests; support text outlines and embedded/linked assets.
- Responsive artboards, reusable components, constraints, snapping, grids and alignment.
- Illustration brushes and pressure support where device/browser APIs permit.

### C. Layout, brand and publishing
- Multi-page documents, posters, brochures, flyers, reports, presentations and social formats.
- Master pages, typography styles, paragraph/character styles, tables, charts, grids and reusable blocks.
- Brand kits: logos, colour tokens, typography, imagery, spacing rules and approved templates.
- Template library with categories, search, preview, licensing metadata and versioning.
- Bulk creation from validated CSV/data sources with preview and per-record error reporting.
- Print-ready PDF with bleed, crop marks, page boxes and font embedding, subject to validated export profiles.

### D. Motion and video editing
- Multitrack video/audio timeline, trim, split, ripple edit, transitions, keyframes and transform controls.
- Captions/subtitles, waveform, audio levels, fades, overlays, titles, animated vector/text layers and effects.
- Aspect-ratio reframing, proxy media, timeline autosave and background rendering.
- Export profiles with codec/container compatibility checks, progress, cancellation and resumable jobs.
- Keep Cinema Studio as the specialised generative cinema product; Creative Studio imports and edits its outputs.

### E. AI creative tools
- Text-to-image, image-to-image, inpainting/generative fill, outpainting, background removal/replacement, object removal, restoration and upscaling.
- Prompt/reference management, masks, seeds where provider supports them, model disclosure and generation history.
- AI layout suggestions, brand-consistent variations, copywriting, image descriptions and accessibility suggestions.
- Human review before publication; never fabricate CV qualifications, employment, awards, references or business claims.
- Consent and rights checks for likeness, uploaded reference media and commercial use. Clearly label synthetic media where appropriate.
- Provider abstraction, per-model capability registry, safety/moderation, cost estimation and usage ledger. No provider or paid generation is activated without configuration and explicit commercial approval.

### F. Asset library and collaboration
- Private asset library with folders, tags, search, metadata, previews, duplicate detection and lifecycle controls.
- Original files and generated derivatives remain distinct; maintain provenance and version links.
- Malware scanning, MIME/content validation, upload limits, signed access, retention, deletion and restore policies.
- Team workspaces, role-based sharing, comments, annotations, review/approval and version compare.
- Conflict-safe autosave and cross-device synchronization; no silent last-write-wins data loss.

### G. Documents and career tools
- Editable CV/resume, cover/application letters, proposals, reports and business documents.
- Structured content blocks, templates, spell/grammar assistance, PDF/DOCX export where tested.
- AI drafts must cite supplied user facts internally and flag missing details; users approve all claims before export.

## Editing engine and architecture

- Use a document model with stable object IDs, typed nodes, transforms, constraints and versioned schema.
- Separate renderer, interaction tools, document model, asset pipeline, import/export adapters and background job service.
- Use command-based editing with undo/redo, checkpoints and deterministic replay for supported operations.
- Store large media in private object storage; store project metadata and version references in the existing product database boundary.
- Generate thumbnails/previews asynchronously; use signed URLs and short-lived upload/download grants.
- Use Web Workers/OffscreenCanvas/WebGL/WebGPU opportunistically with graceful fallback. Do not require a specific GPU/browser feature to open a saved project.
- Heavy exports and video processing run in isolated workers with quotas, cancellation, timeouts and resource limits; never execute arbitrary uploaded code in the control plane.
- Keep Creative Studio product tables and access policies scoped to the existing ecosystem database and tenant model. Do not create a replacement Supabase project.

## Core data concepts

- workspace, membership, project, project_version, document_node, asset, asset_derivative, template, brand_kit, export_job, generation_job, comment, approval, entitlement, usage_event and audit_event.
- Every account-owned record carries an explicit owner/workspace scope and server-enforced authorization.
- Use optimistic concurrency/version checks for project writes and idempotency keys for jobs, exports, uploads and billing events.
- Never expose provider secrets, private storage credentials or privileged admin operations to browser code.

## Security, privacy and trust gates

- Tenant isolation tests for every list/read/write/download/share path.
- Private-by-default projects and assets; explicit share grants with expiry/revocation.
- Upload validation, malware scanning, archive/decompression limits and safe SVG sanitization.
- CSRF, XSS, SSRF, path traversal, IDOR, rate-limit and abuse testing.
- Audit access changes, exports, public shares, AI generations and administrative actions.
- User-controlled deletion/export and documented retention/backup restoration.
- AI moderation, consent, likeness, copyright/provenance and provider policy review.
- Accessibility target: WCAG 2.2 AA for primary navigation, controls, dialogs, keyboard operation and document metadata. Canvas editing needs keyboard alternatives and accessible object/layer lists.

## Freemium and commercial controls

- Free plan has a configurable starter quota and useful core editing tools.
- Paid plans/credits may unlock higher storage, larger exports, advanced AI, collaboration and high-cost rendering.
- Exact prices and quotas remain admin-configurable commercial settings, not hard-coded product assumptions.
- Quote usage before expensive jobs; reserve credits atomically, settle on verified completion, refund failed/cancelled jobs according to policy and prevent double charging.
- No billable test or provider call without explicit approval.

## Delivery phases and acceptance gates

1. **Foundation:** route, trusted identity, project persistence, private asset library, schema/versioning, quota enforcement and telemetry.
2. **Professional raster core:** layer engine, masks, selections, transforms, adjustment layers, colour and export tests.
3. **Vector/layout:** SVG round-trip, typography, artboards, multi-page layout, templates and brand kits.
4. **AI services:** provider registry, moderation, consent, cost estimation, usage ledger and editable results.
5. **Motion/video:** timeline, background render jobs, media proxies and validated export profiles.
6. **Collaboration:** team scopes, comments, approvals, conflict handling and share revocation.
7. **Production hardening:** accessibility, cross-browser/device tests, security review, load tests, backup restore, monitoring and rollback.

A phase is not complete because its toolbar or screen exists. It requires working end-to-end flows, automated tests, tenant-isolation tests, export fidelity evidence, operational monitoring and documented acceptance.

## Initial release acceptance checklist

- [ ] User can create, edit, save, reopen, duplicate and delete projects.
- [ ] Project data and assets remain private across accounts and workspaces.
- [ ] Autosave, undo/redo, version history and conflict recovery work.
- [ ] Supported image formats import/export without silent corruption.
- [ ] Layer order, masks, opacity and blend operations pass pixel-level regression tests.
- [ ] SVG/PDF exports pass structural and visual regression checks.
- [ ] Large uploads and exports are asynchronous, resumable where applicable and cancellable.
- [ ] Malware scanning and private signed asset delivery are verified.
- [ ] Usage limits are enforced server-side and failed jobs cannot double-charge.
- [ ] Accessibility and mobile/tablet usability checks pass.
- [ ] Backup restoration and incident runbooks are exercised.
- [ ] Production deployment and rollback are verified on the existing Render service.
