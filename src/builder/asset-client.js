const API_ROOT = "/api/v1/builder";

function requireApi(api) {
  if (!api || typeof api.request !== "function") {
    throw new TypeError("An authenticated Barkalmo API client is required.");
  }
}

function safePreviewUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Preview URL must use HTTPS.");
  return url.href;
}

export function createWebsiteAssetClient({ api, fetchImpl = fetch } = {}) {
  requireApi(api);
  if (typeof fetchImpl !== "function") throw new TypeError("fetch implementation is required.");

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
      const uploadResponse = await fetchImpl(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
        credentials: "omit",
        redirect: "error"
      });
      if (!uploadResponse.ok) {
        const error = new Error(`File upload failed with status ${uploadResponse.status}.`);
        error.status = uploadResponse.status;
        throw error;
      }
      if (typeof onProgress === "function") onProgress({ loaded: file.size, total: file.size, percent: 100 });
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
