const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export function validateMediaFile(file) {
  if (!file || !ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { valid: false, reason: "Choose a JPEG, PNG, WebP, GIF or AVIF image." };
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return { valid: false, reason: "Image size must be between 1 byte and 8 MiB." };
  }
  return { valid: true };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(new Error("The selected image could not be read.")));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}


const MEDIA_DB = "barkalmo-builder-media";
function openMediaDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("assets", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function mediaStore(mode, action) {
  const db = await openMediaDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("assets", mode);
      const request = action(tx.objectStore("assets"));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(new Error("The selected media could not be read.")));
    reader.readAsDataURL(blob);
  });
}

export function mountLocalMediaLibrary({ root, assets, onInsert, cloudClient, projectId }) {
  if (!root || !Array.isArray(assets) || typeof onInsert !== "function") {
    throw new TypeError("Media library requires a root, asset list and insert callback.");
  }

  const panel = root.querySelector("#media-library-panel");
  const openButton = root.querySelector("#open-media-library");
  const closeButton = root.querySelector("#close-media-library");
  const fileInput = root.querySelector("#media-file-input");
  const list = root.querySelector("#media-library-list");
  const status = root.querySelector("#media-library-status");
  if (!panel || !openButton || !closeButton || !fileInput || !list || !status) {
    throw new Error("Media library UI elements are missing.");
  }

  function renderAssets() {
    list.replaceChildren();
    if (!assets.length) {
      const empty = document.createElement("p");
      empty.className = "media-empty";
      empty.textContent = "No images in this website media library yet.";
      list.append(empty);
      return;
    }

    for (const asset of assets) {
      const card = document.createElement("article");
      card.className = "media-card";
      const image = document.createElement("img");
      image.src = asset.previewUrl || "";
      image.alt = asset.name;
      if (asset.status && asset.status !== "ready") image.alt += ` (scan: ${asset.status})`;
      image.loading = "lazy";
      const details = document.createElement("div");
      details.className = "media-card-details";
      const name = document.createElement("strong");
      name.textContent = asset.name;
      const size = document.createElement("span");
      size.textContent = formatBytes(asset.size) + (asset.persistent ? " · saved on this device" : "");
      const actions = document.createElement("div");
      actions.className = "media-card-actions";
      const insert = document.createElement("button");
      insert.type = "button";
      insert.textContent = asset.status && asset.status !== "ready" ? "Awaiting scan" : "Insert into page";
      insert.disabled = Boolean(asset.status && asset.status !== "ready") || (Boolean(asset.assetId) && !asset.previewUrl);
      insert.addEventListener("click", async () => {
        insert.disabled = true;
        status.textContent = "Preparing image for your page…";
        try {
          let dataUrl;
          if (asset.blob || asset.file) {
            dataUrl = await readBlobAsDataUrl(asset.blob || asset.file);
          } else if (cloudClient && asset.assetId) {
            const preview = await cloudClient.preview(asset.assetId);
            const response = await fetch(preview.url, { credentials: "omit", redirect: "error" });
            if (!response.ok) throw new Error("The approved image preview could not be loaded.");
            dataUrl = await readBlobAsDataUrl(await response.blob());
          } else {
            throw new Error("This media item is not available for insertion.");
          }
          await onInsert({ name: asset.name, dataUrl });
          status.textContent = "Image inserted into this page. Save the website draft to keep the edit.";
        } catch (error) {
          status.textContent = error.message || "Could not insert this image.";
        } finally {
          insert.disabled = false;
        }
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "media-remove";
      remove.textContent = "Remove";
      remove.addEventListener("click", async () => {
        remove.disabled = true;
        try {
          if (cloudClient && asset.assetId) {
            await cloudClient.remove(asset.assetId);
          } else {
            await mediaStore("readwrite", store => store.delete(asset.id));
            URL.revokeObjectURL(asset.previewUrl);
          }
          assets.splice(assets.indexOf(asset), 1);
          renderAssets();
          status.textContent = cloudClient ? "Cloud asset deleted." : "Image removed from this session's media library.";
        } catch (error) {
          status.textContent = error.message || "Could not remove this image.";
          remove.disabled = false;
        }
      });
      actions.append(insert, remove);
      details.append(name, size, actions);
      card.append(image, details);
      list.append(card);
    }
  }

  openButton.addEventListener("click", () => {
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  closeButton.addEventListener("click", () => { panel.hidden = true; });
  fileInput.addEventListener("change", async () => {
    const selected = Array.from(fileInput.files ?? []);
    fileInput.value = "";
    let added = 0;
    for (const file of selected) {
      const validation = validateMediaFile(file);
      if (!validation.valid) {
        status.textContent = validation.reason;
        continue;
      }
      if (cloudClient) {
        if (typeof projectId !== "string" || !projectId.trim()) {
          status.textContent = "Save this website as a cloud project before uploading media.";
          continue;
        }
        try {
          status.textContent = `Uploading ${file.name}: 0%`;
          await cloudClient.upload(projectId, file, progress => {
            status.textContent = `Uploading ${file.name}: ${progress.percent}%`;
          });
          added += 1;
        } catch (error) {
          status.textContent = error.message || `Could not upload ${file.name}.`;
        }
      } else {
        if (assets.some(asset => asset.name === file.name && asset.size === file.size)) continue;
        const asset = {
          id: `local-${crypto.randomUUID()}`,
          name: file.name,
          size: file.size,
          type: file.type,
          blob: file,
          previewUrl: URL.createObjectURL(file),
          persistent: true,
          createdAt: new Date().toISOString()
        };
        try {
          await mediaStore("readwrite", store => store.put({
            id: asset.id, name: asset.name, size: asset.size, type: asset.type,
            blob: asset.blob, createdAt: asset.createdAt
          }));
          assets.push(asset);
          added += 1;
        } catch (error) {
          URL.revokeObjectURL(asset.previewUrl);
          status.textContent = error.name === "QuotaExceededError"
            ? "This device is low on browser storage. Remove unused images or choose a smaller file."
            : "Could not save this image on this device.";
        }
      }
    }
    if (cloudClient) await loadCloudAssets();
    else renderAssets();
    if (added) status.textContent = cloudClient
      ? `${added} image${added === 1 ? "" : "s"} uploaded. Files are being checked before they can be previewed.`
      : `${added} image${added === 1 ? "" : "s"} added. These are local session assets, not cloud uploads.`;
  });

  async function loadCloudAssets() {
    try {
      const records = await cloudClient.list(projectId);
      assets.splice(0, assets.length);
      for (const record of records) {
        const asset = {
          assetId: record.assetId,
          name: record.fileName,
          size: record.sizeBytes,
          status: record.status,
          previewUrl: null
        };
        if (record.status === "ready") {
          try {
            asset.previewUrl = (await cloudClient.preview(record.assetId)).url;
          } catch {
            asset.previewUrl = "";
          }
        }
        assets.push(asset);
      }
      renderAssets();
    } catch (error) {
      status.textContent = error.message || "Cloud media could not be loaded.";
    }
  }

  renderAssets();
  if (cloudClient && projectId) void loadCloudAssets();
  else if (cloudClient) status.textContent = "Save or open a cloud project to use its private media library.";
  else {
    void mediaStore("readonly", store => store.getAll()).then(records => {
      for (const record of records || []) {
        if (assets.some(asset => asset.id === record.id)) continue;
        assets.push({
          id: record.id, name: record.name, size: record.size, type: record.type,
          blob: record.blob, previewUrl: URL.createObjectURL(record.blob),
          persistent: true, createdAt: record.createdAt
        });
      }
      renderAssets();
      status.textContent = "Images are saved in this browser and can be reused across pages on this device. Cloud media storage is not enabled yet.";
    }).catch(() => {
      status.textContent = "Persistent media storage is unavailable. Images added now may not survive browser cleanup.";
    });
  }
  return Object.freeze({ render: renderAssets, refresh: loadCloudAssets });
}
