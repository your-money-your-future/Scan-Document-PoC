import http from "node:http";
import https from "node:https";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".pdf": "application/pdf" };

async function handler(request, response) {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    let file = resolve(root, `.${pathname}`);
    if (!file.startsWith(`${root}${sep}`) && file !== root) throw new Error("Invalid path");
    if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
    response.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    response.end(await readFile(file));
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

const port = Number(process.env.PORT || 4173);
const cert = process.env.SCAN_TLS_CERT;
const key = process.env.SCAN_TLS_KEY;
const server = cert && key
  ? https.createServer({ cert: await readFile(cert), key: await readFile(key) }, handler)
  : http.createServer(handler);
server.listen(port, "0.0.0.0", () => console.log(`${cert && key ? "https" : "http"}://localhost:${port}`));
