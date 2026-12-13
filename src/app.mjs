import { buildFilename } from "./core.mjs";
import { imagesToPdf } from "./pdf.mjs";
import { ScanQueue } from "./queue.mjs";
import { documentCatalog } from "./document-catalog.mjs";
import { cropToDetectedDocument, detectDocumentEdges } from "./edge-detection.mjs";

const config = window.SCAN_CONFIG;
const queue = new ScanQueue(config.storagePolicy);
let stream = null;
let pages = [];
let replaceIndex = null;
let prepared = null;
let pendingShare = null;
const oneDriveReadyKey = "united-docs-onedrive-ready-date";
const employeeDetailsKey = "united-docs-employee-stamp-v1";
let serverClock = null;

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function setStatus(message, kind = "info") {
  const status = $("#status");
  status.textContent = message;
  status.dataset.kind = kind;
  status.hidden = !message;
}

function localDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function oneDriveWasPreparedToday() {
  try { return localStorage.getItem(oneDriveReadyKey) === localDateKey(); }
  catch { return false; }
}

function setOneDriveReady(ready) {
  $("#onedrive-setup").hidden = ready;
  $("#onedrive-ready-status").hidden = !ready;
  $("#document-workflow").disabled = !ready;
  if (!ready) {
    $("#onedrive-ready").checked = false;
    $("#confirm-onedrive").disabled = true;
  }
}

function loadEmployeeDetails() {
  try {
    const saved = JSON.parse(localStorage.getItem(employeeDetailsKey) || "{}");
    $("#employee-name").value = saved.name || "";
    $("#employee-phone").value = saved.phone || "";
  } catch { /* Leave the fields blank if storage is unavailable or invalid. */ }
}

function saveEmployeeDetails() {
  const details = { name: $("#employee-name").value.trim(), phone: $("#employee-phone").value.trim() };
  try {
    localStorage.setItem(employeeDetailsKey, JSON.stringify(details));
    $("#employee-save-status").textContent = "Saved only on this device";
  } catch {
    $("#employee-save-status").textContent = "Not saved — browser storage is unavailable";
  }
}

async function syncServerClock() {
  const started = performance.now();
  const response = await fetch(`./?clock=${crypto.randomUUID()}`, { method: "HEAD", cache: "no-store" });
  const finished = performance.now();
  const header = response.headers.get("Date");
  const epochMs = Date.parse(header || "");
  if (!response.ok || !Number.isFinite(epochMs)) throw new Error("The website server did not provide a valid time.");
  serverClock = { epochMs: epochMs + (finished - started) / 2, performanceMs: finished };
  $("#server-time-status").textContent = "Date and time verified from the website server";
  $("#server-time-status").dataset.verified = "true";
}

async function verifiedServerDate() {
  if (!serverClock || performance.now() - serverClock.performanceMs > 12 * 60 * 60 * 1000) {
    try { await syncServerClock(); }
    catch { throw new Error("Connect to the internet so the document date and time can be verified from the website server."); }
  }
  return new Date(serverClock.epochMs + performance.now() - serverClock.performanceMs);
}

function formatBrisbaneTimestamp(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date).filter(part => part.type !== "literal").map(part => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second} AEST`;
}

function stampValue(value, label) {
  const cleaned = String(value || "").replace(/\s+/gu, " ").trim();
  if (!cleaned) throw new Error(`${label} is required for the document stamp.`);
  if (/[^\x20-\x7E]/u.test(cleaned)) throw new Error(`${label} must use standard letters, numbers and punctuation.`);
  return cleaned;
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

const areaFor = document => document.section === "Retirement" ? "Retirement" : "Super";

function resetSelect(select, placeholder) {
  select.replaceChildren(new Option(placeholder, ""));
}

function selectedDocumentTitle() {
  if ($("#fund-select").value === "OTHER") return $("#other-document").value;
  return $("#document-type").value;
}

function resetDocumentPicker(from = "fund") {
  const order = ["fund", "area", "section", "document"];
  const start = order.indexOf(from);
  if (start <= 0) {
    resetSelect($("#area-select"), "Choose a product area");
    $("#area-field").hidden = true;
  }
  if (start <= 1) {
    resetSelect($("#section-select"), "Choose a document group");
    $("#section-field").hidden = true;
  }
  if (start <= 2) {
    resetSelect($("#document-type"), "Choose a PDF form");
    $("#document-field").hidden = true;
  }
  $("#document-context").hidden = true;
  $("#document-context").textContent = "";
}

function handleFundChange() {
  resetDocumentPicker("fund");
  const fund = $("#fund-select").value;
  const other = fund === "OTHER";
  $("#other-field").hidden = !other;
  $("#other-document").value = "";
  if (!fund || other) return;
  const areas = [...new Set(documentCatalog.filter(item => item.fund === fund).map(areaFor))];
  for (const area of areas) $("#area-select").add(new Option(area, area));
  $("#area-field").hidden = false;
}

function handleAreaChange() {
  resetDocumentPicker("area");
  const fund = $("#fund-select").value;
  const area = $("#area-select").value;
  if (!area) return;
  const sections = [...new Set(documentCatalog.filter(item => item.fund === fund && areaFor(item) === area).map(item => item.section))];
  if (sections.length === 1) {
    populateDocuments(fund, area, sections[0]);
    return;
  }
  for (const section of sections) $("#section-select").add(new Option(section, section));
  $("#section-field").hidden = false;
}

function handleSectionChange() {
  resetDocumentPicker("section");
  const fund = $("#fund-select").value;
  const area = $("#area-select").value;
  const section = $("#section-select").value;
  if (!section) return;
  populateDocuments(fund, area, section);
}

function populateDocuments(fund, area, section) {
  const documents = documentCatalog.filter(item => item.fund === fund && areaFor(item) === area && item.section === section);
  for (const document of documents) {
    const option = new Option(document.title, document.title);
    option.dataset.sourceFile = document.sourceFile;
    option.dataset.section = section;
    $("#document-type").add(option);
  }
  $("#document-field").hidden = false;
}

function handleDocumentChange() {
  const option = $("#document-type").selectedOptions[0];
  const context = $("#document-context");
  context.hidden = !option?.value;
  const area = $("#area-select").value;
  const section = option?.dataset.section || $("#section-select").value;
  const path = area === section ? area : `${area} · ${section}`;
  context.textContent = option?.value
    ? `${$("#fund-select").value} · ${path} · Source: ${option.dataset.sourceFile}`
    : "";
}

function renderPages() {
  const list = $("#page-list");
  list.replaceChildren();
  pages.forEach((page, index) => {
    const card = document.createElement("article");
    card.className = "page-card";
    card.innerHTML = `<img alt="Preview of captured page ${index + 1}"><div><strong>Page ${index + 1}</strong><small></small><button type="button" data-retake="${index}">Retake</button><button type="button" data-delete="${index}">Delete</button></div>`;
    card.querySelector("img").src = page.url;
    card.querySelector("small").textContent = page.cropped ? "Background auto-cropped" : "Full frame";
    list.append(card);
  });
  $("#finish-scan").disabled = pages.length === 0;
}

async function capturePage() {
  const video = $("#camera-feed");
  if (!video.videoWidth) throw new Error("Wait for the live camera preview before capturing.");
  const source = document.createElement("canvas");
  source.width = video.videoWidth;
  source.height = video.videoHeight;
  source.getContext("2d", { alpha: false }).drawImage(video, 0, 0);
  const detection = detectDocumentEdges(source);
  const canvas = detection ? cropToDetectedDocument(source, detection) : source;
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("The browser could not capture this page.");
  const page = { blob, url: URL.createObjectURL(blob), cropped: Boolean(detection) };
  if (replaceIndex === null) pages.push(page);
  else {
    revokePage(pages[replaceIndex]);
    pages[replaceIndex] = page;
    replaceIndex = null;
    $("#capture-page").textContent = "CAPTURE PAGE";
  }
  renderPages();
  const edgeResult = $("#edge-result");
  edgeResult.dataset.found = String(Boolean(detection));
  edgeResult.textContent = detection
    ? "Document edges found. The surrounding background was cropped from this page."
    : "Document edges were not clear enough, so the full frame was kept. Use a contrasting background and retake if needed.";
  setStatus(detection ? "Page captured and auto-cropped." : "Page captured as a full frame because edges were uncertain.", detection ? "success" : "warning");
}

async function prepareScan() {
  const filename = buildFilename({
    memberNumber: $("#member-number").value,
    memberName: $("#member-name").value,
    documentName: selectedDocumentTitle()
  });
  $("#filename-preview").textContent = filename;
  switchPanel("scan-camera");
  await startCamera();
  setStatus("Live rear-camera preview started. Nothing has been saved to Photos or Files.");
}

async function finishScan() {
  setStatus("Preparing the captured pages…");
  const filename = $("#filename-preview").textContent;
  stampValue($("#employee-name").value, "Cbus employee name");
  stampValue($("#employee-phone").value, "Cbus phone number");
  const imageBlobs = pages.map(page => page.blob);
  prepared = { filename, imageBlobs };
  pendingShare = null;
  stopCamera();
  $("#prepared-name").textContent = filename;
  $("#prepared-size").textContent = `${pages.length} page(s) · server date and time will be stamped when Save to OneDrive is pressed`;
  switchPanel("review");
  setStatus("Pages are ready. Tap Save to OneDrive to timestamp the PDF and open the phone’s share sheet.", "success");
}

async function buildStampedPdf(record) {
  if (record.pdfBlob && !record.imageBlobs) return record.pdfBlob;
  const employee = stampValue($("#employee-name").value, "Cbus employee name");
  const phone = stampValue($("#employee-phone").value, "Cbus phone number");
  const timestamp = formatBrisbaneTimestamp(await verifiedServerDate());
  const stamp = `Refer any issues to ${employee} ${phone} | ${timestamp} | Cbus Trustee Office`;
  return imagesToPdf(record.imageBlobs, { stamp });
}

async function shareRecord(record) {
  if (!record) throw new Error("No PDF is ready.");
  const shareKey = `${record.id || "current"}:${record.filename}`;
  if (!pendingShare || pendingShare.key !== shareKey) {
    setStatus("Applying the verified save time and building the final PDF…");
    pendingShare = { key: shareKey, filename: record.filename, pdfBlob: await buildStampedPdf(record) };
  }
  const file = new File([pendingShare.pdfBlob], pendingShare.filename, {
    type: "application/pdf",
    lastModified: Date.now()
  });
  if (!navigator.canShare?.({ files: [file] }) || !navigator.share) {
    throw new Error("This browser cannot send PDF files through the phone’s share sheet.");
  }
  try {
    await navigator.share({ files: [file], title: record.filename });
    pendingShare = null;
    setStatus("The PDF was handed to the phone’s share sheet. Confirm the folder and completed save inside OneDrive.", "success");
  } catch (error) {
    if (error?.name === "AbortError") {
      pendingShare = null;
      setStatus("Saving was cancelled. The PDF remains in this browser.", "warning");
      return;
    }
    if (error?.name === "NotAllowedError") {
      setStatus("The stamped PDF is ready. Tap Save to OneDrive again to open the share sheet.", "warning");
      return;
    }
    throw error;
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
    row.innerHTML = `<div><strong></strong><span></span></div><div class="queue-actions"><button type="button" data-share>Save to OneDrive</button><button type="button" data-remove>Remove after saving</button></div>`;
    row.querySelector("strong").textContent = record.filename;
    row.querySelector("span").textContent = `Queued on this phone · ${new Date(record.createdAt).toLocaleString()}`;
    row.querySelector("[data-share]").addEventListener("click", async () => {
      const full = await queue.read(record.id);
      await shareRecord(full);
    });
    row.querySelector("[data-remove]").addEventListener("click", async () => {
      await queue.remove(record.id);
      await refreshQueue();
      setStatus("Queued copy removed from this browser.", "success");
    });
    list.append(row);
  }
  $("#queue-empty").hidden = records.length > 0;
  $("#queue-policy").textContent = queue.persistent
    ? "Encrypted temporary queue: enabled by configuration. Because the share sheet cannot confirm a OneDrive save, remove a queued copy only after checking OneDrive."
    : "Memory-only queue: closing the app can lose unsaved scans. No persistent scan queue is used.";
}

async function initialize() {
  setOneDriveReady(oneDriveWasPreparedToday());
  loadEmployeeDetails();
  syncServerClock().catch(() => {
    $("#server-time-status").textContent = "Server time unavailable — reconnect before building the PDF";
    $("#server-time-status").dataset.verified = "false";
  });
  await queue.init();
  await refreshQueue();
  if ("serviceWorker" in navigator) await navigator.serviceWorker.register("./sw.js?v=8", { updateViaCache: "none" });
}

$("#employee-name").addEventListener("change", saveEmployeeDetails);
$("#employee-phone").addEventListener("change", saveEmployeeDetails);
$("#onedrive-ready").addEventListener("change", event => { $("#confirm-onedrive").disabled = !event.target.checked; });
$("#confirm-onedrive").addEventListener("click", () => {
  try { localStorage.setItem(oneDriveReadyKey, localDateKey()); } catch { /* The current tab can still continue. */ }
  setOneDriveReady(true);
  setStatus("OneDrive readiness confirmed for today. The scanner is unlocked.", "success");
});
$("#reset-onedrive").addEventListener("click", () => {
  try { localStorage.removeItem(oneDriveReadyKey); } catch { /* Nothing else to clear. */ }
  setOneDriveReady(false);
  setStatus("Open OneDrive and check the work account and save folder before continuing.", "warning");
});
$("#fund-select").addEventListener("change", handleFundChange);
$("#area-select").addEventListener("change", handleAreaChange);
$("#section-select").addEventListener("change", handleSectionChange);
$("#document-type").addEventListener("change", handleDocumentChange);
$$('[data-tab]').forEach(button => button.addEventListener("click", () => switchPanel(button.dataset.tab)));
$("#scan-next").addEventListener("click", () => prepareScan().catch(error => setStatus(error.message, "error")));
$("#capture-page").addEventListener("click", () => capturePage().catch(error => setStatus(error.message, "error")));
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
$("#share-onedrive").addEventListener("click", () => shareRecord(prepared).catch(error => setStatus(error.message, "error")));
$("#queue-prepared").addEventListener("click", () => prepared && queueRecord(prepared).catch(error => setStatus(error.message, "error")));
window.addEventListener("online", () => {
  syncServerClock().catch(() => {});
  setStatus("Connection restored. Open Queued scans and use Save to OneDrive.");
});
window.addEventListener("offline", () => setStatus("Offline. Camera scanning remains available; saving to OneDrive will require a connection.", "warning"));
window.addEventListener("beforeunload", stopCamera);
initialize().catch(error => setStatus(error.message, "error"));
