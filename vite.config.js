import { defineConfig } from "vite";

export default defineConfig({
  base: "/",
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      input: ["login.html", "accept-invitation.html", "account-security.html", "index.html", "builder.html", "store-builder.html", "portfolio-builder.html", "business-eshops.html", "merchant-onboarding.html", "merchant-workspace.html", "merchant-finance-operations.html", "customer-checkout.html", "hr-workspace.html", "admin-dashboard.html", "admin-permissions.html", "admin-accounts.html", "admin-audit.html", "candidate-workspace.html"]
    }
  }
});
