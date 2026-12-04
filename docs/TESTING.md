# Testing on the simulator and emulator

How to exercise this app by hand on both platforms without a physical phone. Everything here uses
invented data; never put real medical documents in the repo or in a fixture script.

Exact tool versions are in `docs/PHASE0-ENV.md`. The short list: macOS on arm64, Node 24, JDK **17**
(not 26/27 — Android builds break), Android SDK 36/37 + NDK 27.1.12297006, Xcode 27.2 with the iOS
27.2 SDK.

## 1. Devices

| Platform | Device                                                   | Identifier                             |
| -------- | -------------------------------------------------------- | -------------------------------------- |
| iOS      | `iPhone 18 Pro`, iOS 27.2                                | `D65428AF-F679-40FB-817B-FCC564B975C6` |
| Android  | AVD `mht_play`, Pixel 10, 1080×2424, Android 16 / API 36 | `emulator-5554`                        |

```bash
# Android emulator, headless
$ANDROID_HOME/emulator/emulator -avd mht_play -no-window -no-audio -no-boot-anim -no-snapshot \
  -gpu swiftshader_indirect &
adb shell getprop sys.boot_completed      # wait for 1

# Recreate the AVD only if it is missing (always pass a device profile; without one it is 320×640)
echo no | avdmanager create avd -n mht_play \
  -k "system-images;android-36;google_apis_playstore;arm64-v8a" --device pixel_10
```

## 2. Run the app

App identity `com.ashishd751.medicalhistory`, scheme `medicalhistory`. `android/` and `ios/` are
git-ignored (Continuous Native Generation); rebuild after changing `app.json` or adding a native
module (`npx expo prebuild --platform <ios|android> --no-install`, `cd ios && pod install`).

```bash
# Metro (leave running)
npx expo start --dev-client --port 8081

# iOS simulator
xcrun simctl openurl booted "medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"

# Android emulator (10.0.2.2 is the host loopback from inside the emulator)
adb shell am start -a android.intent.action.VIEW \
  -d "medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"

# Native rebuilds when needed
cd ios && xcodebuild -workspace MedicalHistory.xcworkspace -scheme MedicalHistory \
  -configuration Debug -destination 'platform=iOS Simulator,name=iPhone 18 Pro' \
  -derivedDataPath /tmp/mht-dd build
cd android && ./gradlew assembleDebug      # app/build/outputs/apk/debug/app-debug.apk
```

The dev client shows its own launcher and a one-time intro, and on Android an in-app dev menu. Those
screens belong to the client, not to this app.

## 3. Automated checks

```bash
npm run typecheck && npm run lint && npm run deps:check && npm run format:check && npm test
npm run doctor
```

Maestro (2.12.1, `~/.maestro/bin`) needs `--device` when both devices are attached:

```bash
maestro --device D65428AF-F679-40FB-817B-FCC564B975C6 test --env EXPO_URL='medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081' --env METRO_HOST='localhost:8081' .maestro/records/create-manual.yaml
maestro --device emulator-5554 test --env EXPO_URL='medicalhistory://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081' --env METRO_HOST='10.0.2.2:8081' .maestro/records/create-manual.yaml
```

Reading the screen without a screenshot: `maestro --device <id> hierarchy`, or
`adb shell uiautomator dump /sdcard/w.xml && adb pull /sdcard/w.xml`.

**Tapping buttons.** Maestro taps by visible label on iOS (a testID lands on the wrapper and can
"complete" without pressing anything) and by testID on Android (`id: "add-photo-prescription"`).

## 4. Synthetic fixtures

Never use a real document. This script builds everything Phase 2 needs:

```bash
mkdir -p /tmp/mht-fixtures && cd /tmp/mht-fixtures
python3 make_fixtures.py            # transparent PNG, oversized PDF, corrupt .jpg, 2-page PDF
sips -s format jpeg -s formatOptions 92 portrait-source.png --out portrait-base.jpg
# add an EXIF orientation tag (6 = rotate 90° clockwise when displaying)
python3 - <<'PY'
import struct
data = open('portrait-base.jpg','rb').read()
tiff = b'II*\x00' + struct.pack('<I',8) + struct.pack('<H',1) + \
       struct.pack('<HHI',0x0112,3,1) + struct.pack('<HH',6,0) + struct.pack('<I',0)
payload = b'Exif\x00\x00' + tiff
seg = b'\xff\xe1' + struct.pack('>H', len(payload)+2) + payload
open('portrait-exif6.jpg','wb').write(data[:2] + seg + data[2:])
PY
sips -s format jpeg -s formatOptions 95 large-source.png --out large-photo.jpg   # > 3000 px, > 3 MB
printf 'Synthetic report\\nResult: invented value 4.2\\n\\fPage two\\n' > report.txt
/usr/sbin/cupsfilter -m application/pdf report.txt > two-page-report.pdf
```

Two traps worth knowing:

- A hand-written PDF whose content stream is subtly wrong renders **blank** in Android's
  `PdfRenderer` while looking fine in a text editor. `cupsfilter` produces a PDF that really paints
  text. Check any PDF with `qlmanage -t -s 800 -o /tmp <file>.pdf` before blaming the app.
- `sips -s format png file.pdf` renders a blank image; it is not a PDF renderer. Use `qlmanage`.

## 5. Getting files onto the devices

```bash
# iOS photo library (images only)
xcrun simctl addmedia booted /tmp/mht-fixtures/portrait-exif6.jpg

# iOS Files: no headless way. Drag a PDF onto the Simulator window and save it to "On My iPhone",
# or use the document picker's "Recents" if it is already there. This is the one step that needs
# Simulator.app.

# Android photos
adb push /tmp/mht-fixtures/portrait-exif6.jpg /sdcard/Pictures/
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/Pictures/portrait-exif6.jpg

# Android documents: pushing alone is NOT enough; scan it so it appears under "Recent files"
adb push /tmp/mht-fixtures/two-page-report.pdf /sdcard/Download/
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/Download/two-page-report.pdf
```

## 6. Manual checklist — attachments (Phase 2)

Work through this on the iOS simulator **and** the Android emulator unless a step says otherwise.
For each step the expected result is given; anything else is a bug worth writing down.

### A. The form's Prescription section

1. Home → the centre **+** → **Fill in manually**.
2. Scroll to **Prescription**. Expect: the hint "Add a photo or file of the prescription, type it
   below, or do both.", **Add photo** and **Add file**, the **Prescription text** field _inside_
   this section, and a counter line reading **0 of 10**.
3. Tap **Add photo**. Expect the system photo picker — on Android the "will only have access to the
   photos you select" sheet, on iOS the Photos sheet. **There must be no camera option anywhere.**
4. Pick `portrait-exif6.jpg`. Expect, after a moment: a square thumbnail in the section, the caption
   "Prescription", a red **Remove** under it, and **1 of 10**.
5. Tap **Add file** and cancel the picker. Expect **no** banner and no error: cancellation is not a
   failure.
6. Repeat with a `.txt` file (unsupported), a 26 MB PDF, and a text file renamed `corrupt.jpg`.
   Expect, respectively: "That file type is not supported…", "That file is larger than 25 MB.", and
   "That file could not be read. It may be damaged." Nothing is added in any case.

### B. The form's Reports and other files section

1. Expect three actions: **Add photo**, **Add lab report**, **Add other file**.
2. Attach `two-page-report.pdf` with **Add lab report**. Expect a tile whose thumbnail is the first
   page, captioned **PDF**, and a counter of **2 of 10**.
3. Attach a PNG with transparency through **Add photo** (for example `transparent.png`). The stored
   image should end up with a white background, not black.

### C. Save, gallery and viewer

1. Type a title (it is required) and tap **Save**. Expect the new record's detail screen.
2. Expect an **Attachments** card with one group per role, each tile captioned **Image** or **PDF**,
   and the typed prescription text still shown beside the gallery.
3. Tap an image tile. Expect a full-screen viewer. Pinch to zoom (1–5×), drag to pan (only while
   zoomed), double-tap to toggle between fit and 2.5×. Zooming right out re-centres the image.
4. Go back and use **Open lab report** (or the viewer's **Open**). Expect the system share sheet with
   a PDF reader in the list. Cancelling it must return to the app unchanged.
5. Delete the record and confirm. Expect the list again and, after the next launch, no leftover
   attachment folder (checked in section 7).

### D. Unsaved drafts and a killed app

1. Start a new record, attach a photo, type a title, and wait about a second (the draft autosaves).
2. Kill the app: `xcrun simctl terminate booted com.ashishd751.medicalhistory` or
   `adb shell am force-stop com.ashishd751.medicalhistory`.
3. Relaunch it (section 2), then **+ → Fill in manually**.
4. Expect the banner "Unsaved draft restored." and the attachment tile still there. The startup
   sweeper must **not** have deleted the staged file.
5. Press Back. Expect "Discard changes?"; choose **Discard**. The staged file should then be gone.

### E. What to look for while testing

- Every user-facing date is `DD/MM/YYYY`; no `YYYY-MM-DD` anywhere.
- Long lists: with ten attachments the form still scrolls smoothly and the Save footer stays pinned.
- Dark mode: repeat step C on iOS in dark mode and on Android in light.

## 6b. Manual checklist — profile and measurements (Phase 3)

Run each on both platforms. `docs/PHASE3-PROGRESS.md` records the results of the run this phase
shipped with.

1. Add a record whose weight differs from the profile: the **Profile updated** sheet lists
   Weight 70 kg → 72 kg (and BMI). **Undo** puts Home and Profile back; the record keeps its 72 kg.
2. Add a **backdated** record (tap the date field, pick an earlier day) with a different weight: no
   sheet, Home unchanged, and the value is in the history.
3. Edit a record's weight: the sheet appears **without** Undo and says why. Delete a record that
   supplied the latest value: the profile reverts and the no-Undo notice appears.
4. Add a medication through a record: it appears under Current medication on Home. (There is no
   screen for an end date yet; the rule is covered by `medication.test.ts`.)
5. Profile → Edit profile → set a blood type the first time (no question), then change it (question,
   Cancel keeps the old group), then clear it (question again).
6. Settings → Imperial: the diff rows, the history and the add form use lb/ft, and the stored
   metric values do not change (`select v1 from measurement`).
7. Profile → Measurement history: switch kinds, tap a "From record" row to open its record, add a
   standalone measurement, then delete it.
8. Appearance and size: iOS dark, iOS accessibility XL, Android at 360 dp with font scale 1.3. The
   sheet, the history rows and the dialogs must not clip, and the buttons must clear the home
   indicator or gesture bar **with the keyboard open**.
9. Kill the app while the sheet is open: on relaunch the data is consistent, no sheet, no crash.
10. The Phase 1 smoke test (section 9) plus attaching an image and deleting the record, whose files
    must go with it (section 7).

## 7. Looking at the stored files and rows

Relative paths are `attachments/<personId>/<recordId>/<attachmentId>.<ext>` and
`thumbs/<attachmentId>.jpg`, all under the app's documents directory.

```bash
# Android (debug build)
adb shell run-as com.ashishd751.medicalhistory ls -R files/
adb shell 'run-as com.ashishd751.medicalhistory cat files/SQLite/medical-history.db' > /tmp/mht.db
python3 - <<'PY'
import sqlite3
conn = sqlite3.connect('/tmp/mht.db')
for row in conn.execute('select id, role, mime, rel_path, thumb_rel_path, bytes, length(sha256) '
                        'from attachment'):
    print(row)
PY

# iOS simulator container (look under Documents/)
xcrun simctl get_app_container booted com.ashishd751.medicalhistory data

# Confirm a stored image is upright and resized
adb shell 'run-as com.ashishd751.medicalhistory cat files/attachments/.../<id>.jpg' > /tmp/stored.jpg
sips -g pixelWidth -g pixelHeight /tmp/stored.jpg
```

Expected: an EXIF-rotated portrait is stored upright (a 1400×1000 file tagged orientation 6 becomes
1000×1400), no larger than 2000 px, with no `Exif` segment left; `sha256` is 64 hex characters and
`bytes` matches the file.

## 7b. Seeding export records (Phase 4)

Clicking 1,000 records through the UI is not practical. `scripts/seed-export-demo.mjs` prints
synthetic SQL (invented names, symptoms, readings, a few Hindi/emoji/Arabic strings, one record with
`<b>`, `&`, quotes and a 100-character unbroken word). It replaces its own previous set on every run
(`DELETE FROM record WHERE id LIKE 'demo-%'`), so it is safe to re-run.

```bash
# The system /usr/bin/sqlite3 has FTS5; the Android SDK one on PATH does NOT and fails with
# "no such module: fts5" when the record triggers fire. Always call /usr/bin/sqlite3 explicitly.
node scripts/seed-export-demo.mjs 120 > /tmp/seed.sql

# iOS simulator: the app's database is a host file. Stop the app first.
xcrun simctl terminate booted com.ashishd751.medicalhistory
IOSDB="$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)/Documents/SQLite/medical-history.db"
/usr/bin/sqlite3 "$IOSDB" < /tmp/seed.sql
/usr/bin/sqlite3 "$IOSDB" 'select count(*) from record;'
xcrun simctl openurl booted "medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"

# Android emulator: pull, seed on the host, push back (there is no sqlite3 binary in the image).
PKG=com.ashishd751.medicalhistory
adb shell am force-stop $PKG
mkdir -p /tmp/androiddb
adb exec-out run-as $PKG cat files/SQLite/medical-history.db > /tmp/androiddb/medical-history.db
# Pull the WAL as well: a transaction committed just before the force-stop lives there, and a copy
# of the main file alone reads as the old data (this cost a confusing "the restore did nothing" in
# Phase 5). Delete the pair before pushing a fresh database.
adb exec-out run-as $PKG cat files/SQLite/medical-history.db-wal > /tmp/androiddb/medical-history.db-wal
/usr/bin/sqlite3 /tmp/androiddb/medical-history.db < /tmp/seed.sql
adb shell "run-as $PKG sh -c 'cat > /data/user/0/$PKG/files/SQLite/medical-history.db'" \
  < /tmp/androiddb/medical-history.db
adb shell "run-as $PKG rm -f /data/user/0/$PKG/files/SQLite/medical-history.db-wal \
  /data/user/0/$PKG/files/SQLite/medical-history.db-shm"
```

Two traps: the quotes around the device command matter (without them the redirect runs as `shell`
and fails with "Permission denied"), and the `-wal`/`-shm` files must go or the app replays them over
the pushed database.

## 7c. Pulling and checking an exported PDF (Phase 4)

`brew install poppler` gives `pdfinfo`, `pdftotext` and `pdftoppm`.

```bash
# iOS
IOS_DATA="$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)"
cp "$IOS_DATA/Library/Caches/exports/medical-history-<name>-<date>.pdf" /tmp/export.pdf

# Android
adb exec-out run-as com.ashishd751.medicalhistory \
  cat /data/user/0/com.ashishd751.medicalhistory/cache/exports/medical-history-<name>-<date>.pdf \
  > /tmp/export.pdf

pdfinfo /tmp/export.pdf | grep -E 'Pages|Page size'    # A4: 842x595 landscape, 595x842 portrait
pdftotext -layout /tmp/export.pdf /tmp/export.txt
grep -c 'DATE' /tmp/export.txt                          # one header row per page
grep -c 'Informational only' /tmp/export.txt            # one footer per page
pdftoppm -r 70 -png -f 2 -l 2 /tmp/export.pdf /tmp/page2 # then LOOK at /tmp/page2-02.png
```

Check on both platforms: the header row on **every** page, no row split across a page boundary (a
page that starts with a row instead of the header is a split), DD/MM/YYYY dates, a dash for an empty
cell, `<b>`/`&`/quotes shown literally, the long word wrapped inside its cell, Hindi and emoji
rendered, and Arabic right-to-left inside its cell.

The generation time and page count are logged by the service (counts and timings only, never data):

```
LOG  [info] PDF generated {"columns": 6, "elapsedMs": 3315, "pages": 72, "records": 1000}
```

`pages` is correct on iOS and **always 1 on Android** (a known `expo-print` quirk, ADR-048); trust
`pdfinfo`, not the log, on Android.

## 8. No camera, no network

## 8. No camera, no network

```bash
# Android: the installed app must not request the camera
adb shell dumpsys package com.ashishd751.medicalhistory | grep -i camera      # prints nothing
# iOS: no camera usage string in the built Info.plist
plutil -p ios/MedicalHistory/Info.plist | grep -i camera                     # prints nothing
```

Before a release build, repeat the pick-and-save flow in airplane mode: everything except the
optional Phase 9 engine must work with the radio off.

## 9. Phase 1 smoke test (5 minutes, after any change)

1. Fresh install: onboarding asks for name, date of birth and sex, then height/weight, then the
   optional health basics; finishing lands on Home with a derived BMI.
2. Create a record with a doctor, symptoms, a medication, a reading and BP; save; reopen it.
3. Records tab: search a symptom fragment (three or more letters), use the type and period filters,
   and scroll past the first 25 rows.
4. Edit the record, change the date, save; the timeline re-sorts.
5. Delete the record; Home's snapshot and the timeline update.

## 10. Leaving the devices as you found them

```bash
# Android: remove pushed fixtures
adb shell rm -f /sdcard/Pictures/<file> /sdcard/Download/<file>

# iOS: terminate the app (the simulator's photo library keeps anything added with addmedia)
xcrun simctl terminate booted com.ashishd751.medicalhistory
```

Delete any synthetic record through the app so its files go too, discard drafts so `staging/` is
empty, and restore any font scale, density or appearance you changed.

## 11. Known gaps at the end of Phase 3

- **There is no end-date UI for medication yet.** `medication.end_on` and the "current medication"
  rule exist and are tested, but no screen sets an end date; the device check wrote it into SQLite.
- **iOS photo-picker selection under Maestro.** The picker now presents (it did not in Phase 2), but
  the dev client's floating menu button intercepts taps inside it, so the Android path is the one
  verified end to end. A manual pass on the simulator is still needed.
- At the largest iOS accessibility text size the "Glucose" kind pill ellipsises to "Glu co…" and the
  record form's "Vitals · Height (cm)" label truncates. Both are for the Phase 8 accessibility audit.
- Pinch-zoom is not measurable with Maestro; double-tap and pan are the practical checks.
- At the largest accessibility text size a record-row badge can wrap (deferred to the Phase 8
  accessibility audit).

- A large text size (Android: Settings → Display → Font size) should not clip the section titles.

## 12. Manual checklist — PDF export (Phase 4)

Run each item on **both** platforms and record the result (the Phase 4 results are in
`docs/PHASE4-PROGRESS.md`). Use the seeded synthetic data of section 7b.

1. **Defaults.** Home → Export PDF → Generate and share. The share sheet appears and can be
   cancelled; the PDF has FR-10's six columns, newest record first, the profile header and the footer.
2. **Custom columns.** Add Type, Medications, Vitals and Facility. Past five columns the note under
   the picker says landscape and the PDF is `842x595`; remove down to five and it is `595x842`.
3. **Sort flip.** Oldest first reverses the order in the PDF.
4. **Filters.** A period preset and a record-type filter change both the live count and the PDF; a
   filter with no matches disables the button and explains why.
5. **Volume.** 1, 100+ and 1,000 records: generation time, UI responsive, no crash, headers on every
   page, no split rows.
6. **Text.** Hindi, emoji, a long unbroken word, `<b>`, `&` and quotes render safely and wrap.
7. **Units.** Switch to imperial (Settings) and export: the header, vitals and readings use lb/ft/°F,
   and the stored metric values are unchanged.
8. **Profile header.** Values match Home and Profile, including a BP date and current medication.
9. **Persistence.** Relaunch: columns, sort order and filters are remembered; a corrupted
   `settings.exportPreferences` row falls back to the defaults.
10. **Cleanup.** After an export and a relaunch, `cache/exports/` is empty (the log line
    `Removed earlier PDF exports` proves it; see section 7c for the path).
11. **Appearance and sizes.** iOS dark and light with accessibility XL text, Android light at 360 dp
    with font scale 1.3: the export screen's controls and pinned footer do not clip. The PDF is
    always white and print-sized, whatever the theme.
12. **Regression smoke.** Section 9's five-minute smoke, plus a Phase 3 record that changes weight
    still shows the "Profile updated" sheet.

## 13. Manual checklist — backup and restore (Phase 5)

Run every item on **both** the iOS simulator and the Android emulator and write the result in
`docs/PHASE5-PROGRESS.md`. Two items need two devices; everything else can be done on one by clearing
the app's data.

### 13a. Moving a backup between devices (the host is the relay)

1. Seed both devices with synthetic data: `node scripts/seed-export-demo.mjs` (see section 7a), then
   attach two files to one record so the archive carries bytes.
2. Create a backup on the **source** device (Home → Back up → Create backup) and cancel the share
   sheet.
3. Pull the archive to the host:
   - Android: `adb shell run-as com.ashishd751.medicalhistory cat cache/backups/<file>.zip > out.zip`
   - iOS: `cp "$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)/Library/Caches/backups/<file>.zip" out.zip`
4. Inspect it before trusting it:
   `unzip -l out.zip`, `unzip -p out.zip manifest.json | python3 -m json.tool`,
   `unzip -p out.zip data.json | head -c 400`, and check a file with
   `unzip -p out.zip attachments/<person>/<record>/<file> | shasum -a 256` against the manifest.
   There must be **no** `record_fts`, `settings.recordDraft` or `settings.activePersonId` in
   `data.json`.
5. Push it to the **target** device: Android `adb push out.zip /sdcard/Download/` (pick it from
   Downloads); iOS drag the zip onto the Simulator window and save it to "On My iPhone".
6. On the target: Home → Back up → Restore a backup → choose the file → the preview must match the
   manifest's counts → Replace (or Merge) → the result summary → Home shows the data.

### 13b. The checklist

1. **Create.** The counts on the Backup screen match the database (`SELECT COUNT(*)` on `record` and
   `attachment`). After Create, the share sheet offers `medical-history-backup-YYYYMMDD-HHmm.zip`;
   cancel it and the screen says "Last backup created …".
2. **Inspect on the host.** Section 13a step 4.
3. **Replace on the same phone.** Delete a record, restore Replace, the record returns; profile,
   settings and attachment hashes match what the host saw.
4. **New phone.** `adb shell pm clear com.ashishd751.medicalhistory` (Android) or uninstall + reinstall
   the dev build (iOS). Open the app, choose **"I already have a backup"**, restore, and land on Home
   with everything and no onboarding.
5. **Merge.** Into a phone that already holds some of the same records plus extra ones: no duplicates,
   and the added/skipped counts in the summary are right.
6. **Cross-platform.** iOS → Android and Android → iOS; record counts, attachment hashes, profile and
   the unit setting survive.
7. **Rejections, each with nothing changed (verify with row counts):** a flipped byte, a truncated
   zip, a PDF renamed `.zip`, a zip containing `../evil`, and a backup claiming a future
   `schemaVersion`. Every one shows a friendly message and `SELECT COUNT(*)` is unchanged.
8. **Kill during import.** Force-stop the app mid-import of a large backup and relaunch: the data is
   entirely old or entirely new, never half.
9. **Search after restore.** Searching a symptom mid-word (`heada` for "headache") still finds records.
10. **Volume.** 1,000 records and 100 attachments: record the time for Create and for Replace, that
    the UI stays responsive, and that the app does not crash.
11. **Passphrase (only if it ships).** A wrong password gives its own message; an archive made on one
    OS opens on the other (ADR-059 is explicit that this is unverified).
12. **Reminder card.** With no backup it appears on Home; edit `settings.lastBackupAt` to more than 30
    days ago (`update app_setting set value = '<ms-31-days>'`) and it appears again after a relaunch;
    after a backup it is gone. It is a card, never a notification.
13. **Appearance and sizes.** iOS dark and light with accessibility XL text, Android light at 360 dp
    with font scale 1.3: the Backup screen and the restore wizard do not clip, including with the
    keyboard open on the password field.
14. **Regression smoke.** Section 9, plus: attach an image and delete the record; export a PDF; a
    Phase 3 weight change still shows the "Profile updated" sheet; and generated archives are gone
    from the cache after a relaunch.

**What cannot be automated.** The system document picker is outside the app's accessibility tree on
both platforms, so "choose the zip from Files/Downloads" is a manual step; a Maestro flow can cover

## 13c. Scan flows and the handwriting checks (Phase 6/7)

The two scan flows need a document, and it must be synthetic. Generate it, then put it where each
platform's picker looks:

```bash
node scripts/make-scan-fixture.mjs --out .maestro/fixtures
adb push .maestro/fixtures/lab-fixture.pdf .maestro/fixtures/rx-fixture.pdf /sdcard/Download/

# iOS: the Files app's "On My iPhone" storage is a directory inside the simulator's container
D=~/Library/Developer/CoreSimulator/Devices/$UDID/data/Containers/Shared/AppGroup/*/'File Provider Storage'
cp .maestro/fixtures/*.pdf $D/
```

```bash
maestro --device emulator-5554 test .maestro/scan/handwriting-review.yaml
maestro --device emulator-5554 test .maestro/scan/upload-and-review.yaml
# the same two on the simulator UDID
```

`handwriting-review.yaml` walks the warning, the gate, a scrim dismissal that saves nothing, a removed
reading's chip and the discard dialog; `upload-and-review.yaml` walks a full save. **`rx-fixture.pdf`
carries vitals and a blood group**, so it is also the document for the A4/A5 walk-through: save it with
the profile's blood type set to something else and the "Change blood type?" question appears; change the
group in Profile first to force that.

### Reading the draft out of a device (this is how T3/T4 were checked)

A scan that has not been saved lives only in `app_setting` (`draft.record`), so the fields, the
handwriting verdict and the override can be read directly:

```bash
# Android
adb exec-out run-as com.ashishd751.medicalhistory cat files/SQLite/medical-history.db > /tmp/and.db
adb exec-out run-as com.ashishd751.medicalhistory cat files/SQLite/medical-history.db-wal > /tmp/and.db-wal
# iOS
APP=$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)
cp "$APP/Documents/SQLite/medical-history.db" /tmp/ios.db
cp "$APP/Documents/SQLite/medical-history.db-wal" /tmp/ios.db-wal

sqlite3 /tmp/and.db "select value from app_setting where key='draft.record';" | python3 -m json.tool | less
sqlite3 /tmp/and.db "select name, source, reviewed_at from medication order by rowid desc limit 5;"
sqlite3 /tmp/and.db "select kind, v1, v2, measured_on from measurement order by rowid desc limit 5;"
sqlite3 /tmp/and.db "select role, handwriting_likely from attachment order by created_at desc limit 2;"
```

Pull the `-wal` too, or you will read stale rows. `reviewed_at` NULL means nobody confirmed that value;
`handwriting_likely` NULL means the page was never read by the detector.

### Two traps that cost time

- Maestro's `text:` also matches **accessibility labels**, and the first match wins. Android's
  DocumentsUI grid puts a `Preview the file <name>` badge above the name, so `.*<name>.*` taps the badge
  and opens a PDF viewer — which looks exactly like a slow scan. Anchor it: `^<name>.*`.
- A tap at `50%,6%` is inside iOS's status bar, so it never reaches a dialog's scrim. Use `50%,20%`.

## 14. Measuring handwriting detection and field accuracy on the real samples (Phase 7)

`app/dev/measure.tsx` is a developer-only screen (route `/dev/measure`, linked from nowhere) that reads
every image and PDF in the app's `Documents/measure/` folder, runs the platform engine over each one
(PDFs rasterised, first three pages), scores the page with `assessHandwriting` twice — signals only, and
with the prescription fallback — parses it with the prescription parser, and writes
`measure/report-<engine>.json` beside them. It is how the tables in ADR-071 (the detector) and ADR-080
(field accuracy and timings) were produced. Each row carries the timings (`prepareMs`, `rasterizeMs`,
`recognizeMs`, `parseMs`), the line-confidence stats, and the medicines as objects — the raw token, the
corrected name, the candidates, dose, frequency and duration — so both questions can be answered from
one run.

Open it on a running dev client: `xcrun simctl openurl booted "medicalhistory://dev/measure"` /
`adb shell am start -a android.intent.action.VIEW -d "medicalhistory://dev/measure"`. It starts on mount.

```bash
# iOS: copy the labelled samples into the simulator's app container
IOS=$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)
mkdir -p "$IOS/Documents/measure"
cp private-samples/*.jpeg private-samples/*.JPG private-samples/*.png private-samples/*.pdf \
  "$IOS/Documents/measure/"

# Android: push, then copy into the app's own storage (no permissions needed)
adb push private-samples/. /data/local/tmp/samples/
adb shell "run-as com.ashishd751.medicalhistory mkdir -p files/measure"
adb shell "run-as com.ashishd751.medicalhistory sh -c \
  'cp /data/local/tmp/samples/*.jpeg /data/local/tmp/samples/*.JPG \
      /data/local/tmp/samples/*.png /data/local/tmp/samples/*.pdf files/measure/'"

# Open the harness (the bundle must already be loaded, so start the app first)
xcrun simctl openurl booted 'medicalhistory://dev/measure'
adb shell am start -a android.intent.action.VIEW -d 'medicalhistory://dev/measure'

# Read the report (Android has no adb pull into run-as, so cat it)
cat "$IOS/Documents/measure/report-apple-vision.json"
adb shell "run-as com.ashishd751.medicalhistory cat files/measure/report-ml-kit.json"

# Afterwards: remove the samples from both sandboxes
rm -rf "$IOS/Documents/measure"
adb shell "run-as com.ashishd751.medicalhistory rm -rf files/measure"
adb shell rm -rf /data/local/tmp/samples
```

The labels (which sample is handwritten) live only in the git-ignored `private-samples/LABELS.md`; the
report files must never be committed, because they name real files and real documents.

### Field accuracy and timings (T8, ADR-080)

Pull both reports into one directory and compare them with the transcribed answer sheet:

```bash
mkdir -p /tmp/measure
cp "$IOS/Documents/measure/report-apple-vision.json" /tmp/measure/
adb shell "run-as com.ashishd751.medicalhistory cat files/measure/report-ml-kit.json" \
  > /tmp/measure/report-ml-kit.json

node scripts/scan-accuracy.mjs \
  --answers private-samples/answers.json \
  --reports /tmp/measure
```

`private-samples/answers.json` is the label sheet's own answers, one row per medicine (`name`, `dose`,
`perDay`), written by hand from `LABELS.md`; it stays git-ignored with the samples. The script prints
**counts and medians only** — per engine: names as read (before the formulary), names after correction,
top-3 coverage, printed doses and frequencies, invented rows, how many names the matcher changed and how
many of those were right, OCR and rasterising time per page, and the printed-page line confidence — which
is exactly the shape that can be pasted into an ADR.

### A fresh Android install with no text model (A6)

Use a **second** AVD built on a `google_apis` image (no Play Store, no network) rather than clearing
Google Play services on the emulator you test scans on — `pm clear` would leave that device without an
OCR model and, offline, no way to get one back:

```bash
$ANDROID_HOME/emulator/emulator -avd mht_api36 -no-window -no-audio -no-boot-anim -no-snapshot \
  -gpu swiftshader_indirect &
until [ "$(adb -s emulator-5556 shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 2; done
adb -s emulator-5556 install -r <the base.apk pulled from the working emulator>
adb -s emulator-5556 reverse tcp:8081 tcp:8081
adb -s emulator-5556 push .maestro/fixtures/rx-fixture.pdf /sdcard/Download/
maestro --device emulator-5556 test .maestro/scan/no-model.yaml
```

Home → Back up → Create → share sheet → cancel only.
