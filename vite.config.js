import { defineConfig } from "vite";
import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  base: "/",
  // Expose only the public Supabase project URL and publishable key to the browser.
  // Never add SUPABASE_SERVICE_ROLE_KEY or other server credentials here.
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ""),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "")
  },
  plugins: [
    {
      name: "barkalmo-lms-school-public-assets",
      closeBundle() {
        const source = resolve("products/lms-school/source/public");
        const destination = resolve("dist/lms-school");
        mkdirSync(destination, { recursive: true });
        cpSync(source, destination, { recursive: true, force: true });
      }
    },
    {
      name: "barkalmo-community-public-assets",
      closeBundle() {
        const source = resolve("products/community/source/public");
        const destination = resolve("dist/community");
        mkdirSync(destination, { recursive: true });
        cpSync(source, destination, { recursive: true, force: true });
      }
    },
    {
      name: "barkalmo-low-vision-accessibility",
      transformIndexHtml: {
        order: "pre",
        handler() {
          return [{
            tag: "link",
            attrs: { rel: "stylesheet", href: "/src/ui/accessibility.css" },
            injectTo: "head"
          }, {
            tag: "script",
            attrs: { type: "module", src: "/src/auth/admin-page-access.js" },
            injectTo: "head"
          }];
        }
      }
    }
  ],
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      input: [
        "index.html",
        "code-studio/index.html",
        "code-studio/overview.html",
        "barkalmo-ai/index.html",
        "portal.html",
        "account.html",
        "login.html",
        "workspace.html",
        "customer-dashboard.html",
        "create-account.html",
        "accept-invitation.html",
        "account-security.html",
        "admin-dashboard.html",
        "admin-company-partners.html",
        "about-us/index.html",
        "admin-ai.html",
        "admin-payments.html",
        "admin-pricing.html",
        "admin-payment-settings.html",
        "admin-commerce.html",
        "ai-assistant/index.html",
        "admin-accounts.html",
        "admin-audit.html",
        "admin-permissions.html",
        "admin-ecosystem-intelligence.html",
        "admin-module-availability.html",
        "module-maintenance.html",
        "admin-products.html",
        "admin-organization.html",
        "admin-employees.html",
        "admin-hr-departments.html",
        "admin-employee-lifecycle.html",
        "admin-team-operations.html",
        "admin-workforce.html",
        "employee-dashboard.html",
        "hr-workspace.html",
        "hr-onboarding.html",
        "hr-payroll-inputs.html",
        "hr-company-payroll-rules.html",
        "hr-private-documents.html",
        "hr-company-payroll-rules.html",
        "candidate-workspace.html",
        "careers/index.html",
        "careers/recruiter/index.html",
        "builder.html",
        "service-request.html",
        "hybrid-cyber.html",
        "hybrid-cyber-admin.html",
        "hybrid-cyber-operations.html",
        "hybrid-cyber-care.html",
        "hybrid-cyber-care-admin.html",
        "customer-care.html",
        "customer-care-admin.html",
        "hybrid-cyber-content-admin.html",
        "academy.html",
        "academy-operations.html",
        "academy-enrolments.html",
        "academy-learning.html",
        "academy-certificate.html",
        "academy-sessions.html",
        "academy-billing.html",
        "academy-finance.html",
        "academy-billing-admin.html",
        "store-builder.html",
        "portfolio-builder.html",
        "published-site.html",
        "business-eshops.html",
        "digital/business-commerce/index.html",
        "storefront.html",
        "merchant-onboarding.html",
        "merchant-workspace.html",
        "merchant-finance-operations.html",
        "finance-dashboard.html",
        "customer-checkout.html",
        "customer-orders.html",
        "ride-booking.html",
        "driver-portal.html",
        "admin-ride-drivers.html",
        "admin-ride-operations.html",
        "studio.html",
        "cinema-studio/index.html",
        "digital/investor-platform/index.html",
        "services/cinema-studio/index.html",
        "services/hybrid-cyber/index.html",
        "src/auth/supabase-browser.js"
      ],
      output: {
        entryFileNames: chunk => chunk.name === "supabase-browser"
          ? "assets/community-auth-bridge.js"
          : "assets/[name]-[hash].js"
      }
    }
  }
});
