const INVALID_ONEDRIVE_CHARS = /["*<>?:/\\|]/u;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/u;

export class DuplicateFileError extends Error {
  constructor(message = "A file with this exact name already exists.") {
    super(message);
    this.name = "DuplicateFileError";
  }
}

export class AmbiguousUploadError extends Error {
  constructor(message = "The connection ended before OneDrive confirmed the result.") {
    super(message);
    this.name = "AmbiguousUploadError";
  }
}

export function cleanFilenamePart(value, label) {
  const cleaned = String(value ?? "").normalize("NFKC").replace(/\s+/gu, " ").trim();
  if (!cleaned) throw new TypeError(`${label} is required.`);
  if (cleaned.includes("-")) {
    throw new TypeError(`${label} cannot contain a hyphen because the workflow splits filenames on hyphens.`);
  }
  if (INVALID_ONEDRIVE_CHARS.test(cleaned) || CONTROL_CHARS.test(cleaned)) {
    throw new TypeError(`${label} contains a character OneDrive cannot use in a filename.`);
  }
  if (cleaned.endsWith(".") || cleaned.startsWith("~")) {
    throw new TypeError(`${label} is not safe for a OneDrive filename.`);
  }
  return cleaned;
}

export function buildFilename({ memberNumber, memberName, documentName }) {
  const number = cleanFilenamePart(memberNumber, "Member number");
  if (!/^\d{5,15}$/u.test(number)) throw new TypeError("Member number must contain 5 to 15 digits.");
  const name = cleanFilenamePart(memberName, "Member name");
  const document = cleanFilenamePart(documentName, "Document name");
  return `${number} - ${name} - ${document}.pdf`;
}

export function parseFilename(filename) {
  const match = String(filename).match(/^(.+) - (.+) - (.+)\.pdf$/u);
  if (!match || match.slice(1).some(part => part.includes(" - ") || part.includes("-"))) {
    throw new TypeError("Filename does not contain exactly three hyphen-free parts.");
  }
  return { memberNumber: match[1], memberName: match[2], documentName: match[3] };
}

function graphErrorCode(payload) {
  return payload?.error?.code || payload?.code || "";
}

async function responseJson(response) {
  try { return await response.json(); } catch { return {}; }
}

export class OneDriveUploader {
  constructor({ fetchImpl = fetch, driveId, folderItemId }) {
    this.fetchImpl = fetchImpl;
    this.driveId = cleanIdentifier(driveId, "driveId");
    this.folderItemId = cleanIdentifier(folderItemId, "folderItemId");
  }

  itemUrl(filename) {
    return `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(this.driveId)}/items/${encodeURIComponent(this.folderItemId)}:/${encodeURIComponent(filename)}`;
  }

  async exists({ accessToken, filename }) {
    const response = await this.fetchImpl(this.itemUrl(filename), {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (response.status === 404) return false;
    if (response.ok) return true;
    const detail = await responseJson(response);
    throw new Error(`OneDrive preflight failed (${response.status}, ${graphErrorCode(detail) || "unknown"}).`);
  }

  async upload({ accessToken, filename, pdfBlob }) {
    if (!(pdfBlob instanceof Blob) || pdfBlob.type !== "application/pdf") {
      throw new TypeError("Upload payload must be a PDF Blob.");
    }
    if (await this.exists({ accessToken, filename })) throw new DuplicateFileError();

    const sessionResponse = await this.fetchImpl(`${this.itemUrl(filename)}:/createUploadSession`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        item: {
          "@microsoft.graph.conflictBehavior": "fail",
          name: filename
        }
      })
    });
    const session = await responseJson(sessionResponse);
    if (sessionResponse.status === 409 || graphErrorCode(session) === "nameAlreadyExists") {
      throw new DuplicateFileError();
    }
    if (!sessionResponse.ok || !session.uploadUrl) {
      throw new Error(`OneDrive did not create an upload session (${sessionResponse.status}).`);
    }

    let uploadResponse;
    try {
      uploadResponse = await this.fetchImpl(session.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Range": `bytes 0-${pdfBlob.size - 1}/${pdfBlob.size}`
        },
        body: pdfBlob
      });
    } catch (error) {
      throw new AmbiguousUploadError(error?.message);
    }
    const result = await responseJson(uploadResponse);
    if (uploadResponse.status === 409 || graphErrorCode(result) === "nameAlreadyExists") {
      throw new DuplicateFileError();
    }
    if (!uploadResponse.ok || !result.id || result.name !== filename) {
      throw new AmbiguousUploadError(`OneDrive returned ${uploadResponse.status} without a matching confirmation.`);
    }
    return result;
  }
}

function cleanIdentifier(value, label) {
  const clean = String(value ?? "").trim();
  if (!clean || /[/?#]/u.test(clean)) throw new TypeError(`${label} is missing or invalid.`);
  return clean;
}
