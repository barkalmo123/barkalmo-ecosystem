# Public preview build boundary

The public Render preview is a static demonstration host. It must not publish private administration, HR, finance, employee, merchant-operations or service-operations page shells.

Use `npm run build:public-preview` as the static preview service build command. This runs the normal Vite build and first-party module packaging, then removes the private page HTML and their `/digital/` aliases from `dist/`.

Keep the API service on its normal `npm run build` / server build path. Do not set the public-preview build command on the API service. This is a presentation/build boundary only: authenticated API authorization remains mandatory and unchanged.

After changing the Render preview build command, deploy the preview service and verify that direct requests for the known private HTML pages and aliases return 404 (or another non-content response), while public directory, Cinema Studio, Creative Studio and customer service pages still load. A browser-side hiding script is not a substitute for this build-time exclusion.
