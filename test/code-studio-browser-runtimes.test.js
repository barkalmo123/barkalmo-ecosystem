import test from "node:test";
import assert from "node:assert/strict";
import { runBrowserCode } from "../products/code-studio/source/src/lib/browser-runtimes.js";

class FakeWorker {
  constructor() { this.terminated = false; }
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
