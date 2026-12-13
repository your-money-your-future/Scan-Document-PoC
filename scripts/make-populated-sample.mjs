import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const source = await readFile(resolve(here, "../vendor/pdf-lib.min.js"), "utf8");
const template = (await readFile(resolve(here, "../templates/dummy-blank-form.pdf"))).toString("base64");
const context = { self: {}, template };
vm.createContext(context);
vm.runInContext(source, context);
await vm.runInContext(`(async () => {
  const { PDFDocument, StandardFonts, rgb } = globalThis.PDFLib || globalThis.self.PDFLib;
  const pdf = await PDFDocument.load(globalThis.template);
  const page = pdf.getPages()[0];
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("SYNTHETIC-001", { x: 72, y: 650, size: 15, font, color: rgb(0.02, 0.16, 0.5) });
  page.drawText("Airplane mode manual-entry test", { x: 72, y: 570, size: 12, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("DUMMY DATA - NOT A MEMBER RECORD", { x: 72, y: 80, size: 12, font, color: rgb(0.75, 0.05, 0.05) });
  globalThis.outputBytes = await pdf.save();
})()`, context);
const outputDir = resolve(here, "../tmp/pdfs");
await mkdir(outputDir, { recursive: true });
const output = resolve(outputDir, "populated-synthetic.pdf");
await writeFile(output, context.outputBytes);
console.log(output);
