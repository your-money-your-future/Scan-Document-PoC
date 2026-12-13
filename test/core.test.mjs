import test from "node:test";
import assert from "node:assert/strict";
import { AmbiguousUploadError, buildFilename, DuplicateFileError, OneDriveUploader, parseFilename } from "../src/core.mjs";

test("builds and parses the exact three-part filename", () => {
  const filename = buildFilename({ memberNumber: "123456789", memberName: "Test Member", documentName: "Dummy signed form" });
  assert.equal(filename, "123456789 - Test Member - Dummy signed form.pdf");
  assert.deepEqual(parseFilename(filename), { memberNumber: "123456789", memberName: "Test Member", documentName: "Dummy signed form" });
});

test("normalizes whitespace but preserves the required separators", () => {
  assert.equal(buildFilename({ memberNumber: " 12345 ", memberName: " Test   Member ", documentName: " Dummy  document " }), "12345 - Test Member - Dummy document.pdf");
});

test("rejects embedded hyphens and OneDrive-invalid characters", () => {
  assert.throws(() => buildFilename({ memberNumber: "12345", memberName: "Test-Member", documentName: "Dummy" }), /cannot contain a hyphen/);
  assert.throws(() => buildFilename({ memberNumber: "12345", memberName: "Test Member", documentName: "Dummy/Form" }), /OneDrive/);
});

test("does not upload when the exact destination already exists", async () => {
  const uploader = new OneDriveUploader({ driveId: "drive", folderItemId: "folder", fetchImpl: async () => new Response("{}", { status: 200 }) });
  await assert.rejects(() => uploader.upload({ accessToken: "token", filename: "12345 - Test Member - Dummy.pdf", pdfBlob: new Blob(["pdf"], { type: "application/pdf" }) }), DuplicateFileError);
});

test("uses fail-on-conflict session and confirms exact result", async () => {
  const requests = [];
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options });
    if (requests.length === 1) return new Response(JSON.stringify({ error: { code: "itemNotFound" } }), { status: 404 });
    if (requests.length === 2) return new Response(JSON.stringify({ uploadUrl: "https://upload.example/session" }), { status: 200 });
    return new Response(JSON.stringify({ id: "item-id", name: "12345 - Test Member - Dummy.pdf" }), { status: 201 });
  };
  const uploader = new OneDriveUploader({ driveId: "drive", folderItemId: "folder", fetchImpl });
  const result = await uploader.upload({ accessToken: "token", filename: "12345 - Test Member - Dummy.pdf", pdfBlob: new Blob(["%PDF"], { type: "application/pdf" }) });
  assert.equal(result.id, "item-id");
  assert.match(requests[1].options.body, /"@microsoft.graph.conflictBehavior":"fail"/);
  assert.equal(requests[2].options.headers["Content-Range"], "bytes 0-3/4");
});

test("treats a lost final response as ambiguous instead of auto-retrying", async () => {
  let call = 0;
  const fetchImpl = async () => {
    call += 1;
    if (call === 1) return new Response("{}", { status: 404 });
    if (call === 2) return new Response(JSON.stringify({ uploadUrl: "https://upload.example/session" }), { status: 200 });
    throw new TypeError("network lost");
  };
  const uploader = new OneDriveUploader({ driveId: "drive", folderItemId: "folder", fetchImpl });
  await assert.rejects(() => uploader.upload({ accessToken: "token", filename: "12345 - Test Member - Dummy.pdf", pdfBlob: new Blob(["%PDF"], { type: "application/pdf" }) }), AmbiguousUploadError);
});
