import { AmbiguousUploadError, buildFilename, DuplicateFileError, OneDriveUploader } from "./core.mjs";
import { WorkAccountAuth } from "./auth.mjs";
import { imagesToPdf, fillDummyTemplate } from "./pdf.mjs";
import { ScanQueue } from "./queue.mjs";
import { catalogGroups, documentCatalog } from "./document-catalog.mjs";

const config = window.SCAN_CONFIG;
const auth = new WorkAccountAuth(config);
const queue = new ScanQueue(config.storagePolicy);
let uploader = null;
let stream = null;
let pages = [];
let replaceIndex = null;
let prepared = null;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function setStatus(message, kind = "info") {
  const status = $("#status");
  status.textContent = message;
  status.dataset.kind = kind;
}

function targetApproved() {
  return ["CBUS", "MEDIA_SUPER", "BOTH"].includes(config.targetProcessor);
}

function uploadConfigured() {
  return auth.configured && config.driveId && config.folderItemId && targetApproved();
}

function switchPanel(name) {
  $$("[data-panel]").forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
  $$("[data-tab]").forEach(tab => tab.setAttribute("aria-selected", String(tab.dataset.tab === name)));
  if (name !== "scan-camera") stopCamera();
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser does not expose a live camera feed.");
  stopCamera();
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false
  });
  const video = $("#camera-feed");
  video.srcObject = stream;
  await video.play();
}

function stopCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  const video = $("#camera-feed");
  if (video) video.srcObject = null;
}

function revokePage(page) {
  if (page?.url) URL.revokeObjectURL(page.url);
}

function renderPages() {
  const list = $("#page-list");
  list.replaceChildren();
  pages.forEach((page, index) => {
    const card = document.createElement("article");
    card.className = "page-card";
    card.innerHTML = `<img alt="Preview of captured page ${index + 1}"><div><strong>Page ${index + 1}</strong><button type="button" data-retake="${index}">Retake</button><button type="button" data-delete="${index}">Delete</button></div>`;
    card.querySelector("img").src = page.url;
    list.append(card);
  });
  $("#finish-scan").disabled = pages.length === 0;
}

function capturePage() {
  const video = $("#camera-feed");
  if (!video.videoWidth) throw new Error("Wait for the live camera preview before capturing.");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2048 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d", { alpha: false }).drawImage(video, 0, 0);
  canvas.toBlob(blob => {
    if (!blob) return setStatus("The browser could not capture this page.", "error");
    const page = { blob, url: URL.createObjectURL(blob) };
    if (replaceIndex === null) pages.push(page);
    else {
      revokePage(pages[replaceIndex]);
      pages[replaceIndex] = page;
      replaceIndex = null;
      $("#capture-page").textContent = "Capture page";
    }
    renderPages();
    setStatus(`Captured ${pages.length} page${pages.length === 1 ? "" : "s"}.`, "success");
  }, "image/jpeg", 0.88);
}

async function prepareScan() {
  const filename = buildFilename({
    memberNumber: $("#member-number").value,
    memberName: $("#member-name").value,
    documentName: $("#document-type").value
  });
  $("#filename-preview").textContent = filename;
  switchPanel("scan-camera");
  await startCamera();
  setStatus("Live rear-camera preview started. Nothing has been saved to Photos or Files.");
}

async function finishScan() {
  setStatus("Building one PDF in this browser…");
  const filename = $("#filename-preview").textContent;
  const pdfBlob = await imagesToPdf(pages.map(page => page.blob));
  prepared = { filename, pdfBlob };
  stopCamera();
  $("#prepared-name").textContent = filename;
  $("#prepared-size").textContent = `${(pdfBlob.size / 1024 / 1024).toFixed(2)} MB, ${pages.length} page(s)`;
  $("#save-onedrive").disabled = !uploadConfigured();
  switchPanel("review");
  setStatus(uploadConfigured() ? "PDF is ready in memory." : "PDF is ready in memory. OneDrive remains locked until approvals and configuration are complete.");
}

async function savePrepared() {
  if (!prepared) throw new Error("No PDF is ready.");
  if (!auth.accessToken) {
    await auth.beginSignIn();
    return;
  }
  await uploadRecord(prepared, null);
}

async function sendPreparedCopy() {
  if (!prepared) throw new Error("No PDF is ready.");
  const file = new File([prepared.pdfBlob], prepared.filename, {
    type: "application/pdf",
    lastModified: Date.now()
  });
  if (!navigator.canShare?.({ files: [file] }) || !navigator.share) {
    throw new Error("This browser cannot send PDF files through the phone’s share sheet.");
  }
  try {
    await navigator.share({ files: [file], title: prepared.filename });
    setStatus("Sent to the phone’s share sheet. Confirm the destination and completed save in OneDrive.", "success");
  } catch (error) {
    if (error?.name === "AbortError") {
      setStatus("Send a copy was cancelled. The PDF remains in this browser.", "warning");
      return;
    }
    throw error;
  }
}

async function uploadRecord(record, queuedId) {
  if (!navigator.onLine) return queueRecord(record, queuedId);
  setStatus("Uploading directly to the approved OneDrive folder…");
  try {
    const result = await uploader.upload({ accessToken: auth.accessToken, filename: record.filename, pdfBlob: record.pdfBlob });
    if (queuedId) await queue.remove(queuedId);
    setStatus(`Saved to OneDrive: ${result.name}`, "success");
    await refreshQueue();
  } catch (error) {
    if (error instanceof DuplicateFileError) {
      setStatus("Not saved: a file with this exact name already exists. The existing file was not overwritten.", "error");
      return;
    }
    if (error instanceof AmbiguousUploadError) {
      setStatus("Upload result is uncertain. The scan was not retried automatically; verify the folder before retrying.", "error");
      return;
    }
    await queueRecord(record, queuedId, error.message);
  }
}

async function queueRecord(record, existingId = null, reason = "No network connection.") {
  if (existingId) return setStatus(`Still queued on this phone: ${reason}`, "warning");
  const id = await queue.enqueue(record);
  const suffix = queue.persistent
    ? "Encrypted temporary storage is enabled by the configured organization policy."
    : "Memory-only policy is active; closing this tab or app can lose it.";
  setStatus(`Queued on this phone: ${record.filename}. ${suffix}`, "warning");
  await refreshQueue();
  return id;
}

async function refreshQueue() {
  const records = await queue.list();
  const list = $("#queue-list");
  list.replaceChildren();
  for (const record of records) {
    const row = document.createElement("li");
    row.innerHTML = `<div><strong></strong><span></span></div><button type="button">Retry now</button>`;
    row.querySelector("strong").textContent = record.filename;
    row.querySelector("span").textContent = `Queued on this phone · ${new Date(record.createdAt).toLocaleString()}`;
    row.querySelector("button").addEventListener("click", async () => {
      const full = await queue.read(record.id);
      if (!auth.accessToken) return auth.beginSignIn();
      await uploadRecord(full, record.id);
    });
    list.append(row);
  }
  $("#queue-empty").hidden = records.length > 0;
  $("#queue-policy").textContent = queue.persistent
    ? "Encrypted temporary queue: enabled by configuration; deleted only after OneDrive confirms success."
    : "Memory-only queue: closing the app can lose unsaved scans. No persistent scan queue is used.";
}

async function initialize() {
  const documentType = $("#document-type");
  if (config.allowedDocumentTypes?.length) {
    const dummyGroup = document.createElement("optgroup");
    dummyGroup.label = "Synthetic test documents";
    config.allowedDocumentTypes.forEach(name => dummyGroup.append(new Option(name, name)));
    documentType.append(dummyGroup);
  }
  for (const [label, documents] of catalogGroups()) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const document of documents) {
      const option = new Option(document.title, document.title);
      option.dataset.fund = document.fund;
      option.dataset.section = document.section;
      option.dataset.sourceFile = document.sourceFile;
      group.append(option);
    }
    documentType.append(group);
  }
  $("#approval-state").textContent = `Target: ${config.targetProcessor}; storage: ${config.storagePolicy}; OneDrive: ${uploadConfigured() ? "configured" : "locked"}.`;
  uploader = config.driveId && config.folderItemId ? new OneDriveUploader(config) : null;
  await queue.init();
  await auth.finishRedirect();
  await refreshQueue();
  $("#sign-in").disabled = !uploadConfigured();
  if (auth.accessToken) {
    $("#sign-in").textContent = "Work account connected";
    $("#save-onedrive").disabled = !prepared;
    setStatus("Work account connected for this tab only.", "success");
  }
  if ("serviceWorker" in navigator) await navigator.serviceWorker.register("./sw.js?v=3", { updateViaCache: "none" });
  if (!auth.accessToken) setStatus("Ready for synthetic testing. OneDrive upload is locked pending approval and configuration.");
}

$("#document-type").addEventListener("change", event => {
  const option = event.target.selectedOptions[0];
  const context = $("#document-context");
  const isCatalogDocument = documentCatalog.some(document => document.title === option?.value);
  context.hidden = !isCatalogDocument;
  context.textContent = isCatalogDocument
    ? `${option.dataset.fund} · ${option.dataset.section} · Source: ${option.dataset.sourceFile}`
    : "";
});

$$('[data-tab]').forEach(button => button.addEventListener("click", () => switchPanel(button.dataset.tab)));
$("#scan-next").addEventListener("click", () => prepareScan().catch(error => setStatus(error.message, "error")));
$("#capture-page").addEventListener("click", () => { try { capturePage(); } catch (error) { setStatus(error.message, "error"); } });
$("#page-list").addEventListener("click", event => {
  const retake = event.target.closest("[data-retake]");
  const remove = event.target.closest("[data-delete]");
  if (retake) {
    replaceIndex = Number(retake.dataset.retake);
    $("#capture-page").textContent = `Replace page ${replaceIndex + 1}`;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  if (remove) {
    const index = Number(remove.dataset.delete);
    revokePage(pages[index]);
    pages.splice(index, 1);
    renderPages();
  }
});
$("#finish-scan").addEventListener("click", () => finishScan().catch(error => setStatus(error.message, "error")));
$("#back-details").addEventListener("click", () => { stopCamera(); switchPanel("scan-details"); });
$("#save-onedrive").addEventListener("click", () => savePrepared().catch(error => setStatus(error.message, "error")));
$("#send-copy").addEventListener("click", () => sendPreparedCopy().catch(error => setStatus(error.message, "error")));
$("#queue-prepared").addEventListener("click", () => prepared && queueRecord(prepared).catch(error => setStatus(error.message, "error")));
$("#sign-in").addEventListener("click", () => auth.beginSignIn().catch(error => setStatus(error.message, "error")));
$("#manual-generate").addEventListener("click", async () => {
  try {
    const pdfBlob = await fillDummyTemplate({ reference: $("#dummy-reference").value, note: $("#dummy-note").value });
    prepared = { filename: "SYNTHETIC - Offline Test - Dummy Manual Form.pdf", pdfBlob };
    $("#prepared-name").textContent = prepared.filename;
    $("#prepared-size").textContent = `${(pdfBlob.size / 1024).toFixed(1)} KB`;
    $("#save-onedrive").disabled = !uploadConfigured();
    switchPanel("review");
    setStatus("Dummy manual-entry PDF generated from the cached blank template.", "success");
  } catch (error) { setStatus(error.message, "error"); }
});
window.addEventListener("online", () => setStatus("Connection restored. Open Queued scans and retry after work sign-in."));
window.addEventListener("offline", () => setStatus("Offline. Camera and dummy manual entry remain available; Salesforce Paste is disabled.", "warning"));
window.addEventListener("beforeunload", stopCamera);
initialize().catch(error => setStatus(error.message, "error"));
