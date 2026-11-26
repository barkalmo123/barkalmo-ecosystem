import { invoke } from "@tauri-apps/api/core";

export function isNativeApp() {
  return typeof window !== "undefined" &&
    !!window.__TAURI_INTERNALS__ &&
    typeof window.__TAURI_INTERNALS__.invoke === "function";
}

export async function pingBarkalmo() {
  if (!isNativeApp()) throw new Error("Native backend is available only in the Barkalmo desktop app.");
  return await invoke("barkalmo_ping");
}

export async function getRuntimes() {
  if (!isNativeApp()) return [];
  const result = await invoke("get_runtimes");
  return Array.isArray(result) ? result.filter(item => item && typeof item.id === "string") : [];
}

function executeJavaScriptInBrowser(code) {
  return new Promise((resolve, reject) => {
    const source = String(code ?? "");
    const workerSource = `
      self.onmessage = ({ data }) => {
        const output = [];
        const format = (value) => {
          if (typeof value === "string") return value;
          try { return JSON.stringify(value); } catch { return String(value); }
        };
        const capture = (method) => (...args) => {
          output.push(args.map(format).join(" "));
          self.postMessage({ type: "output", method, text: args.map(format).join(" ") });
        };
        console.log = capture("log");
        console.info = capture("info");
        console.warn = capture("warn");
        console.error = capture("error");
        try {
          (new Function(data))();
          self.postMessage({ type: "done" });
        } catch (error) {
          self.postMessage({ type: "failure", error: error && error.stack ? error.stack : String(error) });
        }
      };
    `;
    const blob = new Blob([workerSource], { type: "text/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    const output = [];
    const timer = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      reject(new Error("Execution stopped after 8 seconds (browser safety limit)."));
    }, 8000);
    worker.onmessage = (event) => {
      const data = event.data || {};
      if (data.type === "output") output.push(data.text);
      if (data.type === "done" || data.type === "failure") {
        clearTimeout(timer);
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve({
          success: data.type === "done",
          stdout: output.join("\n"),
          stderr: data.type === "failure" ? String(data.error || "JavaScript execution failed.") : "",
          exit_code: data.type === "done" ? 0 : 1
        });
      }
    };
    worker.onerror = (event) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      reject(new Error(event.message || "Browser JavaScript worker failed."));
    };
    worker.postMessage(source);
  });
}

export async function executeCode(language, code) {
  if (!isNativeApp()) {
    if (language === "javascript") return executeJavaScriptInBrowser(code);
    throw new Error("Native execution is unavailable in the browser. Use the Barkalmo desktop app for this language.");
  }
  const result = await invoke("execute_code", { language, code });
  if (!result || typeof result !== "object") {
    throw new Error("The native execution backend returned an empty or invalid result.");
  }
  return {
    success: result.success === true,
    stdout: typeof result.stdout === "string" ? result.stdout : "",
    stderr: typeof result.stderr === "string" ? result.stderr : "",
    exit_code: Number.isInteger(result.exit_code) ? result.exit_code : null
  };
}

export async function installLanguage(language) {
  if (!isNativeApp()) throw new Error("Language installation is available only in the desktop app.");
  return await invoke("install_language", { language });
}

export async function getInstallStatus() {
  if (!isNativeApp()) return { active: false };
  return await invoke("get_install_status");
}


export async function executeCloudCode(language, code) {
  const base = isNativeApp() ? "https://code.barkalmo.co.ke" : "";
  await fetch(base + "/api/ai/session", { method: "GET", credentials: "include" });
  const response = await fetch(base + "/api/execution/cloud", {
    method: "POST", credentials: "include",
    headers: { "content-type": "application/json", "accept": "application/json" },
    body: JSON.stringify({ language, code: String(code ?? "") })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Cloud execution could not complete.");
  return {
    success: data.success === true,
    stdout: typeof data.stdout === "string" ? data.stdout : "",
    stderr: typeof data.stderr === "string" ? data.stderr : "",
    exit_code: Number.isInteger(data.exit_code) ? data.exit_code : null,
    execution: "cloud"
  };
}
