import test from "node:test";
import assert from "node:assert/strict";
import viteConfig from "../vite.config.js";

test("Vite exposes only the public Supabase browser configuration", () => {
  const define = viteConfig.define || {};
  assert.deepEqual(Object.keys(define).sort(), [
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY",
    "import.meta.env.VITE_SUPABASE_URL"
  ]);
  assert.equal(
    JSON.parse(define["import.meta.env.VITE_SUPABASE_URL"]),
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ""
  );
  assert.equal(
    JSON.parse(define["import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY"]),
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || ""
  );
  assert.equal(Object.keys(define).some(key => /SERVICE_ROLE|SECRET|PRIVATE/i.test(key)), false);
});
