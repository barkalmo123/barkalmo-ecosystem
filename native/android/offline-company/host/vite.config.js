import { defineConfig } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const hostDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(hostDir, "../../../../");

export default defineConfig({
  root: resolve(hostDir, "frontend"),
  envDir: repoRoot,
  resolve: { dedupe: ["@supabase/supabase-js", "@tauri-apps/api"] },
  base: "./",
  publicDir: false,
  server: { host: "0.0.0.0", port: 1420, strictPort: true, fs: { allow: [repoRoot, hostDir] } },
  clearScreen: false,
  build: {
    outDir: resolve(hostDir, "dist"),
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: { input: resolve(hostDir, "frontend/index.html") }
  }
});
