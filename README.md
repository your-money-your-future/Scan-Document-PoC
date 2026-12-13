# United Docs Processor — Scan Document

Standalone GitHub Pages test build for a future Scan Document module. It is isolated from the live United Docs Processor repository and origin.

Test URL: <https://your-money-your-future.github.io/Scan-Document-PoC/>

Use synthetic records only until physical-device, privacy and storage-policy testing is approved.

## Implemented

- Live rear-camera browser capture with no file input, Camera app, Photos, Files or Downloads workflow.
- Multi-page preview, retake and delete.
- Local automatic edge detection and background cropping, with full-frame fallback when detection is uncertain.
- Progressive Cbus/Media Super → Super/Retirement → group → physical form-title selection, plus an editable Other document type.
- Exact filename: `member number - member name - document name.pdf`. Hyphens inside a filename part are rejected.
- Native phone share sheet with the completed PDF attached and correctly named. Select OneDrive, choose the folder and save inside OneDrive.
- Daily OneDrive-readiness confirmation before scanning.
- Editable Cbus employee name and phone saved only in that browser.
- A permanent footer on every page:

  `Refer any issues to [employee] [phone] | DD/MM/YYYY HH:MM:SS AEST | Cbus Trustee Office`

- The stamp time is anchored to the same-origin website server's `Date` header and applied when **Save to OneDrive** is pressed. If server time cannot be verified, saving is blocked.
- Offline PWA shell and camera capture after the first successful online load.
- Memory-only queue by default. An optional AES-GCM encrypted IndexedDB queue exists but must not be enabled without organizational approval.
- Queued captured pages receive a fresh server timestamp when later sent to OneDrive.

## Important limitations

- The Web Share API cannot restrict the share sheet to OneDrive, inspect the chosen OneDrive account/folder, confirm that OneDrive completed the save, or enforce duplicate-file behavior. These must be tested on each managed phone.
- OneDrive must already be installed, opened and signed into the correct work account. The readiness confirmation is procedural; the browser cannot inspect another app.
- A successful share call means the PDF was handed to the operating system, not that OneDrive saved it.
- Server time is available only after an online synchronization. The in-session clock uses monotonic elapsed time and is refreshed after 12 hours.
- Edge detection is local heuristic processing, not Adobe Scan. Shadows, glare, patterned backgrounds and perspective still require physical-device testing.
- Chrome and Edge on iPhone use Apple's browser engine, but organization App Protection policies may still require managed Edge.
- No iPhone background-upload promise is made.

## Local verification

Requires Node 20 or later:

```bash
npm test
npm run verify:stamp
npm run serve
```

Open <http://localhost:4173>. A phone test requires the published HTTPS URL.

Do not place real member details, employee details, tenant identifiers or test PDFs in the repository.

See [the device test plan](docs/DEVICE-AND-TENANT-TEST-PLAN.md) and [security design](docs/SECURITY-DESIGN.md).

## Form-title sources

- [Cbus forms and fact sheets](https://www.cbussuper.com.au/advice-and-resources/documents-and-forms/forms-and-fact-sheets)
- [Media Super forms and documents](https://www.mediasuper.com.au/advice-and-resources/forms-and-documents)

The catalog stores public source filenames only as provenance and displays physical form titles for generated filenames.
