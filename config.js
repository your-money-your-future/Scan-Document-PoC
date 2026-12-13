// Safe proof-of-concept defaults. OneDrive upload remains locked until configured.
window.SCAN_CONFIG = Object.freeze({
  tenantId: "",
  clientId: "",
  driveId: "",
  folderItemId: "",
  targetProcessor: "UNCONFIRMED",
  storagePolicy: "memory-only",
  allowedDocumentTypes: [
    "Dummy identity document",
    "Dummy supporting document",
    "Dummy signed form"
  ]
});
