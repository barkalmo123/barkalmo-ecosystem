const DEFAULT_ENDPOINT = "https://api.usebouncer.dev";
const MAX_FILE_BYTES = 8 * 1024 * 1024;

function parseJson(response, label) {
  return response.json().catch(() => { throw new Error(label + " returned invalid JSON."); });
}

export function createBouncerWebsiteAssetScanner({
  endpoint = DEFAULT_ENDPOINT,
  apiKey,
  objectStorage,
  fetchImpl = fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
} = {}) {
  if (typeof apiKey !== "string" || !apiKey.startsWith("bnc_live_")) {
    throw new Error("A valid Bouncer API key is required.");
  }
  const base = new URL(endpoint);
  if (base.protocol !== "https:" || base.hostname !== "api.usebouncer.dev") {
    throw new Error("Bouncer scanner endpoint must be https://api.usebouncer.dev.");
  }
  const headers = { "X-API-Key": apiKey, "Accept": "application/json" };
  const request = (path, options = {}) => fetchImpl(new URL(path, base), {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
    signal: AbortSignal.timeout(25_000)
  });

  return Object.freeze({
    async scan({ objectKey, contentType, sizeBytes, bytes: suppliedBytes }) {
      if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_BYTES) {
        throw new Error("Uploaded media exceeds the configured 8 MiB scan limit.");
      }
      let bytes;
      if (suppliedBytes !== undefined && suppliedBytes !== null) {
        if (!(suppliedBytes instanceof Uint8Array) && !(suppliedBytes instanceof ArrayBuffer)) {
          throw new TypeError("Scanner input bytes must be a Uint8Array or ArrayBuffer.");
        }
        bytes = suppliedBytes instanceof ArrayBuffer ? new Uint8Array(suppliedBytes) : suppliedBytes;
      } else {
        if (!objectStorage || typeof objectStorage.createReadUrl !== "function" || typeof objectKey !== "string" || !objectKey) {
          throw new TypeError("Private object storage or direct upload bytes are required for malware scanning.");
        }
        const signed = await objectStorage.createReadUrl({
          objectKey,
          fileName: "website-media-upload",
          contentType,
          expiresInSeconds: 300
        });
        const source = await fetchImpl(signed.url, {
          method: "GET",
          signal: AbortSignal.timeout(25_000)
        });
        if (!source.ok) throw new Error("Private media could not be retrieved for scanning.");
        bytes = new Uint8Array(await source.arrayBuffer());
      }
      if (bytes.byteLength !== sizeBytes || bytes.byteLength > MAX_FILE_BYTES) {
        throw new Error("Uploaded media size did not match its recorded size.");
      }

      const createResponse = await request("/v2/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file_name: "website-media-upload", mime_type: contentType })
      });
      if (!createResponse.ok) throw new Error("Bouncer could not create a malware scan (HTTP " + createResponse.status + ").");
      const created = await parseJson(createResponse, "Bouncer create scan");
      const scanId = created?.data?.scan_id;
      const upload = created?.data?.upload;
      if (typeof scanId !== "string" || typeof upload?.url !== "string" ||
          !upload.fields || typeof upload.fields !== "object" || Array.isArray(upload.fields)) {
        throw new Error("Bouncer returned an incomplete upload instruction.");
      }
      const uploadUrl = new URL(upload.url);
      if (uploadUrl.protocol !== "https:") throw new Error("Bouncer upload target must use HTTPS.");
      const form = new FormData();
      for (const [key, value] of Object.entries(upload.fields)) {
        if (typeof value !== "string") throw new Error("Bouncer returned an invalid upload field.");
        form.append(key, value);
      }
      form.append("file", new Blob([bytes], { type: contentType }), "website-media-upload");
      const uploaded = await fetchImpl(uploadUrl, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(25_000)
      });
      if (!uploaded.ok) throw new Error("Bouncer rejected the file upload (HTTP " + uploaded.status + ").");

      for (let attempt = 0; attempt < 11; attempt += 1) {
        if (attempt) await sleep(2000);
        const resultResponse = await request("/v2/scan/" + encodeURIComponent(scanId));
        if (!resultResponse.ok) throw new Error("Bouncer scan status request failed (HTTP " + resultResponse.status + ").");
        const result = await parseJson(resultResponse, "Bouncer scan result");
        const data = result?.data;
        if (data?.status === "failed") throw new Error("Bouncer malware scan failed.");
        if (data?.status === "completed") {
          if (!["clean", "suspicious", "malicious"].includes(data.verdict)) {
            throw new Error("Bouncer returned an unknown malware verdict.");
          }
          return {
            clean: data.verdict === "clean",
            reason: data.verdict === "clean" ? "Bouncer scan clean." : "Bouncer verdict: " + data.verdict + "."
          };
        }
      }
      throw new Error("Bouncer scan did not finish before the scanning deadline.");
    }
  });
}
