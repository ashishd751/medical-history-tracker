# Phase 5 progress — Backup and migration

Branch `feat/phase-5-backup`. One task, one commit. Every box below is ticked only when the task is
fully verified; evidence goes in the log at the bottom, one row per task.

Rules for the next session: read `AGENTS.md`, then this file, then only the files a task needs. The
first unticked box is where work resumes.

## Checklist

- [x] **T0** Branch, progress file, baseline gate
- [ ] **T1** Phase 4 closing checks (portrait, sort flip, filters, imperial, appearance, regression)
      — **not started.** Device-only work on the Phase 4 export screen; the session's remaining budget
      went to the Phase 5 code, which had none of the six unverified items' blockers to resolve.
- [ ] **T2** Height-aware PDF pagination — prove or disprove, then fix only if proven
      — **not started.** No heavy-content variant was seeded, so nothing is proven either way and
      `EXPORT_ROWS_PER_PAGE` is unchanged.
- [x] **T3** Domain: manifest/data schemas, versions, path safety, merge planner, file name, upgrades
- [x] **T4** Data: `backupRepository`, `replaceAll`/`mergeAll`, schema drift test, real-SQLite tests
- [x] **T5** Platform: `ZipArchiver` port + fake, `.zip` document picking, `FileStore` staging/swap
- [x] **T6** Backup service: staging, `data.json`, hashes, manifest, zip, share, `lastBackupAt`
- [x] **T7** Restore service: inspect, preview, Replace/Merge, atomic swap, rollback, round trip
- [x] **T8** UI: Home button, Backup screen, restore wizard, onboarding path, reminder card, strings
      — component behaviour proved in Jest only; **the screen has not been seen on a device** (T11).
- [ ] **T9** Stretch: passphrase protection (or skip with an ADR)
      — the service and UI are built and unit-tested, but AES-256 has **not** been exercised on either
      platform, so it is not ticked. ADR-059 states that explicitly.
- [ ] **T10** Maestro flow(s) for what is automatable
      — **not written.** `.maestro/README.md` records what a flow could cover (Home → Back up → Create →
      share sheet → cancel) and why the picker cannot be driven.
- [ ] **T11** Verification on iOS simulator **and** Android emulator
      — **not run.** No backup was created, inspected, restored or refused on either device. The
      simulator and emulator were already booted and left untouched; no device data was changed, so
      nothing needed restoring.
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
