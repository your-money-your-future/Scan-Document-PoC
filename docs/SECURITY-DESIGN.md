# Security and privacy design

## Data flow

1. Member details remain in page memory.
2. `getUserMedia` supplies a live camera stream. Captured frames are processed locally for edge detection and retained as JPEG blobs.
3. At save time, the browser obtains or refreshes same-origin server time, creates one PDF locally, and renders the employee/time footer into every page.
4. The Web Share API hands the named PDF to the phone's native share sheet.
5. The user selects OneDrive, chooses the destination and completes the save inside OneDrive.

The website has no analytics, app server, remote templates, remote fonts, file picker, download link, Photos API or filesystem API. Its Content Security Policy permits network connections only to the same origin.

## Share-sheet boundary

The operating system controls the share sheet. The website cannot:

- guarantee that OneDrive is selected;
- inspect or display the OneDrive account or folder;
- confirm the save completed;
- detect an existing filename or prevent OneDrive from offering rename/replace behavior;
- delete a queued scan automatically based on OneDrive confirmation.

The UI therefore reports a handoff, not **Saved to OneDrive**. Staff must verify OneDrive before manually removing a queued copy.

## Local browser data

- Member number, member name and captured pages are not written to ordinary local storage.
- Cbus employee name and phone are stored in localStorage so one employee can reuse the device. They remain editable.
- OneDrive readiness stores only the current local calendar date.
- `memory-only` queues disappear when the browser process or app closes.
- `encrypted-indexeddb` stores queued page bytes and metadata encrypted with a non-extractable AES-GCM key. It is disabled by default and requires written policy approval.

Encrypted browser storage mitigates casual plaintext inspection. It does not protect against same-origin script compromise, an unlocked compromised device, browser-data deletion or organizational backup/forensic access.

## Time source

The page sends a same-origin, no-cache HEAD request and reads the web server's `Date` response. It anchors that value to `performance.now()` and formats the footer in `Australia/Brisbane` time. Saving is blocked if no server time has been verified. The server header has network-latency and response-resolution limits and is not a cryptographic trusted timestamp.

## Offline behavior

The service worker caches the local app shell, form catalog, PDF library and edge detector. Camera capture can continue offline after initial setup. A final stamped save requires previously synchronized server time no older than 12 hours; otherwise reconnection is required. No background sync or iPhone background upload is registered.

## Origin isolation

This repository uses a dedicated GitHub Pages origin and must not create a persistent scan queue on the existing United Docs Processor origin. Integration or publication to another origin requires explicit approval.
