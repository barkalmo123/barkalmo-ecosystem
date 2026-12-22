import test from "node:test";
import assert from "node:assert/strict";
import { createS3CompatibleWebsiteAssetStorage } from "../src/builder/s3-compatible-asset-storage.js";

function setup() {
  const sent = [];
  class PutObjectCommand { constructor(input) { this.input = input; } }
  class HeadObjectCommand { constructor(input) { this.input = input; } }
  class DeleteObjectCommand { constructor(input) { this.input = input; } }
  class GetObjectCommand { constructor(input) { this.input = input; } }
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
    commands: { PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, GetObjectCommand },
    getSignedUrl: async (_client, command, options) => {
      sent.push({ signed: command, options });
      return "https://storage.example.test/upload?signature=abc"
    }
  });
  return { storage, sent, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, GetObjectCommand };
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

test("preview URL signs a private GET with inline response headers", async () => {
  const { storage, sent, GetObjectCommand } = setup();
  const preview = await storage.createReadUrl({
    objectKey: "website-assets/a/p/id",
    fileName: "logo.png",
    contentType: "image/png",
    expiresInSeconds: 120
  });
  assert.match(preview.url, /^https:/);
  const get = sent.find(item => item.signed)?.signed;
  assert.equal(get instanceof GetObjectCommand, true);
  assert.equal(get.input.ResponseContentType, "image/png");
  assert.equal(get.input.ResponseContentDisposition, 'inline; filename="logo.png"');
  assert.equal(get.input.ResponseCacheControl, "private, no-store");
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
    commands: { PutObjectCommand: class {}, HeadObjectCommand: class {}, DeleteObjectCommand: class {}, GetObjectCommand: class {} },
    getSignedUrl: async () => "http://storage.example.test/upload"
  });
  await assert.rejects(unsafe.createUploadUrl({ objectKey: "website-assets/a/p/id", contentType: "image/png", maxBytes: 1 }), /HTTPS/);
});

test("Community private files can be stored and receive short-lived attachment-only URLs", async () => {
  const { storage, sent, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = setup();
  const bytes = new Uint8Array([1,2,3]);
  await storage.putPrivateObject({ objectKey: "community-files/groups/9/file-1", bytes, contentType: "application/pdf" });
  const put = sent.find(item => item instanceof PutObjectCommand);
  assert.equal(put.input.Bucket, "private-assets");
  assert.equal(put.input.Key, "community-files/groups/9/file-1");
  assert.equal(put.input.ContentLength, 3);
  const link = await storage.createDownloadUrl({ objectKey: "community-files/groups/9/file-1", fileName: "report.pdf", contentType: "application/pdf" });
  assert.match(link.url, /^https:/);
  const get = sent.find(item => item.signed)?.signed;
  assert.equal(get instanceof GetObjectCommand, true);
  assert.equal(get.input.ResponseContentDisposition, 'attachment; filename="report.pdf"');
  assert.equal(get.input.ResponseCacheControl, "private, no-store");
  await storage.deletePrivateObject({ objectKey: "community-files/groups/9/file-1" });
  assert.equal(sent.at(-1) instanceof DeleteObjectCommand, true);
});

test("Community private storage rejects unsafe keys and active content inline previews", async () => {
  const { storage } = setup();
  await assert.rejects(storage.putPrivateObject({ objectKey: "../community-files/evil", bytes: new Uint8Array([1]), contentType: "application/pdf" }), /server-generated/);
  await assert.rejects(storage.createDownloadUrl({ objectKey: "community-files/groups/9/file-1", fileName: "report.pdf", contentType: "application/pdf", inline: true }), /safe media/);
});

test("analytics submissions use a separate private object prefix for upload, scanning and review downloads",async()=>{const {storage,sent,PutObjectCommand,GetObjectCommand}=setup();const upload=await storage.createUploadUrl({objectKey:"analytics-submissions/business-commerce/123",contentType:"application/pdf",maxBytes:123,expiresInSeconds:300});assert.match(upload.url,/^https:/);const put=sent.find(item=>item.signed)?.signed;assert.equal(put.input.Key,"analytics-submissions/business-commerce/123");assert.equal(put.input.Metadata["barkalmo-upload-policy"],"analytics-submission-v1");const preview=await storage.createReadUrl({objectKey:"analytics-submissions/business-commerce/123",fileName:"analysis.pdf",contentType:"application/pdf",expiresInSeconds:120});assert.match(preview.url,/^https:/);const link=await storage.createDownloadUrl({objectKey:"analytics-submissions/business-commerce/123",fileName:"analysis.pdf",contentType:"application/pdf"});assert.match(link.url,/^https:/);await storage.putPrivateObject({objectKey:"analytics-submissions/business-commerce/123",bytes:new Uint8Array([1,2]),contentType:"application/pdf"});const saved=sent.find(item=>item instanceof PutObjectCommand);assert.equal(saved.input.Metadata["barkalmo-file-policy"],"analytics-submission-v1");assert.ok(sent.some(item=>item.signed?.input instanceof GetObjectCommand));});
