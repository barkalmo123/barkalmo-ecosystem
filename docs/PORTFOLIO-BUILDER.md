# Portfolio Builder

Status: **interactive browser prototype**. Portfolio Builder is a distinct ecosystem service for professionals, freelancers, students, creators and job seekers. It is not the E-commerce Store Builder and does not replace the general Website Builder.

## Prototype capabilities

- Dedicated page at `/portfolio-builder.html`.
- Personal brand fields: name, professional title, biography, location, contact email and profile initials.
- Add skills and strengths.
- Add project entries with description and category.
- Three layout directions: Ocean Editorial, Midnight Minimal and Warm Canvas.
- Accent colour control.
- Desktop and mobile preview.
- SEO title, description and proposed public profile slug.
- Browser-local save and restore.
- Ecosystem service profile route.

## Not connected yet

- User authentication and cloud portfolio storage.
- Profile photo upload, project media and document attachments.
- Verified ownership of contact details or public profile slugs.
- Public profile hosting, custom domains, DNS or SSL.
- Contact-form delivery, analytics, indexing, sitemap or structured data.
- AI-assisted portfolio content generation.
- Paid plans, server-side free limits and usage metering.
- Publish, unpublish, moderation, reporting and abuse controls.

The Publish action is intentionally informational; it does not create a public portfolio. Local save writes to this browser only.

## Production implementation sequence

1. Define portfolio, skill, project, media and publication contracts.
2. Add authenticated owner-scoped persistence and version history.
3. Add media upload with private storage, scanning and signed preview.
4. Validate and reserve unique public profile slugs transactionally.
5. Build isolated, cacheable public portfolio rendering and metadata.
6. Add custom-domain mapping only after domain ownership verification and SSL lifecycle.
7. Add contact-form anti-spam, consent, delivery and rate limits.
8. Connect AI generation only through the existing Barkalmo AI service contract and enforce usage entitlements server-side.

## Privacy and security

Public portfolios should expose only fields the owner explicitly chooses to publish. Email and other contact details need visibility controls; do not publish private account information by default. Public slugs must be normalized, reserved safely and protected against impersonation. Portfolio HTML must not execute in the ecosystem control plane.
