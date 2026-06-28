const cfg = window.UPLOADER_CONFIG || {};

const accent = cfg.accentColor || "#A7CE94";

document.documentElement.style.setProperty("--accent", accent);
document.documentElement.style.setProperty("--bg", cfg.backgroundColor || "#0c0f14");

const el = (id) => document.getElementById(id);

const uploaderView = el("uploaderView");
const successView = el("successView");
const eventTitle = el("eventTitle");
const welcomeTitle = el("welcomeTitle");
const welcomeText = el("welcomeText");
const successTitle = el("successTitle");
const successText = el("successText");

const fileInput = el("fileInput");
const selectBtn = el("selectBtn");
const uploadBtn = el("uploadBtn");
const clearBtn = el("clearBtn");
const dropzone = el("dropzone");
const selectedInfo = el("selectedInfo");
const fileList = el("fileList");
const progressWrap = el("progressWrap");
const progressBar = el("progressBar");
const progressText = el("progressText");
const statusEl = el("status");

eventTitle.textContent = cfg.eventTitle || "Enlace Lara & Jose 3/7/2026";
welcomeTitle.textContent = cfg.welcomeTitle || "Comparte tus fotos";
welcomeText.textContent = cfg.welcomeText || "Tus fotos ayudarán a crear recuerdos inolvidables.";
successTitle.textContent = cfg.successTitle || "¡Gracias por compartir tus recuerdos!";
successText.textContent = cfg.successText || "Tus fotos se han subido correctamente.";

let selectedFiles = [];

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

function safeName(name) {
  return name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function uuid() {
  if (crypto?.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
    const v = c === "x" ? r : (r & 3) | 8;
    return v.toString(16);
  });
}

function fileKey(file) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function setStatus(message, kind = "") {
  statusEl.textContent = message || "";
  statusEl.className = kind ? `status ${kind}` : "status";
}

function updateButtons() {
  const hasFiles = selectedFiles.length > 0;
  uploadBtn.disabled = !hasFiles;
  clearBtn.disabled = !hasFiles;
  selectedInfo.classList.toggle("hidden", !hasFiles);
  selectedInfo.textContent = hasFiles
    ? `${selectedFiles.length} foto${selectedFiles.length === 1 ? "" : "s"} seleccionada${selectedFiles.length === 1 ? "" : "s"}`
    : "";
}

function renderFileList() {
  fileList.innerHTML = "";

  for (const file of selectedFiles) {
    const item = document.createElement("div");
    item.className = "file-item";

    const thumb = document.createElement("img");
    thumb.className = "file-thumb";
    thumb.alt = file.name;
    thumb.src = file.previewUrl;

    const meta = document.createElement("div");
    meta.className = "file-meta";
    meta.innerHTML = `
      <div class="file-name">${file.name}</div>
      <div class="file-size">${humanSize(file.file.size)}</div>
    `;

    const remove = document.createElement("button");
    remove.className = "file-remove";
    remove.type = "button";
    remove.textContent = "×";
    remove.title = "Eliminar";
    remove.addEventListener("click", () => {
      URL.revokeObjectURL(file.previewUrl);
      selectedFiles = selectedFiles.filter(x => x.id !== file.id);
      renderAll();
    });

    item.appendChild(thumb);
    item.appendChild(meta);
    item.appendChild(remove);

    fileList.appendChild(item);
  }
}

function renderAll() {
  renderFileList();
  updateButtons();
  setStatus("");
  progressWrap.classList.add("hidden");
  progressBar.style.width = "0%";
  progressText.textContent = "0 / 0";
}

function addFiles(fileListInput) {
  const incoming = Array.from(fileListInput || []).filter(f => f.type.startsWith("image/"));
  const existing = new Set(selectedFiles.map(f => fileKey(f.file)));

  for (const file of incoming) {
    const key = fileKey(file);
    if (existing.has(key)) continue;

    selectedFiles.push({
      id: uuid(),
      file,
      previewUrl: URL.createObjectURL(file)
    });
    existing.add(key);
  }

  renderAll();
}

selectBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", (e) => {
  addFiles(e.target.files);
  fileInput.value = "";
});

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});

clearBtn.addEventListener("click", () => {
  selectedFiles.forEach(f => URL.revokeObjectURL(f.previewUrl));
  selectedFiles = [];
  fileInput.value = "";
  renderAll();
});

function buildBlobUrl(blobName) {
  const sas = (cfg.sasToken || "").startsWith("?") ? cfg.sasToken : `?${cfg.sasToken}`;
  return `https://${cfg.storageAccount}.blob.core.windows.net/${cfg.container}/${encodeURIComponent(blobName)}${sas}`;
}

function uploadFile(file) {
  return new Promise((resolve, reject) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const blobName = `${stamp}_${uuid()}_${safeName(file.name)}`;
    const url = buildBlobUrl(blobName);

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("x-ms-blob-type", "BlockBlob");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(blobName);
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Error de red"));
    xhr.send(file);
  });
}

async function uploadWithConcurrency(files, concurrency) {
  const totalBytes = files.reduce((sum, f) => sum + f.file.size, 0);
  let loadedByFile = new Map();
  let doneCount = 0;
  const inFlight = new Set();

  const updateProgress = () => {
    const loadedBytes = Array.from(loadedByFile.values()).reduce((sum, n) => sum + n, 0);
    const percent = totalBytes > 0 ? Math.round((loadedBytes / totalBytes) * 100) : 0;
    progressBar.style.width = `${percent}%`;
    progressText.textContent = `${doneCount} / ${files.length}`;
  };

  const uploadOne = (entry) => new Promise((resolve, reject) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const blobName = `${stamp}_${uuid()}_${safeName(entry.file.name)}`;
    const url = buildBlobUrl(blobName);

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("x-ms-blob-type", "BlockBlob");
    xhr.setRequestHeader("Content-Type", entry.file.type || "application/octet-stream");

    loadedByFile.set(entry.id, 0);
    updateProgress();

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        loadedByFile.set(entry.id, ev.loaded);
        updateProgress();
      }
    };

    xhr.onload = () => {
      loadedByFile.set(entry.id, entry.file.size);
      doneCount += 1;
      updateProgress();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(blobName);
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Error de red"));
    xhr.send(entry.file);
  });

  const queue = [...files];

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) {
      const entry = queue.shift();
      if (!entry) return;
      inFlight.add(entry.id);
      try {
        await uploadOne(entry);
      } finally {
        inFlight.delete(entry.id);
      }
    }
  });

  await Promise.all(workers);
}

uploadBtn.addEventListener("click", async () => {
  if (!selectedFiles.length) return;

  uploaderView.classList.remove("hidden");
  successView.classList.add("hidden");

  uploadBtn.disabled = true;
  clearBtn.disabled = true;
  selectBtn.disabled = true;
  fileInput.disabled = true;
  dropzone.classList.add("uploading");
  progressWrap.classList.remove("hidden");

  setStatus("Subiendo fotos...", "");

  try {
    await uploadWithConcurrency(selectedFiles, cfg.maxConcurrentUploads || 3);

    selectedFiles.forEach(f => URL.revokeObjectURL(f.previewUrl));
    selectedFiles = [];
    fileInput.value = "";
    renderAll();

    uploaderView.classList.add("hidden");
    successView.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    setStatus(`Error: ${err.message}`, "err");
    uploadBtn.disabled = false;
    clearBtn.disabled = false;
    selectBtn.disabled = false;
    fileInput.disabled = false;
    dropzone.classList.remove("uploading");
  }
});