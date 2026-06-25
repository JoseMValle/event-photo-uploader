const cfg = window.UPLOADER_CONFIG;

const fileInput = document.getElementById("fileInput");
const uploadBtn = document.getElementById("uploadBtn");
const clearBtn = document.getElementById("clearBtn");
const fileList = document.getElementById("fileList");
const selectedInfo = document.getElementById("selectedInfo");
const statusEl = document.getElementById("status");
const progressWrap = document.getElementById("progressWrap");
const progressBar = document.getElementById("progressBar");
const progressText = document.getElementById("progressText");

let selectedFiles = [];

function humanSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let i = -1;
  do {
    bytes /= 1024;
    i++;
  } while (bytes >= 1024 && i < units.length - 1);
  return `${bytes.toFixed(bytes >= 10 ? 0 : 1)} ${units[i]}`;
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

function setStatus(msg, type = "") {
  statusEl.textContent = msg;
  statusEl.className = `status ${type}`.trim();
}

function updateUI() {
  fileList.innerHTML = "";
  setStatus("");

  if (!selectedFiles.length) {
    selectedInfo.classList.add("hidden");
    uploadBtn.disabled = true;
    clearBtn.disabled = true;
    return;
  }

  selectedInfo.classList.remove("hidden");
  selectedInfo.textContent = `${selectedFiles.length} archivo(s) seleccionado(s)`;
  uploadBtn.disabled = false;
  clearBtn.disabled = false;

  for (const file of selectedFiles) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="file-name">${file.name}</span><span class="file-size">${humanSize(file.size)}</span>`;
    fileList.appendChild(li);
  }
}

function setFiles(files) {
  selectedFiles = Array.from(files).filter(f => f.type.startsWith("image/"));
  updateUI();
}

fileInput.addEventListener("change", e => {
  setFiles(e.target.files);
});

clearBtn.addEventListener("click", () => {
  selectedFiles = [];
  fileInput.value = "";
  progressWrap.classList.add("hidden");
  progressBar.style.width = "0%";
  progressText.textContent = "0%";
  updateUI();
});

function buildBlobUrl(blobName) {
  const sas = cfg.sasToken.startsWith("?") ? cfg.sasToken : `?${cfg.sasToken}`;
  return `https://${cfg.storageAccount}.blob.core.windows.net/${cfg.container}/${encodeURIComponent(blobName)}${sas}`;
}

function uploadOne(file) {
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

uploadBtn.addEventListener("click", async () => {
  if (!selectedFiles.length) return;

  uploadBtn.disabled = true;
  clearBtn.disabled = true;
  fileInput.disabled = true;
  progressWrap.classList.remove("hidden");
  setStatus("Subiendo fotos...");

  try {
    for (let i = 0; i < selectedFiles.length; i++) {
      const pct = Math.round((i / selectedFiles.length) * 100);
      progressBar.style.width = `${pct}%`;
      progressText.textContent = `${i}/${selectedFiles.length}`;
      await uploadOne(selectedFiles[i]);
    }

    progressBar.style.width = "100%";
    progressText.textContent = `${selectedFiles.length}/${selectedFiles.length}`;
    setStatus("Subida completada correctamente.", "ok");

    selectedFiles = [];
    fileInput.value = "";
    updateUI();
  } catch (err) {
    setStatus(`Error: ${err.message}`, "err");
  } finally {
    fileInput.disabled = false;
    uploadBtn.disabled = true;
    clearBtn.disabled = false;
  }
});