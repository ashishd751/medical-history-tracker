# Privacy

This app is built for one family, on their own phones, with no backend.

## What the app stores, and where

| Data                                                  | Location                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------- |
| Records, profile, measurements, medications, settings | SQLite database inside the app's private storage                          |
| Prescription/lab images and PDFs                      | App-private documents directory (`attachments/`), thumbnails in `thumbs/` |
| Exported PDFs                                         | App cache directory (`cache/exports/`), then handed to the OS share sheet |
| Backups                                               | A `.zip` you create, then hand to the OS share sheet                      |

Nothing is synced, uploaded or hosted. There is no account.

## Network

The app makes no network calls, with one exception you must explicitly enable:

- **Tier 3 cloud handwriting engine (Phase 9, optional, OFF by default).** If you turn it on, the
  selected image is uploaded to the provider **you** configured, using **your own API key**. A consent
  dialog appears before _every_ upload and states plainly that the image leaves the device. Choose a
  provider that does not train on or human-review your data, and never submit documents you are not
  willing to send to that company.

The development build uses a local Metro server over your LAN while you are developing. Release
builds do not contain or call Metro.

## Scanning

The OCR runs **on the device**. `expo-image-picker` and `expo-document-picker` hand the file to the app,
`expo-image-manipulator` downsizes the photo, and the platform engine reads it: Apple's Vision
framework on iOS, Google's ML Kit on Android. No image, page or recognised word is sent anywhere — the
only network activity anywhere near this feature is the **Google Play services module installer** doing
its own one-time download of the ML Kit text model, which is the operating system's job, not the app's
call, and happens once per device.

What the scan produces is stored **on the device**, like everything else: the pre-filled values live in a
draft inside the SQLite database until you save, the page you scanned becomes an attachment in
`attachments/`, and the text the engine read is kept on that attachment's row (`ocr_text`) so the
original can be checked later without running OCR again. Deleting the record deletes its file.

Handwriting reads badly, and the app says so: a page the engine's own signals call handwritten raises a
warning that cannot be dismissed, and cannot be saved past without acknowledging it. That warning is
in-app text; the app never uses a notification.

- **Android:** auto-backup is disabled (`android.allowBackup = false`). Google does not receive a copy.
- **iOS:** the app's files are not excluded from iCloud device backup by the OS, so an _encrypted
  iCloud backup of the whole phone_ would include them. If that is not acceptable, turn off iCloud
  Backup for the device, or use the app's own export/import instead.

## Why there is no app lock

Deliberate choice: no biometric or passcode gate, no lockout, no encryption passphrase. The threat
model is "someone picks up the phone", and the phone's own lock screen already covers that. Adding an
app lock would create a second way to lose access to medical data.

## Sharing is the leak vector

The app never transmits anything, but exported PDFs and backup `.zip` files are **plain files**. Once
shared through WhatsApp, Drive, email or AirDrop they leave your control and may be copied into
someone else's cloud. Treat them like a printed medical file.

## What a backup file contains

A backup is a **plain zip** of everything: every person, record, medication, test result,
measurement, attached file and thumbnail, plus the settings that make the app look the same on a new
phone (units, BMI preset, export preferences). It is not encrypted unless a password was set when it
was created, and the manifest lists every file with its SHA-256.

The app writes one archive into its **cache** (`cache/backups/`), clears it before writing the next
one and again at every launch, so a generated archive does not outlive the session that produced it.
The copy you keep is the one you saved from the share sheet; where that copy goes (AirDrop, Drive,
WhatsApp, a folder in Files) is outside the app and outside this document. Treat the file like a
paper folder of medical records, and set a password if it will leave the house (ADR-057, ADR-059).

Imported archives are unpacked into `staging/` inside the app's documents directory, verified, then
either swapped into place or deleted; the startup sweeper removes anything an interrupted import left
behind.

## Exported PDFs in the cache

The PDF export writes into the app's **cache** directory (`cache/exports/`), not the documents
directory, and the file is deleted:

- at launch, before the first screen is shown (the export cleanup in `AppProviders`), and
- again immediately before the next export is generated.

So at most one exported PDF exists on the device, and only until the app is next opened. The cache is
also reclaimable by the OS, which is why nothing here is a source of truth: the SQLite database and
the attachment files are. Sharing hands a **copy** to another app; this app cannot delete that copy.

## This repository is public

Therefore: no real names, documents, dates, values or doctors are ever committed. `private-samples/`
is git-ignored and blocked by a pre-commit hook, as are keystores, certificates and archives. Test
fixtures are synthetic.

## Not medical advice

Every clinically-flavoured label (BMI category, BP category, low/high test flags) is informational.
The app displays: **"Informational only, not medical advice."**
