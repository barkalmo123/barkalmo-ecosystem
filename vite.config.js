import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  plugins: [
    {
      name: "barkalmo-low-vision-accessibility",
      transformIndexHtml: {
        order: "pre",
        handler() {
          return [{
            tag: "link",
            attrs: { rel: "stylesheet", href: "/src/ui/accessibility.css" },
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
        "admin-ai.html",
        "admin-payments.html",
        "admin-pricing.html",
        "admin-payment-settings.html",
        "admin-commerce.html",
        "ai-assistant/index.html",
        "admin-accounts.html",
        "admin-audit.html",
        "admin-permissions.html",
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
        "hr-payroll-tax-profile.html",
        "hr-payroll-tax-review.html",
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
        "business-eshops.html",
        "storefront.html",
        "merchant-onboarding.html",
        "merchant-workspace.html",
        "merchant-finance-operations.html",
        "finance-dashboard.html",
        "customer-checkout.html",
        "ride-booking.html",
        "driver-portal.html",
        "admin-ride-drivers.html",
        "admin-ride-operations.html",
        "studio.html",
        "services/hybrid-cyber/index.html"
      ]
    }
  }
});
