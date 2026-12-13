import test from "node:test";
import assert from "node:assert/strict";
import { ScanQueue } from "../src/queue.mjs";

test("memory queue preserves captured pages for save-time stamping", async () => {
  const queue = new ScanQueue("memory-only");
  await queue.init();
  const imageBlobs = [
    new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
    new Blob([new Uint8Array([4, 5])], { type: "image/jpeg" })
  ];
  const id = await queue.enqueue({ filename: "12345 - Test Member - Document.pdf", imageBlobs });
  const restored = await queue.read(id);
  assert.equal(restored.filename, "12345 - Test Member - Document.pdf");
  assert.equal(restored.imageBlobs.length, 2);
  assert.deepEqual([...new Uint8Array(await restored.imageBlobs[0].arrayBuffer())], [1, 2, 3]);
  assert.deepEqual([...new Uint8Array(await restored.imageBlobs[1].arrayBuffer())], [4, 5]);
});
