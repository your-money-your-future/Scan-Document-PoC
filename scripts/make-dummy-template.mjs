import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const source = await readFile(resolve(here, "../vendor/pdf-lib.min.js"), "utf8");
const context = { self: {} };
vm.createContext(context);
vm.runInContext(source, context);
const output = resolve(here, "../templates/dummy-blank-form.pdf");
await vm.runInContext(`(async () => {
  const { PDFDocument, StandardFonts, rgb } = globalThis.PDFLib || globalThis.self.PDFLib;
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  page.setSize(595.28, 841.89);
  const heading = await pdf.embedFont(StandardFonts.HelveticaBold);
  const body = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("DUMMY OFFLINE TEMPLATE", { x: 72, y: 760, size: 22, font: heading, color: rgb(0.02, 0.16, 0.5) });
  page.drawText("Synthetic reference", { x: 72, y: 680, size: 10, font: body });
  page.drawLine({ start: { x: 72, y: 642 }, end: { x: 520, y: 642 }, thickness: 1, color: rgb(0.6, 0.65, 0.7) });
  page.drawText("Synthetic note", { x: 72, y: 600, size: 10, font: body });
  page.drawLine({ start: { x: 72, y: 560 }, end: { x: 520, y: 560 }, thickness: 1, color: rgb(0.6, 0.65, 0.7) });
  page.drawText("This is not a Cbus or Media Super form.", { x: 72, y: 100, size: 12, font: heading, color: rgb(0.75, 0.05, 0.05) });
  globalThis.outputBytes = await pdf.save();
})()`, context);
await writeFile(output, context.outputBytes);
