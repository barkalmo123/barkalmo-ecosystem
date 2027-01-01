import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../products/money-market/source/public/js/app.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../products/money-market/source/public/index.html", import.meta.url), "utf8");

test("Investor Platform customer UI fails closed when the activity flag is absent", () => {
  assert.match(app, /activityOpen=\(\)=>S\.pub\?\.activityEnabled===true/);
  assert.match(app, /activityEnabled:false/);
  assert.match(app, /const home=\(\)=>activityOpen\(\)\?activeHome\(\):/);
  assert.match(app, /Investor activity temporarily paused/);
  assert.match(app, /Registration temporarily paused/);
  assert.match(app, /Investments temporarily paused/);
});

test("paused Investor Platform page removes public signup prompts and stale fund-manager claims", () => {
  assert.doesNotMatch(page, /href="\/register"/);
  assert.match(page, /New public investment and loan activity is temporarily paused/);
  assert.match(page, /Barkalmo Investor Platform/);
  assert.doesNotMatch(page, /licensed fund manager/i);
});
