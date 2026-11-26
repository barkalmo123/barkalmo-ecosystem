import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { once } from "node:events";
import { restoreBackup } from "../scripts/restore-from-backup.js";

const DEFAULT_CHUNK_BYTES = 8 * 1024 * 1024;
const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
const safeBucket = value => /^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/.test(value);
const objectPath = value => value.split("/").map(encodeURIComponent).join("/");

function emptyOrMissing(dir) {
  return !fs.existsSync(dir) || (fs.statSync(dir).isDirectory() && fs.readdirSync(dir).length === 0);
}

export class SupabaseBackupStore {
  constructor(config, { fetchImpl = globalThis.fetch, chunkBytes = DEFAULT_CHUNK_BYTES } = {}) {
    this.url = String(config.url || "").replace(/\/+$/, "");
    this.key = config.serviceRoleKey || "";
    this.bucket = config.bucket || "barkalmo-db-backups";
    this.chunkBytes = chunkBytes;
    this.fetch = fetchImpl;
    this.lastSuccess = null;
    this.lastError = null;
    if (!this.url || !this.key) throw new Error("Supabase backup URL and service-role key are both required");
    if (!/^https:\/\//.test(this.url)) throw new Error("SUPABASE_URL must use HTTPS");
    if (!safeBucket(this.bucket)) throw new Error("SUPABASE_BACKUP_BUCKET is invalid");
    if (typeof this.fetch !== "function") throw new Error("This Node runtime does not provide fetch");
  }

  async request(method, key, options = {}) {
    const url = `${this.url}/storage/v1/object/${options.authenticated ? "authenticated/" : ""}${this.bucket}/${objectPath(key)}`;
    const headers = {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      ...(options.contentType ? { "Content-Type": options.contentType } : {}),
      ...(options.upsert ? { "x-upsert": "true" } : {})
    };
    const response = await this.fetch(url, { method, headers, body: options.body });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      const error = new Error(`Supabase Storage ${method} failed (${response.status}): ${detail || response.statusText}`);
      error.status = response.status;
      error.notFound = response.status === 404 || /not found/i.test(detail);
      throw error;
    }
    return response;
  }

  async getObject(key) {
    const response = await this.request("GET", key, { authenticated: true });
    return Buffer.from(await response.arrayBuffer());
  }

  async uploadObject(key, body, contentType) {
    await this.request("POST", key, { body, contentType, upsert: true });
  }

  async uploadSnapshot(engine) {
    const snapshot = engine.snapshot();
    const archive = engine.snapshotArchive(snapshot.id);
    const parts = [];
    let pending = [], pendingBytes = 0, totalBytes = 0;

    const uploadPart = async buffer => {
      const number = parts.length + 1;
      const name = `${snapshot.id}/part-${String(number).padStart(5, "0")}.bin`;
      const digest = sha256(buffer);
      await this.uploadObject(name, buffer, "application/octet-stream");
      parts.push({ name, bytes: buffer.length, sha256: digest });
      totalBytes += buffer.length;
    };

    for await (const chunk of archive.chunks()) {
      let offset = 0;
      while (offset < chunk.length) {
        const take = Math.min(this.chunkBytes - pendingBytes, chunk.length - offset);
        pending.push(chunk.subarray(offset, offset + take));
        pendingBytes += take;
        offset += take;
        if (pendingBytes === this.chunkBytes) {
          await uploadPart(Buffer.concat(pending, pendingBytes));
          pending = []; pendingBytes = 0;
        }
      }
    }
    if (pendingBytes) await uploadPart(Buffer.concat(pending, pendingBytes));
    if (totalBytes !== archive.size) throw new Error(`Backup archive size mismatch (${totalBytes} != ${archive.size})`);

    const manifest = {
      format: "barkalmo-supabase-backup-1",
      snapshotId: snapshot.id,
      lsn: snapshot.lsn,
      createdAt: snapshot.ts,
      archiveBytes: totalBytes,
      partCount: parts.length,
      parts
    };
    const manifestKey = `${snapshot.id}/manifest.json`;
    await this.uploadObject(manifestKey, Buffer.from(JSON.stringify(manifest)), "application/json");
    // Publish the pointer last. A restart can never select an incomplete backup.
    await this.uploadObject("latest.json", Buffer.from(JSON.stringify({
      format: "barkalmo-backup-pointer-1",
      manifestKey,
      snapshotId: snapshot.id,
      lsn: snapshot.lsn,
      createdAt: snapshot.ts
    })), "application/json");

    this.lastSuccess = { snapshotId: snapshot.id, lsn: snapshot.lsn, bytes: totalBytes, parts: parts.length, createdAt: snapshot.ts };
    this.lastError = null;
    return this.lastSuccess;
  }

  async latestManifest() {
    let pointer;
    try { pointer = JSON.parse((await this.getObject("latest.json")).toString("utf8")); }
    catch (error) { if (error.notFound || error.status === 404) return null; throw error; }
    if (pointer.format !== "barkalmo-backup-pointer-1" || typeof pointer.manifestKey !== "string" || !/^snap-\d{12}\/manifest\.json$/.test(pointer.manifestKey)) {
      throw new Error("Supabase latest backup pointer is invalid");
    }
    const manifest = JSON.parse((await this.getObject(pointer.manifestKey)).toString("utf8"));
    if (manifest.format !== "barkalmo-supabase-backup-1" || manifest.snapshotId !== pointer.snapshotId || !Array.isArray(manifest.parts) || !manifest.parts.length) {
      throw new Error("Supabase backup manifest is invalid");
    }
    return manifest;
  }

  async status() {
    try {
      const latest = await this.latestManifest();
      return { configured: true, provider: "Supabase Storage", bucket: this.bucket, latest, lastSuccess: this.lastSuccess, lastError: this.lastError };
    } catch (error) {
      return { configured: true, provider: "Supabase Storage", bucket: this.bucket, latest: null, lastSuccess: this.lastSuccess, lastError: error.message };
    }
  }
}

export async function restoreLatestBackup(config, dataDir, {
  fetchImpl = globalThis.fetch,
  restoreBackupFn = restoreBackup
} = {}) {
  if (!config?.url || !config?.serviceRoleKey) return { restored: false, reason: "cloud_backup_not_configured" };
  if (!emptyOrMissing(dataDir)) return { restored: false, reason: "local_data_directory_not_empty" };

  const store = new SupabaseBackupStore(config, { fetchImpl });
  const manifest = await store.latestManifest();
  if (!manifest) return { restored: false, reason: "no_cloud_backup" };

  const temp = path.join(os.tmpdir(), `barkalmo-cloud-restore-${process.pid}-${Date.now()}.tar`);
  const output = fs.createWriteStream(temp, { mode: 0o600 });
  let bytes = 0;
  try {
    for (const part of manifest.parts) {
      if (!part || typeof part.name !== "string" || !part.name.startsWith(`${manifest.snapshotId}/part-`) || !Number.isInteger(part.bytes) || part.bytes < 1 || !/^[a-f0-9]{64}$/.test(part.sha256)) {
        throw new Error("Cloud backup contains an invalid part descriptor");
      }
      const body = await store.getObject(part.name);
      if (body.length !== part.bytes || sha256(body) !== part.sha256) throw new Error(`Cloud backup part failed SHA-256 verification: ${part.name}`);
      bytes += body.length;
      if (!output.write(body)) await once(output, "drain");
    }
    if (bytes !== manifest.archiveBytes) throw new Error("Cloud backup archive length does not match its manifest");
    output.end();
    await once(output, "finish");
    const result = await restoreBackupFn({ backup: temp, to: dataDir });
    return { restored: true, provider: "Supabase Storage", snapshotId: manifest.snapshotId, lsn: manifest.lsn, bytes, result };
  } finally {
    output.destroy();
    try { fs.rmSync(temp, { force: true }); } catch { /* best-effort temp cleanup */ }
  }
}
