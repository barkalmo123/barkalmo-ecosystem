import test from "node:test";
import assert from "node:assert/strict";
import { createS3CompatibleWebsiteAssetStorage } from "../src/builder/s3-compatible-asset-storage.js";

function setup() {
  const sent = [];
  class PutObjectCommand { constructor(input) { this.input = input; } }
  class HeadObjectCommand { constructor(input) { this.input = input; } }
  class DeleteObjectCommand { constructor(input) { this.input = input; } }
  const client = {
    async send(command) {
      sent.push(command);
      if (command instanceof HeadObjectCommand) return { ContentLength: 123, ContentType: "image/png", ChecksumSHA256: "sha256:value" };
      return {};
    }
  };
  const storage = createS3CompatibleWebsiteAssetStorage({
    client,
    bucket: "private-assets",
    commands: { PutObjectCommand, HeadObjectCommand, DeleteObjectCommand },
    getSignedUrl: async (_client, command, options) => {
      sent.push({ signed: command, options });
      return "https://storage.example.test/upload?signature=abc"
    }
  });
  return { storage, sent, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand };
}

test("signed upload is bound to a private bucket, exact key, content type and size", async () => {
  const { storage, sent } = setup();
  const result = await storage.createUploadUrl({
    objectKey: "website-assets/account/project/asset-123456",
    contentType: "image/png",
    maxBytes: 123,
    expiresInSeconds: 300
  });
  assert.match(result.url, /^https:/);
  const put = sent.find(item => item.signed)?.signed;
  assert.equal(put.input.Bucket, "private-assets");
  assert.equal(put.input.ContentType, "image/png");
  assert.equal(put.input.ContentLength, 123);
  assert.equal(sent.find(item => item.options)?.options.expiresIn, 300);
});

test("storage metadata is read from the object provider and delete targets the configured bucket", async () => {
  const { storage, sent } = setup();
  const meta = await storage.headObject({ objectKey: "website-assets/a/p/id" });
  assert.equal(meta.contentLength, 123);
  assert.equal(meta.contentType, "image/png");
  await storage.deleteObject({ objectKey: "website-assets/a/p/id" });
  const deletion = sent.at(-1);
  assert.equal(deletion.input.Bucket, "private-assets");
  assert.equal(deletion.input.Key, "website-assets/a/p/id");
});

test("rejects unsafe keys and non-HTTPS presigned URLs", async () => {
  const { storage } = setup();
  await assert.rejects(storage.createUploadUrl({ objectKey: "../other", contentType: "image/png", maxBytes: 1 }), /server-generated/);
  const unsafe = createS3CompatibleWebsiteAssetStorage({
    client: { send: async () => ({}) },
    bucket: "private-assets",
    commands: { PutObjectCommand: class {}, HeadObjectCommand: class {}, DeleteObjectCommand: class {} },
    getSignedUrl: async () => "http://storage.example.test/upload"
  });
  await assert.rejects(unsafe.createUploadUrl({ objectKey: "website-assets/a/p/id", contentType: "image/png", maxBytes: 1 }), /HTTPS/);
});
