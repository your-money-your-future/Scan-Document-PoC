import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("UI has a live camera but no file picker or download workflow", async () => {
  const [html, app] = await Promise.all([read("index.html"), read("src/app.mjs")]);
  assert.match(app, /getUserMedia/);
  assert.match(app, /facingMode: \{ ideal: "environment" \}/);
  assert.doesNotMatch(html, /type=["']file["']/i);
  assert.doesNotMatch(`${html}\n${app}`, /\.download\s*=|showSaveFilePicker|showOpenFilePicker/);
});

test("OneDrive save uses feature-checked native PDF sharing", async () => {
  const [html, app] = await Promise.all([read("index.html"), read("src/app.mjs")]);
  assert.match(html, /id="share-onedrive"/);
  assert.doesNotMatch(html, /Connect work account/);
  assert.doesNotMatch(html, /id="save-onedrive"/);
  assert.match(app, /navigator\.canShare\?\.\(\{ files: \[file\] \}\)/);
  assert.match(app, /navigator\.share\(\{ files: \[file\]/);
  assert.match(app, /handed to the phone’s share sheet/);
});

test("service worker caches the local scan app shell and edge detector", async () => {
  const [worker, app] = await Promise.all([read("sw.js"), read("src/app.mjs")]);
  assert.match(worker, /src\/edge-detection\.mjs/);
  assert.match(worker, /vendor\/pdf-lib\.min\.js/);
  assert.match(worker, /event\.request\.mode === "navigate"/);
  assert.match(app, /updateViaCache: "none"/);
  assert.doesNotMatch(worker, /graph\.microsoft|login\.microsoft/);
});

test("document picker progressively narrows the catalog and supports Other", async () => {
  const [html, app] = await Promise.all([read("index.html"), read("src/app.mjs")]);
  assert.match(html, /id="fund-select"/);
  assert.match(html, /id="area-select"/);
  assert.match(html, /id="section-select"/);
  assert.match(html, /id="document-type"/);
  assert.match(html, /value="OTHER"/);
  assert.match(html, /id="other-document"/);
  assert.match(app, /handleFundChange/);
  assert.match(app, /handleAreaChange/);
  assert.match(app, /handleSectionChange/);
  assert.match(app, /selectedDocumentTitle/);
});

test("scanning is gated by a daily OneDrive app readiness confirmation", async () => {
  const [html, app] = await Promise.all([read("index.html"), read("src/app.mjs")]);
  assert.match(html, /I have opened and logged into my OneDrive account/);
  assert.match(html, /OneDrive access confirmed/);
  assert.match(html, /id="onedrive-ready"/);
  assert.match(html, /id="document-workflow" disabled/);
  assert.match(app, /united-docs-onedrive-ready-date/);
  assert.match(app, /localStorage\.setItem\(oneDriveReadyKey, localDateKey\(\)\)/);
  assert.match(app, /document-workflow/);
});

test("capture attempts local edge detection and safely keeps a full frame", async () => {
  const [html, app, detector] = await Promise.all([
    read("index.html"), read("src/app.mjs"), read("src/edge-detection.mjs")
  ]);
  assert.match(html, /AUTO EDGE DETECTION/);
  assert.match(app, /detectDocumentEdges\(source\)/);
  assert.match(app, /detection \? cropToDetectedDocument\(source, detection\) : source/);
  assert.match(detector, /export function detectDocumentEdges/);
  assert.match(detector, /export function cropToDetectedDocument/);
});

test("every generated page receives the employee and server-time stamp", async () => {
  const [html, app, pdf] = await Promise.all([read("index.html"), read("src/app.mjs"), read("src/pdf.mjs")]);
  assert.match(html, /id="employee-name"/);
  assert.match(html, /id="employee-phone"/);
  assert.match(app, /united-docs-employee-stamp-v1/);
  assert.match(app, /method: "HEAD", cache: "no-store"/);
  assert.match(app, /Australia\/Brisbane/);
  assert.match(app, /Refer any issues to \$\{employee\} \$\{phone\}/);
  assert.match(pdf, /page\.drawText\(stamp/);
});

test("safe defaults disable persistent scan storage", async () => {
  const config = await read("config.js");
  assert.match(config, /storagePolicy: "memory-only"/);
  assert.doesNotMatch(config, /tenantId|clientId|driveId|folderItemId/);
});

test("official form catalog is grouped and uses physical form titles", async () => {
  const { catalogGroups, documentCatalog } = await import("../src/document-catalog.mjs");
  assert.ok(documentCatalog.length >= 70);
  assert.ok(catalogGroups().has("Cbus — Retirement"));
  assert.ok(catalogGroups().has("Media Super — Withdrawals and payments"));
  assert.deepEqual(
    documentCatalog.find(item => item.sourceFile === "sis-withdrawal-form.pdf"),
    {
      fund: "Cbus",
      section: "Retirement",
      sourceFile: "sis-withdrawal-form.pdf",
      title: "Income stream withdrawal or rollover form"
    }
  );
  assert.ok(documentCatalog.every(item => !item.title.includes("-")));
});
