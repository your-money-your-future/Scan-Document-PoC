const DB_NAME = "scan-document-poc-v1";
const DB_VERSION = 1;
const QUEUE_STORE = "encrypted-scans";
const KEY_STORE = "device-key";

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Storage transaction aborted."));
  });
}

async function openDatabase() {
  const request = indexedDB.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: "id" });
    if (!db.objectStoreNames.contains(KEY_STORE)) db.createObjectStore(KEY_STORE);
  };
  return requestResult(request);
}

async function getOrCreateKey(db) {
  let transaction = db.transaction(KEY_STORE, "readonly");
  let key = await requestResult(transaction.objectStore(KEY_STORE).get("aes-gcm"));
  await transactionDone(transaction);
  if (key) return key;
  key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  transaction = db.transaction(KEY_STORE, "readwrite");
  transaction.objectStore(KEY_STORE).put(key, "aes-gcm");
  await transactionDone(transaction);
  return key;
}

function packPayload(metadata, payloadBytes) {
  const header = new TextEncoder().encode(JSON.stringify(metadata));
  const packed = new Uint8Array(4 + header.length + payloadBytes.byteLength);
  new DataView(packed.buffer).setUint32(0, header.length);
  packed.set(header, 4);
  packed.set(new Uint8Array(payloadBytes), 4 + header.length);
  return packed;
}

function unpackPayload(buffer) {
  const view = new Uint8Array(buffer);
  const headerLength = new DataView(view.buffer, view.byteOffset, view.byteLength).getUint32(0);
  if (headerLength < 2 || headerLength > view.byteLength - 4) throw new Error("Queued scan is corrupt.");
  const metadata = JSON.parse(new TextDecoder().decode(view.slice(4, 4 + headerLength)));
  const payloadBytes = view.slice(4 + headerLength).buffer;
  return { metadata, payloadBytes };
}

function restoreRecord(id, metadata, payloadBytes) {
  if (metadata.kind === "images") {
    const bytes = new Uint8Array(payloadBytes);
    let offset = 0;
    const imageBlobs = metadata.partSizes.map(size => {
      const blob = new Blob([bytes.slice(offset, offset + size)], { type: "image/jpeg" });
      offset += size;
      return blob;
    });
    return { id, ...metadata, imageBlobs };
  }
  return { id, ...metadata, pdfBlob: new Blob([payloadBytes], { type: "application/pdf" }) };
}

export class ScanQueue {
  constructor(policy) {
    if (!["memory-only", "encrypted-indexeddb"].includes(policy)) throw new TypeError("Unknown storage policy.");
    this.policy = policy;
    this.memory = new Map();
    this.db = null;
    this.key = null;
  }

  get persistent() { return this.policy === "encrypted-indexeddb"; }

  async init() {
    if (!this.persistent) return;
    this.db = await openDatabase();
    this.key = await getOrCreateKey(this.db);
  }

  async enqueue({ filename, pdfBlob, imageBlobs }) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    let metadata;
    let payloadBytes;
    if (imageBlobs?.length) {
      const parts = await Promise.all(imageBlobs.map(blob => blob.arrayBuffer()));
      const partSizes = parts.map(part => part.byteLength);
      const combined = new Uint8Array(partSizes.reduce((sum, size) => sum + size, 0));
      let offset = 0;
      for (const part of parts) {
        combined.set(new Uint8Array(part), offset);
        offset += part.byteLength;
      }
      metadata = { filename, createdAt, kind: "images", partSizes };
      payloadBytes = combined.buffer;
    } else {
      metadata = { filename, createdAt, kind: "pdf" };
      payloadBytes = await pdfBlob.arrayBuffer();
    }
    if (!this.persistent) {
      this.memory.set(id, { id, ...metadata, payloadBytes });
      return id;
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const clear = packPayload(metadata, payloadBytes);
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, clear);
    const transaction = this.db.transaction(QUEUE_STORE, "readwrite");
    transaction.objectStore(QUEUE_STORE).put({ id, createdAt, iv, ciphertext });
    await transactionDone(transaction);
    return id;
  }

  async list() {
    if (!this.persistent) return [...this.memory.values()].map(({ payloadBytes, partSizes, ...summary }) => summary);
    const transaction = this.db.transaction(QUEUE_STORE, "readonly");
    const records = await requestResult(transaction.objectStore(QUEUE_STORE).getAll());
    await transactionDone(transaction);
    return Promise.all(records.map(async record => {
      const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, this.key, record.ciphertext);
      const { metadata } = unpackPayload(clear);
      delete metadata.partSizes;
      return { id: record.id, ...metadata };
    }));
  }

  async read(id) {
    if (!this.persistent) {
      const value = this.memory.get(id);
      if (!value) return null;
      const { payloadBytes, ...metadata } = value;
      return restoreRecord(id, metadata, payloadBytes);
    }
    const transaction = this.db.transaction(QUEUE_STORE, "readonly");
    const record = await requestResult(transaction.objectStore(QUEUE_STORE).get(id));
    await transactionDone(transaction);
    if (!record) return null;
    const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, this.key, record.ciphertext);
    const { metadata, payloadBytes } = unpackPayload(clear);
    return restoreRecord(id, metadata, payloadBytes);
  }

  async remove(id) {
    if (!this.persistent) return this.memory.delete(id);
    const transaction = this.db.transaction(QUEUE_STORE, "readwrite");
    transaction.objectStore(QUEUE_STORE).delete(id);
    await transactionDone(transaction);
    return true;
  }
}
