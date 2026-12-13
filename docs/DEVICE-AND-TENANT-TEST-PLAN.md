# Dummy-data device test plan

Use synthetic records only. Recommended identity: `123456789 / Test Member`. Record device, OS, browser version, managed/unmanaged state and whether the test runs in a normal tab or installed PWA.

## Device matrix

1. Chrome on the managed Android phone.
2. Chrome on the work iPhone.
3. Managed Edge on the work iPhone if organization policy blocks Chrome or the OneDrive handoff.
4. Installed PWA mode where permitted.

## 1. OneDrive readiness

1. With OneDrive unopened or signed out, confirm the preparation gate prevents scanning.
2. Open OneDrive, sign into the correct work account and return.
3. Confirm **OneDrive access confirmed** unlocks the scanner and minimizes.
4. Reopen the scanner the same day and confirm readiness remains minimized.
5. Use **Change** and confirm the scanner locks again.
6. On the following day, confirm a new readiness confirmation is required.

## 2. Employee stamp settings

1. Enter a synthetic employee name and phone number.
2. Reload and confirm both remain editable and are retained only on that browser/device.
3. Confirm the page shows website-server time verification.
4. Build a synthetic scan, press **Save to OneDrive**, and inspect every PDF page.
5. Confirm the footer reads:

   `Refer any issues to [employee] [phone] | DD/MM/YYYY HH:MM:SS AEST | Cbus Trustee Office`

6. Compare the time with an independent Brisbane clock, allowing for the moment the save button was pressed.
7. Block network access before initial time synchronization and confirm saving is stopped rather than using the phone wall clock.

## 3. Two-page camera and edge detection

1. Allow camera access and confirm a live rear-camera preview.
2. Capture sheets labelled `DUMMY PAGE 1` and `DUMMY PAGE 2` against a contrasting background.
3. Confirm edge detection removes the surrounding background.
4. Repeat with glare, shadows, a patterned surface, skew and a partially hidden corner.
5. Confirm uncertain detection keeps the full frame and reports that outcome.
6. Preview, delete and retake pages; verify final order.
7. Confirm no Camera app, Photos, Files or Downloads copy is created.

## 4. Form selection and filename

1. Test Cbus → Retirement → Income stream withdrawal or rollover form.
2. Confirm the displayed provenance includes `sis-withdrawal-form.pdf` while the filename uses the physical title.
3. Test Cbus and Media Super Super subgroups.
4. Test Other with `Drivers licence`.
5. Expected filename example:

   `123456789 - Test Member - Income stream withdrawal or rollover form.pdf`

6. Confirm exactly two separator hyphens with a space on each side.
7. Confirm an embedded hyphen or invalid OneDrive filename character is rejected.
8. Run the dummy file through the Power Automate parsing test.

## 5. Share-sheet and OneDrive save

1. Press **Save to OneDrive** and confirm the native share sheet opens with one PDF attached.
2. Confirm OneDrive is available after the app has been opened and signed in.
3. Select the work OneDrive account, choose the dummy-test folder and save.
4. Confirm the exact filename and readable page order in OneDrive.
5. Confirm the webpage reports only that the PDF was handed to the share sheet.
6. Cancel the share sheet and confirm the scan can be attempted again with a new save-time timestamp.
7. Record whether OneDrive remembers its recent destination for subsequent scans.

## 6. Duplicate handling

1. Save the expected dummy filename once.
2. Attempt to save a different scan with identical metadata.
3. Record OneDrive's exact behavior: warning, replace prompt, automatic rename or failure.
4. Do not approve production use until the organization accepts that behavior. The webpage cannot enforce no-overwrite through the share sheet.

## 7. Queue and airplane mode

### Memory-only default

1. Load once online, enter airplane mode and reopen.
2. Confirm the cached scanner opens and camera capture works.
3. Queue a scan and confirm **Queued on this phone**.
4. Close the browser/app completely and confirm the warning was accurate: survival is not promised.

### Encrypted IndexedDB, only after approval

1. Enable the approved policy in a controlled build.
2. Capture and queue offline, then close and reopen.
3. Confirm the encrypted item can be listed without exposing filename metadata in clear IndexedDB payloads.
4. Restore service and use **Save to OneDrive**.
5. Confirm the queued item remains until the employee verifies OneDrive and deliberately selects **Remove after saving**.
6. Clear site data and confirm queued scans are irrecoverable.

## 8. Privacy and managed-device policy

1. Inspect browser network traffic. Expected requests are only to the GitHub Pages origin; the PDF leaves via the operating-system share sheet.
2. Confirm there are no analytics, remote templates, remote images, remote fonts or member-detail logs.
3. Deny camera permission and confirm no photo/file-picker fallback appears.
4. Test backgrounding, device lock/unlock and process eviction with an in-memory scan.
5. Test Chrome on iPhone first and managed Edge fallback where Intune/App Protection requires it.
6. Confirm organizational policy permits transferring the PDF from the browser to OneDrive through the share sheet.

## Acceptance boundary

Automated tests do not approve production use. Integration requires physical-device results, accepted duplicate behavior, storage-policy approval, privacy/security sign-off and explicit approval before changing the live United Docs Processor repository or origin.
