import test from "node:test";
import assert from "node:assert/strict";
import { runBrowserCode } from "../products/code-studio/source/src/lib/browser-runtimes.js";

class FakeWorker {
  constructor() { this.terminated = false; FakeWorker.latest = this; }
  postMessage() {
    queueMicrotask(() => {
      this.onmessage?.({ data: { type: "stdout", value: "first line" } });
      this.onmessage?.({ data: { type: "stdout", value: "second line" } });
      this.onmessage?.({ data: { type: "done" } });
    });
  }
  terminate() { this.terminated = true; }
}

test("JavaScript browser runtime joins console output with real line breaks", async () => {
  const previousWorker = globalThis.Worker;
  const previousWindow = globalThis.window;
  globalThis.Worker = FakeWorker;
  globalThis.window = { setTimeout, clearTimeout };
  try {
    const result = await runBrowserCode({ language: "javascript", code: "console.log('first'); console.log('second');" });
    assert.equal(result.success, true);
    assert.equal(result.stdout, "first line\nsecond line");
    assert.equal(result.stdout.includes("\\n"), false);
  } finally {
    if (previousWorker === undefined) delete globalThis.Worker; else globalThis.Worker = previousWorker;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});

test("HTML preview recognizes an existing html document without nesting another document", async () => {
  const source = "<!doctype html><html><head><title>Demo</title></head><body>Ready</body></html>";
  const result = await runBrowserCode({ language: "html", code: source });
  assert.equal(result.success, true);
  assert.equal(result.previewHtml, source);
  assert.equal((result.previewHtml.match(/<html/gi) || []).length, 1);
});

test("HTML preview wraps fragments in a valid document", async () => {
  const result = await runBrowserCode({ language: "html", code: "<h1>Hello</h1>" });
  assert.equal(result.previewHtml.includes("<html>"), true);
  assert.equal(result.previewHtml.includes("<body><h1>Hello</h1></body>"), true);
});


test("JavaScript execution terminates its worker when aborted", async () => {
  const previousWorker = globalThis.Worker;
  const previousWindow = globalThis.window;
  globalThis.Worker = class extends FakeWorker { postMessage() {} };
  globalThis.window = { setTimeout, clearTimeout };
  const controller = new AbortController();
  try {
    const pending = runBrowserCode({ language: "javascript", code: "while (true) {}", signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, error => error.name === "AbortError");
    assert.equal(FakeWorker.latest.terminated, true);
  } finally {
    if (previousWorker === undefined) delete globalThis.Worker; else globalThis.Worker = previousWorker;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});

test("all browser runtimes reject an already-aborted execution before starting", async () => {
  const controller = new AbortController();
  controller.abort();
  for (const language of ["javascript", "typescript", "python", "sql", "html", "css"]) {
    await assert.rejects(
      runBrowserCode({ language, code: "print('should not run')", signal: controller.signal }),
      error => error.name === "AbortError"
    );
  }
});


test("Python execution terminates its worker when aborted", async () => {
  const previousWorker = globalThis.Worker;
  const previousWindow = globalThis.window;
  globalThis.Worker = class extends FakeWorker { postMessage() {} };
  globalThis.window = { setTimeout, clearTimeout };
  const controller = new AbortController();
  try {
    const pending = runBrowserCode({ language: "python", code: "while True: pass", signal: controller.signal });
    controller.abort();
    await assert.rejects(pending, error => error.name === "AbortError");
    assert.equal(FakeWorker.latest.terminated, true);
  } finally {
    if (previousWorker === undefined) delete globalThis.Worker; else globalThis.Worker = previousWorker;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});
