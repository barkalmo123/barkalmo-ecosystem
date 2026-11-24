import test from "node:test";
import assert from "node:assert/strict";
import { validateMediaFile } from "../src/builder/media-library.js";

test("media library accepts supported image formats up to 8 MiB", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]) {
    assert.equal(validateMediaFile({ type, size: 1024 }).valid, true);
  }
  assert.equal(validateMediaFile({ type: "image/png", size: 8 * 1024 * 1024 }).valid, true);
});

test("media library rejects active content, empty files and oversized images", () => {
  assert.equal(validateMediaFile({ type: "image/svg+xml", size: 100 }).valid, false);
  assert.equal(validateMediaFile({ type: "text/html", size: 100 }).valid, false);
  assert.equal(validateMediaFile({ type: "image/png", size: 0 }).valid, false);
  assert.equal(validateMediaFile({ type: "image/png", size: 8 * 1024 * 1024 + 1 }).valid, false);
  assert.equal(validateMediaFile(null).valid, false);
});
