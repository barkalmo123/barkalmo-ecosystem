import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      input: [
        "index.html",
        "code-studio/index.html",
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
        "candidate-workspace.html",
        "builder.html",
        "service-request.html",
        "academy.html",
        "academy-operations.html",
        "academy-enrolments.html",
        "academy-learning.html",
        "academy-certificate.html",
        "store-builder.html",
        "portfolio-builder.html",
        "business-eshops.html",
        "storefront.html",
        "merchant-onboarding.html",
        "merchant-workspace.html",
        "merchant-finance-operations.html",
        "finance-dashboard.html",
        "customer-checkout.html",
        "studio.html"
      ]
    }
  }
});
