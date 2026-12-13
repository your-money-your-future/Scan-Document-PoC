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

test("Adobe-style send-a-copy uses feature-checked native PDF sharing", async () => {
  const [html, app] = await Promise.all([read("index.html"), read("src/app.mjs")]);
  assert.match(html, /id="send-copy"/);
  assert.match(app, /navigator\.canShare\?\.\(\{ files: \[file\] \}\)/);
  assert.match(app, /navigator\.share\(\{ files: \[file\]/);
  assert.match(app, /Sent to the phone’s share sheet/);
});

test("service worker caches the synthetic blank template and local app shell", async () => {
  const [worker, app] = await Promise.all([read("sw.js"), read("src/app.mjs")]);
  assert.match(worker, /templates\/dummy-blank-form\.pdf/);
  assert.match(worker, /vendor\/pdf-lib\.min\.js/);
  assert.match(worker, /event\.request\.mode === "navigate"/);
  assert.match(app, /updateViaCache: "none"/);
  assert.doesNotMatch(worker, /graph\.microsoft|login\.microsoft/);
});

test("safe defaults lock upload and disable persistent storage", async () => {
  const config = await read("config.js");
  assert.match(config, /targetProcessor: "UNCONFIRMED"/);
  assert.match(config, /storagePolicy: "memory-only"/);
  assert.match(config, /tenantId: ""/);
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
