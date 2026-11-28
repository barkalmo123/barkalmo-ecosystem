import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.mjs";
self.onmessage = async ({ data }) => {
  let stdout = "", stderr = "";
  try {
    const pyodide = await loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/" });
    pyodide.setStdout({ batched: text => { stdout += text + "\n"; } });
    pyodide.setStderr({ batched: text => { stderr += text + "\n"; } });
    await pyodide.runPythonAsync(data.source);
    self.postMessage({ success: true, stdout: stdout.trimEnd(), stderr: stderr.trimEnd() });
  } catch (error) {
    self.postMessage({ success: false, stdout: stdout.trimEnd(), stderr: (stderr ? stderr + "\n" : "") + String(error) });
  }
};
