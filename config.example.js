// Copy this file to config.js only after the target, folder and policy are approved.
// This file contains identifiers, never a client secret.
window.SCAN_CONFIG = Object.freeze({
  tenantId: "REPLACE_WITH_APPROVED_TENANT_ID",
  clientId: "REPLACE_WITH_APPROVED_SPA_APP_CLIENT_ID",
  driveId: "REPLACE_WITH_APPROVED_DRIVE_ID",
  folderItemId: "REPLACE_WITH_APPROVED_FOLDER_ITEM_ID",
  targetProcessor: "UNCONFIRMED", // Must become CBUS, MEDIA_SUPER or BOTH.
  storagePolicy: "memory-only", // Or encrypted-indexeddb after written approval.
  allowedDocumentTypes: [
    "Dummy identity document",
    "Dummy supporting document",
    "Dummy signed form"
  ]
});
