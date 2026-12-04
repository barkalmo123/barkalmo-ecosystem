import test from "node:test";
import assert from "node:assert/strict";
import { resolveStaticModulePath } from "../src/platform/static-module-paths.js";

test("digital directory root resolves to its own landing page", () => {
  assert.deepEqual(resolveStaticModulePath("/digital"), {
    prefix: "/digital", kind: "entry", targetPath: "/digital/index.html", entryPath: "/digital/index.html", suffix: ""
  });
});

test("native module entry resolves to its existing page", () => {
  const route = resolveStaticModulePath("/digital/academy/");
  assert.equal(route.prefix, "/digital/academy");
  assert.equal(route.kind, "entry");
  assert.equal(route.targetPath, "/academy.html");
});

test("Code Studio is served by the ecosystem's built React application", () => {
  const route = resolveStaticModulePath("/digital/code-studio/");
  assert.equal(route.prefix, "/digital/code-studio");
  assert.equal(route.kind, "entry");
  assert.equal(route.targetPath, "/code-studio/index.html");
  const asset = resolveStaticModulePath("/digital/code-studio/assets/index.js");
  assert.equal(asset.kind, "file");
  assert.equal(asset.targetPath, "/assets/index.js");
  const api = resolveStaticModulePath("/digital/code-studio/api/code-studio/runtime/jobs");
  assert.equal(api.kind, "api");
  assert.equal(api.targetPath, "/api/code-studio/runtime/jobs");
});

test("native module assets map back to the built static asset directory", () => {
  const route = resolveStaticModulePath("/digital/academy/assets/app.js");
  assert.equal(route.kind, "file");
  assert.equal(route.targetPath, "/assets/app.js");
});

test("native module API requests are mapped to the central platform API", () => {
  const route = resolveStaticModulePath("/digital/hr-workspace/api/hr/departments");
  assert.equal(route.kind, "api");
  assert.equal(route.targetPath, "/api/hr/departments");
});

test("native module nested page requests retain the module prefix for fallback handling", () => {
  const route = resolveStaticModulePath("/digital/website-builder/projects");
  assert.equal(route.kind, "file");
  assert.equal(route.prefix, "/digital/website-builder");
  assert.equal(route.targetPath, "/projects");
});
