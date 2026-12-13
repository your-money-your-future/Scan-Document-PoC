# Dummy-data device and tenant test plan

Record screenshots and results without real member information. Use the synthetic identity `123456789 / Test Member` and a dummy document type.

## Preconditions and stop gates

Do not start a tenant-connected test until all are recorded:

- target: Cbus, Media Super, or both;
- approved OneDrive/SharePoint drive and folder item IDs;
- authorized Entra SPA client and exact HTTPS redirect URI;
- delegated permission and Conditional Access approval;
- storage decision: memory-only or encrypted IndexedDB;
- retention/deletion expectation for failed and ambiguous uploads.

## Device matrix

Run every scenario in:

1. Chrome on a managed Android phone;
2. Chrome on the work iPhone;
3. managed Edge on the work iPhone if Chrome sign-in, Graph access or App Protection is denied;
4. installed PWA mode where organization policy allows it, in addition to normal browser mode.

Record OS/browser versions, managed status, whether the test ran in browser or installed mode, and the Conditional Access correlation/request ID for failures.

## Scenarios

### A. Two-page live capture

1. Open the HTTPS app and allow camera access.
2. Confirm the preview is live and initially prefers the rear camera.
3. Capture two sheets marked `DUMMY PAGE 1` and `DUMMY PAGE 2`.
4. Preview both; retake page 1; confirm the replacement is in position 1.
5. Build the PDF and verify two readable pages in the correct order after OneDrive upload.
6. Confirm no Photos entry, Files entry, Downloads entry, camera-roll thumbnail, share sheet or external Camera app activity was created.

Pass: one readable two-page PDF, no device-library artifact, no member data transmitted anywhere except the approved upload.

### B. Exact filename and workflow parsing

Expected name:

`123456789 - Test Member - Dummy signed form.pdf`

1. Verify the two spaces around each of the two separator hyphens.
2. Run the Power Automate test flow against the dummy file.
3. Confirm the three parsed values exactly match the inputs.
4. Enter `Test-Member`; confirm the app blocks it before camera/upload.
5. Try leading/trailing and repeated spaces; confirm only internal whitespace normalization occurs.

### B2. Adobe-style Send a copy

1. Build a two-page synthetic PDF and tap **Send a copy**.
2. Confirm the native share sheet opens and OneDrive is offered on the managed phone.
3. Select OneDrive, choose the dummy-test folder and confirm the exact filename is preserved.
4. Confirm the web app reports only **Sent to the phone's share sheet**, never **Saved to OneDrive**.
5. Cancel the share sheet and confirm the in-browser PDF remains available.
6. Record whether the OS or OneDrive creates a temporary or recent-item trace under organizational policy.

### C. Duplicate and collision

1. Upload the expected dummy filename once.
2. Build a different two-page PDF with the same metadata and upload it.
3. Confirm the app reports a duplicate and the first file’s item ID, size and contents are unchanged.
4. From two devices, release the same upload as close together as possible.
5. Confirm at most one final file is present, neither client silently renames it, and no client reports success without an exact matching response.

Any automatic rename or replacement is a fail and blocks integration.

### D. Failed and ambiguous upload

1. Begin upload, then remove connectivity before the upload-session request completes. Confirm **Queued on this phone** under the approved policy.
2. Begin upload, then remove connectivity after bytes start transferring but before confirmation returns. Confirm **upload result uncertain**, not queued/retried automatically and not shown as saved.
3. Inspect the folder before any manual retry. If the file exists, compare its exact name, size and readable page count; if not, retry once.
4. Confirm no Photos, Files or Downloads copy exists after each failure.

### E. Airplane-mode reopen and sync

Run twice, once per policy decision.

Memory-only:

1. Load once online, enter airplane mode and reopen.
2. Confirm camera and the cached dummy manual template work.
3. Confirm Salesforce Paste is unavailable.
4. Queue a PDF; fully close the browser/app; reopen and confirm the warning was accurate—the scan is not promised to survive.

Encrypted IndexedDB (only if approved):

1. Load once online, capture and queue offline, then fully close.
2. Reopen offline and confirm the encrypted queued item can be listed.
3. Restore service, sign in interactively, press retry and confirm **Saved to OneDrive**.
4. Inspect IndexedDB and confirm the queue record was removed only after server confirmation.
5. Clear browser/site data and confirm the app does not claim queued data is recoverable.

### F. Work authentication and managed Edge fallback

1. In iPhone Chrome, sign in with the approved work account.
2. Record whether Conditional Access allows the SPA and Graph upload.
3. Confirm the redirect returns to the exact HTTPS origin and no token is present in URL history.
4. Fully close/reopen; confirm reauthentication is required rather than relying on background upload.
5. If Chrome is blocked, repeat in managed Edge. Record the policy message and request/correlation ID.
6. Ask the tenant admin to confirm the intended App Protection data-transfer rules, approved browser requirement, sign-in frequency and OneDrive/SharePoint target scope.

### G. Security and privacy

1. Use browser developer tools/network inspection on a synthetic run. Expected destinations are only the app origin, Microsoft sign-in, Microsoft Graph and the Graph-issued OneDrive/SharePoint upload URL.
2. Confirm there are no analytics, remote fonts, logs containing form values, remote templates or external image requests.
3. Deny camera permission. Confirm no photo picker fallback appears.
4. Put the app in the background while the camera is open; return and verify camera state/permission behavior on each device.
5. Lock/unlock the device with an in-memory and (if approved) queued scan; verify organizational expectations.
6. Test browser storage eviction/clear-data behavior and document that encrypted queues are not backups.

## Acceptance boundary

Passing local automated tests is not approval to integrate. Integration requires every mandatory physical-device scenario above, security sign-off on storage, tenant-admin confirmation, and explicit approval to change each live processor/repository/origin.
