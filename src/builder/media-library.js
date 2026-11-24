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

export function mountLocalMediaLibrary({ root, assets, onInsert }) {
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
      empty.textContent = "No images added in this session yet.";
      list.append(empty);
      return;
    }

    for (const asset of assets) {
      const card = document.createElement("article");
      card.className = "media-card";
      const image = document.createElement("img");
      image.src = asset.previewUrl;
      image.alt = asset.name;
      image.loading = "lazy";
      const details = document.createElement("div");
      details.className = "media-card-details";
      const name = document.createElement("strong");
      name.textContent = asset.name;
      const size = document.createElement("span");
      size.textContent = formatBytes(asset.size);
      const actions = document.createElement("div");
      actions.className = "media-card-actions";
      const insert = document.createElement("button");
      insert.type = "button";
      insert.textContent = "Insert into page";
      insert.addEventListener("click", async () => {
        insert.disabled = true;
        status.textContent = "Preparing image for your page…";
        try {
          const dataUrl = await readAsDataUrl(asset.file);
          await onInsert({ name: asset.name, dataUrl });
          status.textContent = "Image inserted into your website HTML. Save or export your draft to keep it.";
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
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(asset.previewUrl);
        assets.splice(assets.indexOf(asset), 1);
        renderAssets();
        status.textContent = "Image removed from this session's media library.";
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
  fileInput.addEventListener("change", () => {
    const selected = Array.from(fileInput.files ?? []);
    let added = 0;
    for (const file of selected) {
      const validation = validateMediaFile(file);
      if (!validation.valid) {
        status.textContent = validation.reason;
        continue;
      }
      if (assets.some(asset => asset.name === file.name && asset.size === file.size)) continue;
      assets.push({
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        size: file.size,
        file,
        previewUrl: URL.createObjectURL(file)
      });
      added += 1;
    }
    fileInput.value = "";
    renderAssets();
    if (added) status.textContent = `${added} image${added === 1 ? "" : "s"} added. These are local session assets, not cloud uploads.`;
  });
  renderAssets();
  return Object.freeze({ render: renderAssets });
}
