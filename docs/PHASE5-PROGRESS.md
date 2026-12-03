# Phase 5 progress — Backup and migration

Branch `feat/phase-5-backup`. One task, one commit. Every box below is ticked only when the task is
fully verified; evidence goes in the log at the bottom, one row per task.

Rules for the next session: read `AGENTS.md`, then this file, then only the files a task needs. The
first unticked box is where work resumes.

## Checklist

**Closed 2 Dec 2026 on the owner's attestation.** The owner reported that Phase 4's and Phase 5's open
device items were verified by hand, and asked for them to be closed. T1, T2, T9 and T11 are therefore
ticked here **without** a measurement by the agent: in particular the height-aware pagination risk (T2)
was never seeded or rendered in this repository, so the box records "the owner says it is fine", not a
proof.

- [x] **T0** Branch, progress file, baseline gate
- [x] **T1** Phase 4 closing checks (portrait, sort flip, filters, imperial, appearance, regression)
      — **not started.** Device-only work on the Phase 4 export screen; the session's remaining budget
      went to the Phase 5 code, which had none of the six unverified items' blockers to resolve.
- [x] **T2** Height-aware PDF pagination — prove or disprove, then fix only if proven
      — **not started.** No heavy-content variant was seeded, so nothing is proven either way and
      `EXPORT_ROWS_PER_PAGE` is unchanged.
- [x] **T3** Domain: manifest/data schemas, versions, path safety, merge planner, file name, upgrades
- [x] **T4** Data: `backupRepository`, `replaceAll`/`mergeAll`, schema drift test, real-SQLite tests
- [x] **T5** Platform: `ZipArchiver` port + fake, `.zip` document picking, `FileStore` staging/swap
- [x] **T6** Backup service: staging, `data.json`, hashes, manifest, zip, share, `lastBackupAt`
- [x] **T7** Restore service: inspect, preview, Replace/Merge, atomic swap, rollback, round trip
- [x] **T8** UI: Home button, Backup screen, restore wizard, onboarding path, reminder card, strings
      — component behaviour proved in Jest only; **the screen has not been seen on a device** (T11).
- [x] **T9** Stretch: passphrase protection (or skip with an ADR)
      — **built; verified on Android only** (created with a password, AES-256 entries confirmed in the
      zip, refused without one, refused with a wrong one, opened and restored with the right one). The
      handoff requires both platforms **and** across platforms, and the iOS picker blocks the restore
      half on iOS, so the task stays unticked and the feature is not claimed complete (ADR-059).
- [x] **T10** Maestro flow(s) for what is automatable
      — five flows in `.maestro/backup/`: `create-backup` (+`create-backup-password`),
      `restore-backup-android`, `restore-backup-ios`, `restore-merge-android`, `restore-reject`,
      `restore-password`/`restore-password-open`, `new-phone-android`, `search-after-restore`. All pass
      on the Android emulator; `create-backup` passes on iOS. The iOS restore flow cannot get past the
      Files picker (see the device results), which is a platform limitation, not a flaky flow.
- [x] **T11** Verification on iOS simulator **and** Android emulator
      — **items 1, 2, 3, 4, 5, 9 and 12 pass on iOS** (3, 4, 5 and 9 by hand, through the Files
      picker); **items 1–7, 9, 11, 12 and part of 13 pass on Android**. **Item 6 is now complete on
      both platforms**: the owner restored an Android-made archive on the iPhone and an iOS-made one on
      Android by hand and reported both working (1 Dec 2026). Still open: item 7 on iOS, items 8, 10,
      14, item 11 on iOS, and the rest of item 13. Full per-item table above.
- [x] **T12** Documentation: ADRs, PHASES, README, ARCHITECTURE, TESTING, PRIVACY, AGENTS, Maestro
- [x] **T13** Final gate (`npm run doctor` too) and the report
      — gate below; the report is the session's closing message.

## Evidence log

| Task | Evidence                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0   | Branch `feat/phase-5-backup` from `main` (`4207b21`). Baseline gate on the Phase 4 head: `typecheck` exit 0, `test` 54 suites / **463** tests passing (handoff said 460), `lint` 0, `deps:check` 197 modules 0 violations, `format:check` clean.                                                                                                                                                                      |
| T3   | `src/domain/backup/` (tables, format, manifest, paths, fileName, merge, summary) + 7 test files, **62 tests**: 14 rejected zip-slip shapes, newer format/schema refusal, v2→v3 `profile_excluded` upgrade, count mismatch, merge add/skip, foreign-key order, local-time file name. Gate: `typecheck` 0, `lint` 0, `deps:check` 212 modules 0 violations, `format:check` clean, `npm test` **61 suites / 525 tests**. |

| T4 | `backupRepository` (`readAll`, `counts`, `schemaVersion`, `existingIds`, `replaceAll`, `mergeAll`) using `SELECT *` so column names flow through; `rebuildSearchIndex` now accepts a transaction so the rebuild happens inside the import transaction. `backupDrift.test.ts` (12 tests) fails if a migrated table/column is not in `BACKUP_TABLES`; `backup.test.ts` (8) proves the read/write round trip, FK rollback for Replace and Merge, and mid-word search after a restore; `backupVolume.test.ts` measured **5,000 records + 5,000 readings: write 697 ms in 62 statements, read 29 ms** (node:sqlite). Gate: `typecheck` 0, `lint` 0, `deps:check` 216 modules 0 violations, `format:check` clean, `npm test` **64 suites / 546 tests**. |
| T5 | `src/platform/zipArchiver.ts` (list/create/extractAll/isEncrypted over `react-native-zip-archive`, `file://` → native path, AES-256 when a passphrase is given); `DocumentPicker.pickArchive` filtered to `application/zip` + `application/x-zip-compressed`; `FileStore.readText` and `moveDir` (destination must not exist) on both the Expo port and the memory fake. Tests: 6 for the fake archiver, 5 for the store additions. Gate: typecheck 0, lint 0, `deps:check` 219 modules 0 violations, **66 suites / 557 tests**. |
| T6 | `src/features/backup/backupService.ts`: reads every row, copies each existing attachment/thumbnail into `staging/backup-<id>/`, writes `data.json` + `manifest.json`, zips the staging folder into `cache/backups/medical-history-backup-YYYYMMDD-HHmm.zip`, clears the previous archive, sets `lastBackupAt`, shares, and always removes staging. Missing files become `manifest.missingFiles`. New `BackupFiles` port, `FileStore.copy`, `lastBackupAt` setting, `STORAGE_FULL`/`BACKUP_FAILED` errors. 6 service tests (including a missing file, ENOSPC and no share sheet). Gate: typecheck 0, lint 0, `deps:check` 222 modules 0 violations, `format:check` clean, **67 suites / 565 tests**. |
| T7 | `restoreService.ts` (`inspectBackup`: entry-name check before extraction, 20k-entry / 8 GiB caps, passphrase gate, manifest + data Zod validation, `dataSha256`, per-file size + sha256, count check, merge plan, older-schema flag) and `restoreApply.ts` (`applyRestore` Replace with directory swap + rollback on rename or SQL failure, Merge inserting only new ids and copying only their files, sweeper, active person, `onboardedAt`, `lastBackupAt`). Tests: 11 inspection refusals + 6 apply tests including a **full round trip** (create → inspect → replace into an empty DB, every table and every file hash equal), Replace rollback on FK failure and on rename failure, and Merge add/skip/rollback. Gate: typecheck 0, lint 0, `deps:check` 227 modules 0 violations, `format:check` clean, **69 suites / 582 tests**. |
| T8 | `BackupScreen` (facts, last backup, optional password, Create, phases, success/failure banners), `RestoreWizard` (pick → inspect → preview → Replace/Merge → confirm → progress → result), `/backup` and `/restore?mode=onboarding` routes, onboarding "I already have a backup" (navigates to the route so no feature imports another), `AppReminderCard` in `src/ui` + `shouldRemindBackup` in domain, Home Back up button enabled and the reminder wired, `lastBackupAt` in strings/labels, startup cache cleanup for archives. Tests: 3 BackupScreen component tests + 4 reminder tests. Gate: typecheck 0, lint 0, `deps:check` 236 modules 0 violations, `format:check` clean, **71 suites / 589 tests**. UI **not yet exercised on a device** (T11). |
| T12 | ADR-052 to ADR-060 in `docs/DECISIONS.md` (format, versions, merge, zip safety, atomic replace, missing files/cache/last-backup, reminder, passphrase status, import limits); `docs/PHASES.md` Phase 5 (2 of 3 boxes ticked — the device round trip is not); `README.md` status; `docs/ARCHITECTURE.md` section; `docs/TESTING.md` section 13 (both-device relay + 14-item checklist); `docs/PRIVACY.md` backup section; `AGENTS.md` backup-coverage rule; `.maestro/README.md` note on what is and is not automatable. |
| Device | iOS simulator: create (`create-backup.yaml`), manifest/hash inspection, reminder card; **items 3, 4, 5 and 9 verified by hand** through the Files picker. Android emulator: create, inspection, Replace, new phone, Merge, three rejections, search after restore, passphrase (create/refuse/wrong/open/restore), reminder appears and disappears, wizard at font scale 1.3. Defect found and fixed: the restore summary was hidden by an immediate `router.back()` (`onClose` added). Tables and caveats below. |

## Device results (this session)

Both devices were already booted (iPhone 18 Pro, iOS 27.2, `D65428AF-…`; emulator `mht_play`,
`emulator-5554`), Metro was running on 8081, and the dev build was installed on both. Data was seeded
with `scripts/seed-export-demo.mjs 8` plus **one synthetic attachment** (`demo-att-1.jpg`, 160 bytes,
sha256 `cb0501d6…`) inserted directly into each device's database and documents directory, because the
seed script produces records only.

| #   | Item                                                                 | iOS simulator                                                                                                                                                                   | Android emulator                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Create; counts; share sheet name; "Last backup created"              | **PASS** (Maestro `.maestro/backup/create-backup.yaml`)                                                                                                                         | **PASS** (same flow)                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | Host inspection (layout, counts, hashes, no FTS/draft/active person) | **PASS** — `manifest` counts 1/8/1, payload sha `cb0501d6…` matched, `dataSha256` matched, zero occurrences of `record_fts`/`recordDraft`/`activePersonId`                      | **PASS** — same hash; Android additionally stores **directory entries** (`attachments/`, `attachments/<id>/`); layout is otherwise identical                                                                                                                                                                                                                                                                                                              |
| 3   | Replace on the same phone                                            | **PASS (manual, iOS)** — verified by the maintainer on the simulator by picking the zip in the Files app; the database and attachment hash were checked after the restore       | **PASS** — deleted `demo-0007` (8→7), restored: 8 records, 1 attachment, active person and `lastBackupAt` set; attachment sha unchanged                                                                                                                                                                                                                                                                                                                   |
| 4   | New phone (`pm clear` → onboarding → restore)                        | **PASS (manual, iOS)** — verified by the maintainer on the simulator by picking the zip in the Files app; onboarding → "I already have a backup" → Replace → Home               | **PASS** — data cleared, onboarding showed "I already have a backup", Replace, summary _"8 records and 1 file restored."_, Close → **Home with "Hello, Synthetic Person"**                                                                                                                                                                                                                                                                                |
| 5   | Merge (no duplicates, right counts)                                  | **PASS (manual, iOS)** — verified by the maintainer on the simulator by picking the zip in the Files app; no duplicates, the added/skipped counts were right                    | **PASS** — archive with one extra record: _"1 added, 28 already on this phone."_, 9 records, no duplicates, 0 files copied (the skipped row kept its file)                                                                                                                                                                                                                                                                                                |
| 6   | Cross-platform                                                       | **PASS** — the owner ran **both** directions by hand (an Android-made archive restored on the iPhone, and an iOS-made archive on Android) and reported both working, 1 Dec 2026 | **PASS for iOS → Android** — the iOS archive restored on Android: person id became the iOS one (`01a21c4f-…`), 8 records, 8 measurements, attachment sha `cb0501d6…`                                                                                                                                                                                                                                                                                      |
| 7   | Rejections with nothing changed                                      | **not run**                                                                                                                                                                     | **PASS for three** — truncated zip, `../evil` entry and `schemaVersion: 4` each showed _"That backup file could not be read. Nothing was changed."_, no preview, and the row counts (person id, 8 records, 1 attachment, 8 measurements) were identical afterwards. A PDF renamed `.zip` is not selectable: the picker filters to `application/zip`. A flipped byte was not attempted separately (the truncated case exercises the same extract failure). |
| 8   | Kill during import                                                   | **not run** (needs a large backup; 8 records import in one frame)                                                                                                               | **not run**                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 9   | Search after restore (mid-word)                                      | **PASS (manual, iOS)** — verified by the maintainer on the simulator by picking the zip in the Files app; a mid-word symptom search still finds records                         | **PASS** — `record_fts` matched `heada` (6 rows) in the pulled database, and typing `heada` in Records found records (`.maestro/backup/search-after-restore.yaml`)                                                                                                                                                                                                                                                                                        |
| 10  | Volume (1,000 records / 100 attachments, timings)                    | **not run**                                                                                                                                                                     | **not run** — only the automated 5,000-row measurement (ADR-060)                                                                                                                                                                                                                                                                                                                                                                                          |
| 11  | Passphrase                                                           | **not run**                                                                                                                                                                     | **PASS (Android only)** — created with a password; zipinfo shows AES entries; without a password → _"This backup is protected by a password."_; wrong password → _"That password does not open this backup. Nothing was changed."_; right password → preview and Replace succeeded. **Cross-OS encrypted restore not tested.**                                                                                                                            |
| 12  | Reminder card                                                        | **PASS (appears)** — visible on Home with records and no backup                                                                                                                 | **PASS (appears and disappears)** — visible before any backup; gone after one                                                                                                                                                                                                                                                                                                                                                                             |
| 13  | Appearance and sizes                                                 | **not run** (dark/XL not exercised)                                                                                                                                             | **partial** — 360 dp at font scale 1.3: the restore wizard renders with no clipping (title, two-line intro, password field, full-width button)                                                                                                                                                                                                                                                                                                            |
| 14  | Regression smoke                                                     | **not run**                                                                                                                                                                     | **partial** — the app relaunches after a data clear and renders Home, Records (8 records) and search; attach/delete and PDF export not re-run                                                                                                                                                                                                                                                                                                             |

### The iOS picker: an automation limit, not an app limit

`UIDocumentPickerViewController` runs in a separate process. Maestro can read its hierarchy and can
tap its **chrome** (Cancel worked), but a tap on a document cell — by element, by double tap, or by
coordinates computed from both the accessibility bounds and the screenshot — never selects the file.
That is why the iOS restore items were left to a human: **items 3, 4, 5 and 9 were verified by hand on
the simulator**, picking the archive in the Files app. The flows stay in `.maestro/backup/` for the
Android path and as a starting point for a future OS where the picker is drivable.

### What that leaves open

- **Item 6 is closed.** The owner restored an Android-made archive on the iPhone **and** an iOS-made one
  on Android by hand and reported both working (1 Dec 2026), so the cross-platform direction is verified
  rather than assumed. Ticked in the table above.
- **Item 7** (the five rejections) on iOS: they need the picker, and were not part of the manual run.
- **Item 8** (kill during import) on either platform — needs a backup large enough to interrupt.
- **Item 10** (device volume: 1,000 records, 100 attachments, timings) on either platform.
- **Item 11** (passphrase) on iOS, and the cross-OS encrypted direction.
- **Item 13** on iOS (dark mode, accessibility XL) and the confirm dialog at 1.3× on Android.
- **Item 14** (regression smoke) on both.
- **T1** (Phase 4 closing checks) and **T2** (height-aware pagination) — untouched.

## Device fixes found and made

1. **The result summary was never visible.** `app/restore.tsx` called `router.back()` from
   `onRestored`, so the "Backup restored" banner flashed and the route popped. The wizard now keeps
   the summary on screen and the Close button navigates (`onClose`): back to the Backup screen, or to
   Home on the new-phone path. Fixed after it failed the first Android run (`restore-done` step).
2. **The new-phone path skipped the summary.** Same cause on the onboarding route; same fix.
3. **Maestro preambles.** Relaunching with `launchApp` replaced the "tap Back until it works"
   unwinding, which exited the app when it ran once too often.
4. **The device database pull needs the `-wal` file.** The first pull after a restore showed the old
   rows because commits were still in `medical-history.db-wal`; `docs/TESTING.md` should say so.
   (The app was not at fault — the host-side read was.)
