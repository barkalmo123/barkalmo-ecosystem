import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const account = read("account.html");
const portal = read("src/auth/account-portal.js");
const candidate = read("candidate-workspace.html");

test("account session initialization cannot leave the user on an endless preparing notice", () => {
  assert.match(portal, /Promise\.race/);
  assert.match(portal, /secure session check timed out/);
  assert.match(portal, /catch\(error\)/);
  assert.match(portal, /You can still sign in or create an account/);
  assert.match(account, /12000/);
  assert.match(account, /Account setup is taking longer than expected/);
});

test("candidate workspace handles session lookup failures and keeps sign-in available", () => {
  assert.match(candidate, /async function load\(\)[\s\S]*?try\{[\s\S]*?const token=await auth\.getAccessToken\(\)/);
  assert.match(candidate, /catch\(error\)[\s\S]*?We could not restore your candidate session/);
  assert.match(candidate, /returnTo=%2Fdigital%2Fcandidate-workspace\.html/);
  assert.match(candidate, /id="notice" role="status">[\s\S]*?Sign in/);
});
