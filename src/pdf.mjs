const A4 = [595.28, 841.89];

export async function imagesToPdf(imageBlobs) {
  if (!imageBlobs.length) throw new Error("Capture at least one page.");
  const { PDFDocument, rgb } = window.PDFLib;
  const pdf = await PDFDocument.create();
  pdf.setTitle("Synthetic scan proof of concept");
  pdf.setProducer("Scan Document PoC (client-side only)");
  for (const blob of imageBlobs) {
    const image = await pdf.embedJpg(await blob.arrayBuffer());
    const page = pdf.addPage(A4);
    const margin = 18;
    const scale = Math.min((A4[0] - margin * 2) / image.width, (A4[1] - margin * 2) / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: rgb(1, 1, 1) });
    page.drawImage(image, { x: (A4[0] - width) / 2, y: (A4[1] - height) / 2, width, height });
  }
  return new Blob([await pdf.save()], { type: "application/pdf" });
}

export async function fillDummyTemplate({ reference, note }) {
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const response = await fetch("./templates/dummy-blank-form.pdf");
  if (!response.ok) throw new Error("The cached dummy template is unavailable.");
  const pdf = await PDFDocument.load(await response.arrayBuffer());
  const page = pdf.getPages()[0];
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText(String(reference || "SYNTHETIC-ONLY"), { x: 72, y: 650, size: 15, font, color: rgb(0.02, 0.16, 0.5) });
  page.drawText(String(note || "Offline manual entry test").slice(0, 80), { x: 72, y: 570, size: 12, font, color: rgb(0.1, 0.1, 0.1) });
  page.drawText("DUMMY DATA — NOT A MEMBER RECORD", { x: 72, y: 80, size: 12, font, color: rgb(0.75, 0.05, 0.05) });
  return new Blob([await pdf.save()], { type: "application/pdf" });
}
