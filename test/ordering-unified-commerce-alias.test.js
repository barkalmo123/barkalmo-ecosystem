import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Ordering & Fulfilment routes customers to the unified Business Commerce workspace", async () => {
  const page = await readFile(new URL("../products/ordering/source/public/index.html", import.meta.url), "utf8");
  assert.match(page, /http-equiv="refresh" content="0;url=\/digital\/business-commerce\//);
  assert.match(page, /window\.location\.replace\("\/digital\/business-commerce\/"\)/);
  assert.match(page, /Continue to Business Commerce/);
  assert.doesNotMatch(page, /Food &amp; Rides|Ride booking/);
});
