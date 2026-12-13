# Scan Document proof of concept

Standalone, publicly hosted, dummy-data-only proof of concept for a future **Scan Document** module. It does not modify or share an origin with United Docs Processor.

Phone test URL: <https://your-money-your-future.github.io/Scan-Document-PoC/>

## Safety state

The checked-in configuration deliberately sets:

- target processor to `UNCONFIRMED`;
- work tenant, SPA client, drive and folder identifiers to blank;
- temporary storage to `memory-only`;
- synthetic document types and sample values only.

As a result, the app can demonstrate capture, retake, multi-page PDF creation, offline caching and memory-only queuing, but cannot upload. Do not enter real member data until the owner confirms **Cbus, Media Super or both**, the exact authorized OneDrive folder, and whether encrypted browser storage is permitted.

## What is implemented

- Phone live camera using `getUserMedia`, requesting the environment-facing camera. There is no file input, photo picker, save/download link or call to the Camera app.
- Multi-page capture with preview, delete and retake, followed by one client-side PDF.
- Grouped Cbus and Media Super form catalog sourced from the funds' public form indexes. The selector shows the printed form title and separately retains fund, section and source PDF filename. It does not download or cache the real forms.
- Adobe-style **Send a copy** using the native phone share sheet. The PDF is passed as a `File` with the exact generated name, and the user can choose OneDrive and a destination folder. This mode reports handoff only; it cannot verify OneDrive completion or collision handling.
- Exact filename: `member number - member name - document name.pdf`. Embedded hyphens are rejected to preserve three-part Power Automate parsing.
- Delegated Microsoft work-account authorization-code flow with PKCE. The access token stays in JavaScript memory; only the short-lived PKCE verifier/state use `sessionStorage` across the sign-in redirect.
- OneDrive preflight plus an upload session configured with `@microsoft.graph.conflictBehavior: fail`. Existing files are never deliberately replaced or renamed.
- Two explicitly different outcomes: **Queued on this phone** and **Saved to OneDrive**.
- Policy modes:
  - `memory-only` (default): queued PDFs disappear when the page/app is closed and the UI warns about that loss risk.
  - `encrypted-indexeddb`: a non-extractable AES-GCM key and encrypted payload are stored in IndexedDB. Filename metadata is inside the ciphertext. A queued record is deleted only after an exact successful OneDrive response.
- PWA shell and synthetic blank PDF cached for offline camera/manual-entry use. Salesforce Paste is visibly online-only and intentionally not copied from the live app.
- No background sync claim. Reopen, reconnect, sign in and explicitly retry on iPhone.

## Local test

Requires Node 20 or later.

```bash
npm test
npm run serve
```

Open `http://localhost:4173`. Localhost is a secure-context exception for desktop camera tests. A phone requires an HTTPS test origin and a certificate trusted by that phone. To use a local HTTPS certificate:

```bash
SCAN_TLS_CERT=/absolute/path/to/cert.pem SCAN_TLS_KEY=/absolute/path/to/key.pem npm run serve
```

Do not add tenant IDs, client IDs, approved-folder identifiers or real member data to the public build. A tenant-configured version needs a separate controlled deployment approved by the organisation.

## Approved tenant configuration

Only after the three business decisions are recorded, edit `config.js` from the shape in `config.example.js`:

1. Register a single-page application redirect URI matching the final HTTPS proof-of-concept URL exactly.
2. Use a single-tenant client ID and delegated `Files.ReadWrite`; do not add a client secret to a browser app.
3. Set the approved drive ID and folder item ID, not an editable arbitrary path.
4. Set `targetProcessor` to `CBUS`, `MEDIA_SUPER` or `BOTH`.
5. Leave `storagePolicy` as `memory-only` unless security/records management approves `encrypted-indexeddb` in writing.

Microsoft documents the SPA authorization-code flow with PKCE and warns that secrets cannot be securely stored in browser apps: [OAuth 2.0 authorization code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow). The small-file upload API accepts binary content up to 250 MB and requires delegated `Files.ReadWrite`: [Upload or replace driveItem content](https://learn.microsoft.com/en-us/graph/api/driveitem-put-content?view=graph-rest-1.0). This proof of concept instead uses an upload session so `conflictBehavior: fail` is explicit: [Create an upload session](https://learn.microsoft.com/en-us/graph/api/driveitem-createuploadsession?view=graph-rest-1.0).

## Important limitations

- This environment cannot verify a physical rear camera, iOS camera permission UX, installed-PWA behavior, storage eviction, work account Conditional Access, Intune App Protection, or the approved folder’s permissions.
- Native sharing exposes every share target allowed by the phone, not only OneDrive. The receiving app or operating system may stage a temporary copy, so this mode cannot provide the original direct-upload privacy guarantee. Use the authenticated OneDrive path when those guarantees are mandatory.
- Chrome and Edge on iPhone use Apple’s browser engine, but enterprise Conditional Access/App Protection can still allow one managed browser and block another. Chrome must be tried first; managed Edge is the prescribed fallback. Microsoft confirms app-based and device-based Conditional Access are organization-configured controls: [Conditional Access with Intune](https://learn.microsoft.com/en-us/intune/device-security/conditional-access-integration/scenarios).
- Browser AES-GCM protects queued bytes at rest from casual storage inspection. It does not protect them from malicious script running on the same origin, a compromised unlocked device/session, browser data deletion, or organizational backup/forensic access. It is not a substitute for an organizational data-protection assessment.
- Microsoft’s method documentation describes upload and conflict settings, but does not state a formal cross-client atomic create-if-absent guarantee for every race or lost-response case. This code fails closed on an existing-name response and treats a lost final response as **ambiguous**, never as success and never as a reason to auto-retry. Tenant/device collision tests remain mandatory.
- Service workers and camera APIs require a secure context. Offline capability begins only after one successful online load has cached the shell/template.

See [docs/DEVICE-AND-TENANT-TEST-PLAN.md](docs/DEVICE-AND-TENANT-TEST-PLAN.md) and [docs/SECURITY-DESIGN.md](docs/SECURITY-DESIGN.md).

## Form-title sources

- [Cbus forms and fact sheets](https://www.cbussuper.com.au/advice-and-resources/documents-and-forms/forms-and-fact-sheets)
- [Media Super forms and documents](https://www.mediasuper.com.au/advice-and-resources/forms-and-documents)

The catalog intentionally contains member-facing forms, not every guide, fact sheet or disclosure document. Source filenames are provenance only. The physical form title is used as the document-name portion of the generated filename; ASCII hyphens are excluded so the existing three-part Power Automate split remains valid.

Automatic edge detection and perspective correction are not enabled in this build. They are feasible with local in-browser image processing, but must be tuned on the supported phones against shadows, patterned backgrounds, glare and partially obscured pages before being trusted.
