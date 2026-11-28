const PYODIDE_VERSION = "0.27.7";
const SQLJS_VERSION = "1.13.0";
const TYPESCRIPT_VERSION = "5.8.3";

function loadScript(src, signal) {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    let settled = false;
    let script = document.querySelector('script[data-barkalmo-src="' + src + '"]');
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error); else resolve();
    };
    const onAbort = () => {
      if (script && !script.dataset.loaded) script.remove();
      finish(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) return onAbort();
    if (script?.dataset.loaded === "true") return finish();
    if (script?.dataset.failed === "true") {
      script.remove();
      script = null;
    }
    if (script) {
      script.addEventListener("load", () => finish(), { once: true });
      script.addEventListener("error", () => finish(new Error("Could not load runtime script: " + src)), { once: true });
      return;
    }
    script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.barkalmoSrc = src;
    script.onload = () => { script.dataset.loaded = "true"; finish(); };
    script.onerror = () => {
      script.dataset.failed = "true";
      finish(new Error("Could not download the browser runtime. Check the connection, content blockers, and site security policy, then retry."));
    };
    document.head.appendChild(script);
  });
}

function makeWorker(workerUrl, options = {}) {
  try {
    return { worker: new Worker(workerUrl, options), dispose: () => {} };
  } catch (error) {
    throw new Error("The browser could not start Barkalmo's isolated execution worker. Check the site's Content-Security-Policy for worker-src 'self' and retry. " + (error?.message || ""));
  }
}

function abortError() { const error = new Error("Execution stopped by the user."); error.name = "AbortError"; return error; }

function throwIfAborted(signal) { if (signal?.aborted) throw abortError(); }

function awaitWithAbort(promise, signal) {
  throwIfAborted(signal);
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const onAbort = () => { cleanup(); reject(abortError()); };
    const cleanup = () => signal.removeEventListener("abort", onAbort);
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(promise).then(
      value => { cleanup(); resolve(value); },
      error => { cleanup(); reject(error); }
    );
  });
}

async function runJavaScript(source, signal) {
  throwIfAborted(signal);
  const { worker, dispose } = makeWorker(new URL("./javascript.worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    let stdout = "", stderr = "", settled = false;
    const finish = (result, error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
      dispose();
      if (error) reject(error); else resolve(result);
    };
    const timer = window.setTimeout(() => finish(null, new Error("JavaScript execution timed out after 10 seconds.")), 10000);
    const onAbort = () => finish(null, abortError());
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    worker.onmessage = event => {
      const { type, value } = event.data || {};
      if (type === "stdout") stdout += value + "\n";
      if (type === "stderr") stderr += value + "\n";
      if (type === "done" || type === "failed") {
        finish({ success: type === "done", stdout: stdout.trimEnd(), stderr: stderr.trimEnd(), message: "JavaScript executed in an isolated Barkalmo Web Worker." });
      }
    };
    worker.onerror = event => finish(null, new Error(event.message || "JavaScript worker failed to start. Check worker-src 'self' in the site's Content-Security-Policy."));
    worker.onmessageerror = () => finish(null, new Error("The browser could not read the JavaScript worker response."));
    if (!settled) worker.postMessage({ source });
  });
}

async function runPython(source, signal) {
  throwIfAborted(signal);
  const { worker, dispose } = makeWorker(new URL("./python.worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (result, error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
      dispose();
      if (error) reject(error); else resolve(result);
    };
    const timer = window.setTimeout(() => finish(null, new Error("Python startup or execution exceeded 90 seconds. Retry after checking network access to the Pyodide CDN.")), 90000);
    const onAbort = () => finish(null, abortError());
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    worker.onmessage = event => finish({
      ...event.data,
      message: "Python ran with Pyodide/WebAssembly in an isolated Web Worker. The first run downloads the runtime; packages requiring native extensions may not be available."
    });
    worker.onerror = event => finish(null, new Error(event.message || "Python WebAssembly failed to load. Check network access to cdn.jsdelivr.net and the site's worker-src 'self' policy."));
    worker.onmessageerror = () => finish(null, new Error("Could not read the Python worker response."));
    if (!settled) worker.postMessage({ source });
  });
}

async function runTypeScript(source, signal) {
  throwIfAborted(signal);
  let ts;
  try {
    ts = await import(/* @vite-ignore */ `https://esm.sh/typescript@${TYPESCRIPT_VERSION}`);
  } catch (error) {
    throw new Error("Could not load the TypeScript compiler from esm.sh. Check network access and content-security policy. " + (error?.message || ""));
  }
  throwIfAborted(signal);
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, jsx: ts.JsxEmit.React },
    reportDiagnostics: true
  });
  const errors = (compiled.diagnostics || []).filter(item => item.category === ts.DiagnosticCategory.Error);
  if (errors.length) {
    const message = errors.map(item => ts.flattenDiagnosticMessageText(item.messageText, "\n")).join("\n");
    return { success: false, stderr: message, message: "TypeScript compilation failed." };
  }
  const result = await runJavaScript(compiled.outputText, signal);
  return { ...result, message: "TypeScript was transpiled in the browser and executed in a Web Worker." };
}

async function runSql(source, signal) {
  throwIfAborted(signal);
  await loadScript(`https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}/sql-wasm.js`, signal);
  throwIfAborted(signal);
  if (typeof window.initSqlJs !== "function") throw new Error("SQLite runtime script loaded, but initSqlJs was not exposed.");
  const SQL = await awaitWithAbort(window.initSqlJs({
    locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}/${file}`
  }), signal);
  throwIfAborted(signal);
  const db = new SQL.Database();
  try {
    throwIfAborted(signal);
    const statements = db.exec(source);
    throwIfAborted(signal);
    const stdout = statements.map((statement, index) => {
      const rows = statement.values.map(row => Object.fromEntries(statement.columns.map((column, i) => [column, row[i]])));
      const header = statement.columns.join(" | ");
      const body = rows.map(row => statement.columns.map(column => String(row[column] ?? "NULL")).join(" | ")).join("\n");
      return `Result ${index + 1}\n${header}\n${body}`;
    }).join("\n\n") || "SQL executed successfully (no result set).";
    return { success: true, stdout, message: "SQLite runs locally in this browser session. Each Run starts a fresh in-memory database." };
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { success: false, stderr: String(error), message: "SQLite statement failed." };
  } finally {
    db.close();
  }
}

function htmlPreview(source, language) {
  if (language === "html") {
    return /<html[\s>]/i.test(source)
      ? source
      : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${source}</body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${source}</style></head><body><main style="font:16px system-ui;padding:24px">CSS preview. Add an HTML file to preview a complete page.</main></body></html>`;
}

export async function runBrowserCode({ language, code, signal }) {
  throwIfAborted(signal);
  if (language === "javascript") return runJavaScript(code, signal);
  if (language === "typescript") return runTypeScript(code, signal);
  if (language === "python") return runPython(code, signal);
  if (language === "sql") return runSql(code, signal);
  if (language === "html" || language === "css") {
    return { success: true, previewHtml: htmlPreview(code, language), message: "HTML/CSS preview generated in the browser." };
  }
  throw new Error(`${language} editing is supported, but this web build does not yet have a verified browser compiler for it. A configured Barkalmo cloud worker or managed desktop runtime is required.`);
}
