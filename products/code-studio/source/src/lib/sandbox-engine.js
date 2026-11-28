// One application-facing execution API for browser, desktop and mobile.
// The selected backend is an implementation detail; output has one stable shape.
import { executeCode } from "./tauri.js";
import { runBrowserCode } from "./browser-runtimes.js";

const BROWSER_TARGETS = new Set(["javascript", "typescript", "python", "sql", "html", "css"]);
const PREVIEW_TARGETS = new Set(["html", "css", "sql"]);

export async function runSandboxed({ language, code, nativeAvailable = false, runtime = null, signal }) {
  if (signal?.aborted) { const error = new Error("Execution stopped by the user."); error.name = "AbortError"; throw error; }
  if (typeof language !== "string" || !language.trim()) {
    throw new Error("Select a language before running code.");
  }
  if (typeof code !== "string") throw new Error("The source code must be text.");
  if (new TextEncoder().encode(code).byteLength > 1_048_576) {
    throw new Error("Source exceeds Barkalmo's 1 MiB per-run limit.");
  }

  const id = language.trim().toLowerCase();
  const canUseManagedDesktop = nativeAvailable && runtime?.installed && !PREVIEW_TARGETS.has(id);

  if (canUseManagedDesktop) {
    const result = await executeCode(id, code);
    return {
      success: result?.success === true,
      stdout: result?.stdout ?? "",
      stderr: result?.stderr ?? "",
      message: "Executed by Barkalmo's unified managed-runtime gateway.",
      engine: "barkalmo-native"
    };
  }

  if (BROWSER_TARGETS.has(id)) {
    const result = await runBrowserCode({ language: id, code, signal });
    return { ...result, engine: "barkalmo-browser" };
  }

  const status = runtime?.hint || "A verified Barkalmo-managed runtime pack is not available for this language on this device.";
  throw new Error(status);
}
