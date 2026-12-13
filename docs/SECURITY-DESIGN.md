# Security and privacy design

## Data flow

1. Synthetic metadata stays in DOM memory.
2. `getUserMedia` supplies a live browser camera stream; frames are copied to an in-memory canvas and JPEG `Blob`.
3. pdf-lib creates a PDF `Blob` in-browser.
4. With an access token held in memory, the browser checks the fixed approved folder path, creates a fail-on-conflict upload session, then sends the PDF to the Microsoft-issued upload URL.
5. The app displays **Saved to OneDrive** only when the final response includes an item ID and the exact requested name.

There is no app server, analytics endpoint, remote template fetch, file input, download link, filesystem API or Photos API. The optional **Send a copy** path is the sole Web Share call: after a user button press, it passes the completed PDF to the phone's native share sheet. That path may expose non-OneDrive targets and cannot prove the receiving app completed a save. It is a convenience path, not equivalent to the confirmed Graph upload path.

## Trust boundaries

- App shell origin: must be a dedicated HTTPS origin, not the current processor origin. Its service worker scope and IndexedDB are therefore isolated.
- Entra ID: authenticates the staff member through authorization code + PKCE. Browser apps must never contain a client secret.
- Microsoft Graph / OneDrive: receives the PDF under delegated user authority. Tenant policy determines whether the browser/app is accepted.
- Device browser storage: optional and untrusted until organization policy explicitly permits it.

## Storage modes

`memory-only` is the default and safest unapproved posture. Queued blobs live in a JavaScript `Map`, so navigation, process eviction or closing can destroy them.

`encrypted-indexeddb` stores one non-extractable AES-GCM key as a structured-cloned `CryptoKey`. Each record gets a random 96-bit IV. Filename, timestamp and PDF bytes are encrypted together; the clear record contains only a random UUID, creation time, IV and ciphertext. It prevents casual plaintext inspection but cannot resist same-origin script execution or a compromised device/session.

No service-worker background sync is registered. A staff member must reopen, restore connectivity, sign in and retry. Deletion occurs only after an exact successful OneDrive response.

## Upload collision handling

- Exact-path GET prevents ordinary accidental replacement.
- Upload-session creation requests `@microsoft.graph.conflictBehavior: fail`.
- `409`/`nameAlreadyExists` is displayed as a duplicate; the client neither replaces nor renames.
- A network loss during the final PUT is ambiguous. The client does not call it success and does not blindly auto-retry, because the server might already have committed the bytes.
- Concurrent-device atomicity and lost-response reconciliation are tenant test items; Microsoft’s public method page does not provide a complete formal concurrency contract.

## Content Security Policy

The page blocks arbitrary scripts, frames, objects, base URLs, form submissions, microphone and unrelated device capabilities. Connections are restricted to same-origin, Microsoft sign-in, Graph and Microsoft upload hosts. Tenant testing must capture the real upload host; narrow the wildcard list if the tenant provides stable hostnames.

## Integration constraints

Never place a persistent scan queue on the existing United Docs Processor GitHub Pages origin. If approved later, deploy this module under a dedicated reviewed origin or retain memory-only mode. Do not import real forms or member mappings until the target processor is confirmed.
