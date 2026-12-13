import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const source = await readFile(resolve(here, "../vendor/pdf-lib.min.js"), "utf8");
const stamp = "Refer any issues to Test Employee 07 0000 0000 | 13/12/2026 14:30:45 AEST | Cbus Trustee Office";
const context = { self: {}, stamp };
vm.createContext(context);
vm.runInContext(source, context);
await vm.runInContext(`(async () => {
  const { PDFDocument, StandardFonts, rgb } = globalThis.PDFLib || globalThis.self.PDFLib;
  const A4 = [595.28, 841.89];
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage(A4);
  const margin = 18;
  const footerHeight = 26;
  page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: rgb(1, 1, 1) });
  page.drawText("DUMMY SCANNED PAGE", { x: 54, y: 760, size: 22, font: bold, color: rgb(0.02, 0.16, 0.5) });
  page.drawText("Synthetic content for stamp layout verification only", { x: 54, y: 720, size: 12, font, color: rgb(0.2, 0.25, 0.3) });
  page.drawRectangle({ x: 54, y: 130, width: A4[0] - 108, height: 540, borderWidth: 1, borderColor: rgb(0.75, 0.78, 0.82) });
  page.drawLine({ start: { x: margin, y: footerHeight }, end: { x: A4[0] - margin, y: footerHeight }, thickness: 0.5, color: rgb(0.75, 0.78, 0.82) });
  let size = 7.5;
  while (size > 5.5 && font.widthOfTextAtSize(globalThis.stamp, size) > A4[0] - margin * 2) size -= 0.25;
  page.drawText(globalThis.stamp, { x: margin, y: 10, size, font, color: rgb(0.12, 0.16, 0.22) });
  globalThis.outputBytes = await pdf.save();
})()`, context);

const outputDir = resolve(here, "../tmp/pdfs");
await mkdir(outputDir, { recursive: true });
const output = resolve(outputDir, "stamped-synthetic.pdf");
await writeFile(output, context.outputBytes);
console.log(output);
