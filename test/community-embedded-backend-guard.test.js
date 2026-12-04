import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const communityServerPath = new URL("../products/community/source/server.js", import.meta.url);
const ecosystemServerPath = new URL("../src/platform/server.js", import.meta.url);

test("standalone Community server is not imported by the Ecosystem API", async () => {
  const [communityServer, ecosystemServer] = await Promise.all([
    readFile(communityServerPath, "utf8"),
    readFile(ecosystemServerPath, "utf8")
  ]);

  assert.match(communityServer, /require\(['"]express['"]\)/);
  assert.match(communityServer, /new Pool\(/);
  assert.match(communityServer, /new Server\(server/);
  assert.match(communityServer, /server\.listen\(PORT/);
  assert.doesNotMatch(
    ecosystemServer,
    /products\/community\/source\/server|community\/source\/server\.js/
  );
});

test("Community server remains a standalone entrypoint until an injected factory is implemented", async () => {
  const source = await readFile(communityServerPath, "utf8");

  // These are deliberate migration tripwires: do not import this file into the
  // ESM Ecosystem API until its listener, pool, schema bootstrap and env loading
  // have been moved behind explicit factory/lifecycle functions.
  assert.match(source, /require\('dotenv'\)\.config\(\)/);
  assert.match(source, /const pool = new Pool\(/);
  assert.match(source, /const init = \(\) => pool\.query/);
  assert.match(source, /init\(\)\.then\(promote\)\.then\(ensureAICommunity\)/);
  assert.match(source, /server\.listen\(PORT/);
});
