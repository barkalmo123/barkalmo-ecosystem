const PYODIDE_VERSION = "0.27.7";
const SQLJS_VERSION = "1.13.0";
const TYPESCRIPT_VERSION = "5.8.3";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    let script = document.querySelector('script[data-barkalmo-src="' + src + '"]');
    if (script?.dataset.loaded === "true") return resolve();
    if (script?.dataset.failed === "true") {
      script.remove();
      script = null;
    }
    if (script) {
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", () => reject(new Error("Could not load runtime script: " + src)), { once: true });
      return;
    }
    script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.barkalmoSrc = src;
    script.onload = () => { script.dataset.loaded = "true"; resolve(); };
    script.onerror = () => {
      script.dataset.failed = "true";
      reject(new Error("Could not download the browser runtime. Check the connection, content blockers, and site security policy, then retry."));
    };
    document.head.appendChild(script);
  });
}

function makeWorker(source, options = {}) {
  const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
  try {
    const worker = new Worker(url, options);
    return { worker, dispose: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw new Error("The browser blocked the execution worker. Check the site's Content-Security-Policy for worker-src blob: and retry. " + (error?.message || ""));
  }
}

async function runJavaScript(source) {
  const workerSource = `
    const stringify = value => {
      if (typeof value === "string") return value;
      if (typeof value === "undefined") return "undefined";
      try { return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() + "n" : item); }
      catch { return String(value); }
    };
    const send = (type, args) => self.postMessage({ type, value: args.map(stringify).join(" ") });
    for (const key of ["log", "info", "debug"]) console[key] = (...args) => send("stdout", args);
    for (const key of ["warn", "error"]) console[key] = (...args) => send("stderr", args);
    console.table = value => send("stdout", [value]);
    self.onmessage = async ({ data }) => {
      try {
        const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
        const execute = new AsyncFunction(data.source);
        const result = await execute();
        if (result !== undefined) send("stdout", [result]);
        self.postMessage({ type: "done" });
      } catch (error) {
        send("stderr", [error && error.stack ? error.stack : error]);
        self.postMessage({ type: "failed" });
      }
    };
    self.onunhandledrejection = event => {
      send("stderr", [event.reason && event.reason.stack ? event.reason.stack : event.reason]);
    };
  `;
  const { worker, dispose } = makeWorker(workerSource);
  return new Promise((resolve, reject) => {
    let stdout = "", stderr = "", settled = false;
    const finish = (result, error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      dispose();
      if (error) reject(error); else resolve(result);
    };
    const timer = window.setTimeout(() => finish(null, new Error("JavaScript execution timed out after 10 seconds.")), 10000);
    worker.onmessage = event => {
      const { type, value } = event.data || {};
      if (type === "stdout") stdout += value + "\\n";
      if (type === "stderr") stderr += value + "\\n";
      if (type === "done" || type === "failed") {
        finish({ success: type === "done", stdout: stdout.trimEnd(), stderr: stderr.trimEnd(), message: "JavaScript executed in an isolated browser Web Worker." });
      }
    };
    worker.onerror = event => finish(null, new Error(event.message || "JavaScript worker failed to start. The browser may be blocking blob workers."));
    worker.onmessageerror = () => finish(null, new Error("The browser could not read the execution worker response."));
    worker.postMessage({ source });
  });
}

async function runPython(source) {
  const workerSource = `
    import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.mjs";
    self.onmessage = async ({ data }) => {
      let stdout = "", stderr = "";
      try {
        const pyodide = await loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/" });
        pyodide.setStdout({ batched: text => { stdout += text + "\\n"; } });
        pyodide.setStderr({ batched: text => { stderr += text + "\\n"; } });
        await pyodide.runPythonAsync(data.source);
        self.postMessage({ success: true, stdout: stdout.trimEnd(), stderr: stderr.trimEnd() });
      } catch (error) {
        self.postMessage({ success: false, stdout: stdout.trimEnd(), stderr: (stderr ? stderr + "\\n" : "") + String(error) });
      }
    };
  `;
  const { worker, dispose } = makeWorker(workerSource, { type: "module" });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (result, error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      dispose();
      if (error) reject(error); else resolve(result);
    };
    const timer = window.setTimeout(() => finish(null, new Error("Python startup or execution exceeded 90 seconds. Retry after checking network access to the Pyodide CDN.")), 90000);
    worker.onmessage = event => finish({
      ...event.data,
      message: "Python ran with Pyodide/WebAssembly in a Web Worker. The first run downloads the runtime; packages requiring native extensions may not be available."
    });
    worker.onerror = event => finish(null, new Error(event.message || "Python WebAssembly failed to load. Check network access to cdn.jsdelivr.net and the site's worker-src/connect-src policy."));
    worker.onmessageerror = () => finish(null, new Error("Could not read the Python worker response."));
    worker.postMessage({ source });
  });
}

async function runTypeScript(source) {
  let ts;
  try {
    ts = await import(`https://esm.sh/typescript@${TYPESCRIPT_VERSION}`);
  } catch (error) {
    throw new Error("Could not load the TypeScript compiler from esm.sh. Check network access and content-security policy. " + (error?.message || ""));
  }
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None, jsx: ts.JsxEmit.React },
    reportDiagnostics: true
  });
  const errors = (compiled.diagnostics || []).filter(item => item.category === ts.DiagnosticCategory.Error);
  if (errors.length) {
    const message = errors.map(item => ts.flattenDiagnosticMessageText(item.messageText, "\\n")).join("\\n");
    return { success: false, stderr: message, message: "TypeScript compilation failed." };
  }
  const result = await runJavaScript(compiled.outputText);
  return { ...result, message: "TypeScript was transpiled in the browser and executed in a Web Worker." };
}

async function runSql(source) {
  await loadScript(`https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}/sql-wasm.js`);
  if (typeof window.initSqlJs !== "function") throw new Error("SQLite runtime script loaded, but initSqlJs was not exposed.");
  const SQL = await window.initSqlJs({
    locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQLJS_VERSION}/${file}`
  });
  const db = new SQL.Database();
  try {
    const statements = db.exec(source);
    const stdout = statements.map((statement, index) => {
      const rows = statement.values.map(row => Object.fromEntries(statement.columns.map((column, i) => [column, row[i]])));
      const header = statement.columns.join(" | ");
      const body = rows.map(row => statement.columns.map(column => String(row[column] ?? "NULL")).join(" | ")).join("\\n");
      return `Result ${index + 1}\\n${header}\\n${body}`;
    }).join("\\n\\n") || "SQL executed successfully (no result set).";
    return { success: true, stdout, message: "SQLite runs locally in this browser session. Each Run starts a fresh in-memory database." };
  } catch (error) {
    return { success: false, stderr: String(error), message: "SQLite statement failed." };
  } finally {
    db.close();
  }
}

function htmlPreview(source, language) {
  if (language === "html") {
    return /<html[\\s>]/i.test(source)
      ? source
      : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${source}</body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${source}</style></head><body><main style="font:16px system-ui;padding:24px">CSS preview. Add an HTML file to preview a complete page.</main></body></html>`;
}

export async function runBrowserCode({ language, code }) {
  if (language === "javascript") return runJavaScript(code);
  if (language === "typescript") return runTypeScript(code);
  if (language === "python") return runPython(code);
  if (language === "sql") return runSql(code);
  if (language === "html" || language === "css") {
    return { success: true, previewHtml: htmlPreview(code, language), message: "HTML/CSS preview generated in the browser." };
  }
  throw new Error(`${language} editing is supported, but this web build does not yet have a verified browser compiler for it. A configured Barkalmo cloud worker or managed desktop runtime is required.`);
}
