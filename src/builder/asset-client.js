const API_ROOT = "/api/v1/builder";

function requireApi(api) {
  if (!api || typeof api.request !== "function") {
    throw new TypeError("An authenticated Barkalmo API client is required.");
  }
}

function uploadWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url, true);
    request.withCredentials = false;
    request.setRequestHeader("Content-Type", file.type);
    request.upload.addEventListener("progress", event => {
      if (event.lengthComputable && typeof onProgress === "function") {
        onProgress({
          loaded: event.loaded,
          total: event.total,
          percent: Math.round((event.loaded / event.total) * 100)
        });
      }
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) resolve({ ok: true, status: request.status });
      else {
        const error = new Error(`File upload failed with status ${request.status}.`);
        error.status = request.status;
        reject(error);
      }
    });
    request.addEventListener("error", () => reject(new Error("File upload could not reach private storage.")));
    request.addEventListener("abort", () => reject(new Error("File upload was cancelled.")));
    request.send(file);
  });
}

function safePreviewUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Preview URL must use HTTPS.");
  return url.href;
}

export function createWebsiteAssetClient({ api, uploadImpl = uploadWithProgress } = {}) {
  requireApi(api);
  if (typeof uploadImpl !== "function") throw new TypeError("upload implementation is required.");

  return Object.freeze({
    async list(projectId, { limit = 50 } = {}) {
      if (typeof projectId !== "string" || !projectId.trim()) throw new TypeError("projectId is required.");
      const query = new URLSearchParams({ limit: String(limit) });
      const response = await api.request(`${API_ROOT}/projects/${encodeURIComponent(projectId)}/assets?${query}`);
      return Array.isArray(response?.data) ? response.data : [];
    },

    async upload(projectId, file, { onProgress } = {}) {
      if (typeof projectId !== "string" || !projectId.trim()) throw new TypeError("projectId is required.");
      if (!file || typeof file.name !== "string" || typeof file.type !== "string" ||
          !Number.isFinite(file.size) || file.size <= 0) {
        throw new TypeError("A valid file is required.");
      }
      const intent = await api.request(`${API_ROOT}/projects/${encodeURIComponent(projectId)}/assets`, {
        method: "POST",
        body: { fileName: file.name, contentType: file.type, sizeBytes: file.size }
      });
      const uploadUrl = safePreviewUrl(intent?.data?.uploadUrl);
      if (!intent?.data?.asset?.assetId) throw new Error("Upload intent did not include an asset identifier.");
      const uploadResponse = await uploadImpl(uploadUrl, file, onProgress);
      if (!uploadResponse.ok) {
        const error = new Error(`File upload failed with status ${uploadResponse.status}.`);
        error.status = uploadResponse.status;
        throw error;
      }
      const completed = await api.request(`${API_ROOT}/assets/${encodeURIComponent(intent.data.asset.assetId)}/complete`, {
        method: "POST"
      });
      return completed?.data ?? null;
    },

    async preview(assetId) {
      if (typeof assetId !== "string" || !assetId.trim()) throw new TypeError("assetId is required.");
      const result = await api.request(`${API_ROOT}/assets/${encodeURIComponent(assetId)}/preview`);
      return { ...result.data, url: safePreviewUrl(result?.data?.url) };
    },

    async remove(assetId) {
      if (typeof assetId !== "string" || !assetId.trim()) throw new TypeError("assetId is required.");
      const result = await api.request(`${API_ROOT}/assets/${encodeURIComponent(assetId)}`, { method: "DELETE" });
      return result?.data?.deleted === true;
    }
  });
}
