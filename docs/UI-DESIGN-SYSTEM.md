# Barkalmo shared UI design system

## Design reference
The requested Paulcodes4 TikTok feed is a visual reference for premium dashboards, glass-effect navigation, clean login screens, smooth transitions and polished interactive components. Useful examples surfaced in the feed include white/purple dashboard treatments, translucent navigation, CRM dashboards and modern login concepts. See the reference profile: https://www.tiktok.com/@paulcodes4?lang=en.

Use the visual language as inspiration, not as copied source code or a fixed template. Barkalmo's interface should remain recognisable, accessible, performant and consistent with the Barkalmo brand.

## Shared visual principles
- Clear information hierarchy, generous spacing and readable typography.
- Light surfaces with restrained glass effects, soft shadows and a purple/blue accent system; product-specific brand accents may be used without fragmenting the design language.
- Responsive layouts with a deliberate mobile experience.
- Motion should be subtle, purposeful and disabled/reduced when the user prefers reduced motion.
- Strong keyboard focus, semantic labels, accessible contrast and clear empty/loading/error states.
- Avoid excessive blur, gradients, glowing borders or animation where they reduce readability or performance.

## Components to standardise
- App shell, responsive sidebar, top navigation, breadcrumbs and page headers.
- KPI cards, charts, filter bars, searchable/sortable tables and pagination.
- Login, registration, password reset, verification and multi-factor entry states.
- Form fields, inline validation, helper text, disabled/loading states and password visibility.
- Toasts and inline notices for success, warning, information and errors.
- Confirmation dialogs for deletion, cancellation, publishing and other destructive actions. Identify the target record and consequences; require an explicit confirmation.
- Empty states, skeleton loading, retry states, access-denied and not-found screens.

## Interaction and security rules
- A polished UI is not an authorization boundary. Every privileged operation must be checked by the backend using the trusted session and assigned permissions.
- Never display raw stack traces, secrets, provider tokens or internal database errors to users. Return a safe message and correlation/reference ID; keep diagnostic details in protected logs.
- Destructive actions should be explicit, reversible where feasible, audited and protected against accidental double submission.
- Login pages must not imply authentication is connected until the identity provider and session validation are mounted and tested.
- Sample dashboard metrics must never be presented as live operational data.

## Implementation
- `src/ui/design-system.css` contains the first shared token and component-class foundation.
- `previews/ui-design-system-preview.html` demonstrates dashboard, login, validation, notification and deletion-confirmation patterns with illustrative data only.
- This is a design foundation, not a complete component library or production authentication/admin implementation. Roll it into product modules incrementally and verify accessibility and responsive behaviour.
