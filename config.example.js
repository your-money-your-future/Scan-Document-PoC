// Persistent encrypted queuing must be approved by the organisation before enabling it.
window.SCAN_CONFIG = Object.freeze({
  storagePolicy: "memory-only" // Or "encrypted-indexeddb" after written approval.
});
