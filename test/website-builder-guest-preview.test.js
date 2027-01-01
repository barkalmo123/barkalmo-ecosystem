import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/builder/main.js", import.meta.url), "utf8");

test("Website Builder opens in guest preview without forcing account sign-in", () => {
  assert.match(source, /authenticated:\s*false/);
  assert.match(source, /Guest preview is ready/);
  assert.doesNotMatch(source, /redirectToBuilderSignIn/);
  assert.doesNotMatch(source, /window\.location\.replace\(loginUrl\.href\)/);
});

test("guest users can save local drafts and export while cloud publishing requires sign-in", () => {
  assert.match(source, /localStorage\.setItem\(STORAGE_KEY/);
  assert.match(source, /Export multi-page site/);
  assert.match(source, /Sign in to your Barkalmo account to publish/);
  assert.match(source, /state\.authenticated \? "" : "disabled"/);
});
