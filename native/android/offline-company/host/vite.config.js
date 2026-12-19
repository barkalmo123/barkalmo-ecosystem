import { defineConfig } from "vite";
import { cpSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hostDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(hostDir, "../../../../");
const publicRoot = resolve(repoRoot, "public");

export default defineConfig({
  root: resolve(hostDir, "frontend"),
  base: "./",
  publicDir: false,
  resolve: {
    alias: [
      { find: /^\\/digital\\//, replacement: resolve(publicRoot, "digital") + "/" },
      { find: /^\\/src\\//, replacement: resolve(repoRoot, "src") + "/" }
    ]
  },
  server: { host: "0.0.0.0", port: 1420, strictPort: true },
  clearScreen: false,
  build: {
    outDir: resolve(hostDir, "dist"),
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: resolve(hostDir, "frontend/index.html")
    }
  },
  plugins: [{
    name: "offline-company-native-static-assets",
    closeBundle() {
      const destination = resolve(hostDir, "dist/digital/offline-company");
      mkdirSync(destination, { recursive: true });
      cpSync(resolve(publicRoot, "digital/offline-company/sw.js"), resolve(destination, "sw.js"));
    }
  }]
});
