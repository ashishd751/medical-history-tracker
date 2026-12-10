# AGENTS.md

Rules for any AI coding agent or human contributor working in this repository.

## Project

A private, **offline** medical-history tracker for one family. Expo SDK 58 / React Native 0.88,
TypeScript strict, Android + iOS only. No backend, no accounts, no analytics, no notifications,
**no camera**. All data stays on the device.

## Non-negotiables

1. **Never commit real medical data.** `private-samples/` is git-ignored and separately guarded by a
   pre-commit hook. All test fixtures must be synthetic (invented people, values, doctors).
2. **No camera.** `expo-image-picker` is configured with `cameraPermission: false` and
   `microphonePermission: false`, which inject `tools:node="remove"` into the Android manifest.
   Never add a dependency that requires camera access.
3. **No network calls.** Except the opt-in Tier 3 engine (Phase 9, off by default, per-upload consent).
   Never add analytics, crash reporting or telemetry.
4. **No OS notifications.** Warnings and confirmations are in-app banners, sheets and dialogs.
5. **TypeScript strict.** No `any` without a commented justification. No non-null assertions without
   a comment.
6. **This repo commits as `ashishd751@gmail.com`** (repo-local config). Global git identity belongs
   to the user's employer — never change global git config.
7. **Read the docs before using an API.** Installed versions are recent (SDK 58, RN 0.88, Zod 4,
   Paper 5). If memory and docs disagree, the docs win. Use the **new** `expo-file-system` API
   (`File`, `Directory`, `Paths`); `File.write()` is async in SDK 58, use `writeSync()` for the old
   behaviour.
8. **Privacy of real samples.** Real scans live only in the git-ignored `private-samples/` and on the
   user's devices. Never write a real filename, person's name, laboratory or clinic name, doctor's
   name, date or measured value from a real sample into a tracked file — not in docs, ADRs, tests,
   fixtures, comments or commit messages. Refer to them as "a real printed lab report" or "sample 3",
   and report **aggregate numbers only**. The pre-commit hook enforces a local list:
   `private-samples/.denylist` (one term per line, git-ignored, created by the owner) is read by
   `scripts/check-staged-secrets.sh`, which rejects a commit whose staged diff contains any term. The
   hook must keep working when that file is absent — a fresh clone has no private samples.

## Architecture rules (enforced by dependency-cruiser in CI)

```
Screens (app/)  ->  features/*  ->  domain (pure TS)  <-  data/
                        |                                  platform/
                        ->  ui/  <-
```

- `src/domain/` imports **nothing** from React, React Native, Expo or other layers. Pure TypeScript.
- `src/data/` imports `src/domain/` only (plus Drizzle / expo-sqlite / expo-file-system).
- `src/platform/` imports `src/domain/` types only; each capability is an interface with one impl.
- `src/ui/` imports nothing from `features/`, `data/`, `platform/`.
- `features/*` must not import each other's internals; share through `domain/` or `lib/`.
- `app/` routes only wire screens to features.

Run `npm run deps:check` after adding imports.

## Conventions

- **Never import `react-native-paper` directly** outside `src/ui/`. Features consume `src/ui`.
- One component per file, PascalCase files for components, camelCase for modules.
- Named exports everywhere; route files are the only default exports (framework requirement).
- User-facing strings live in `src/ui/strings.ts`.
- All database access goes through repositories; every write is transactional.
- **Never run `VACUUM`.** `record_fts` is keyed by `record.rowid`, and a renumbering would silently
  desynchronise the search index. After a bulk write that bypasses triggers (Phase 5 backup import),
  call `rebuildSearchIndex(db)` from `src/data` (ADR-023).
- All file I/O goes through `src/data/fileStore.ts` and returns `Result`.
- **Backup coverage is part of every migration.** A new column must be added to
  `src/domain/backup/tables.ts`; `backupDrift.test.ts` fails until it is, so a schema change cannot
  silently drop data from backups (ADR-052). An older archive is upgraded through that same table's
  `whenMissing` value, never by guessing.
- Store **relative** attachment paths in SQLite, never absolute URIs.
- **Scanning.** A screen never talks to an OCR engine. `scanService.scanDocument()` is the only entry
  point, it returns an `ExtractionResult`, and the scan's own handwriting verdict
  (`assessHandwriting`) travels with it. The draft it writes is the _only_ channel into the form.
- **The handwritten warning is never a silent pass.** It is cleared by "I've checked everything" or by
  the user's switch, nothing else; every pre-filled value on a flagged page stays chipped until it is
  confirmed, and Save is gated on both. Do not add a dismiss affordance, an auto-timeout or a
  "don't show again" to it (ADR-074).
- **`assets/formulary/formulary.json` is generated.** Change `scripts/build-formulary.ts` and re-run it;
  never hand-edit the JSON, and keep the licence and source entries inside the file (ADR-072).
- **Navigation after a scan goes through `openRecordForm`** (ADR-079). Pushing `/record/new` straight
  from `/scan` after a picker leaves a blank root view on iOS.
- **Device fixtures for the scan flows are generated**, not committed: `node
scripts/make-scan-fixture.mjs --out .maestro/fixtures` (`.maestro/fixtures/` is git-ignored). A real
  scanned page must never end up in a flow.
- Attachment work goes through `src/features/records/attachments/attachmentService.ts`: pick → stage
  in `staging/<draftId>/` → move on save → delete after commit. The startup sweeper reconciles files
  with rows; do not delete files inline anywhere else (ADR-033, ADR-034).
- Dates without time are `YYYY-MM-DD` strings in storage; never round-trip them through UTC. Render
  them for users as **`DD/MM/YYYY`** (use `formatDisplayDate` from `src/lib/dates.ts`). Never show a
  raw ISO date in the UI.
- Measurements are stored in metric; convert only at display time.

## Releasing

- **Android APK:** `npm run release:android` — it reads the four `MHT_*` signing values from
  `~/mht-keys/release.env` (outside the repo, mode 600), builds, **refuses a debug-signed APK**,
  prints permissions and the checksum, and copies the artifact to `~/Desktop`. Never export the
  variables by hand and never commit a keystore or its password (ADR-088, `docs/RELEASE.md`).
- **iOS:** Release build for the simulator is unsigned and can be built and installed locally; a real
  iPhone needs the owner's Apple ID in Xcode (Personal Team) plus **Trust** and **Developer Mode** on
  the phone, and the build expires after 7 days. See `docs/RELEASE.md` §4.
- **Versioning:** `expo.version`, `expo.ios.buildNumber` and `expo.android.versionCode` in `app.json`
  move together; `versionCode` must increase for every Android update.
- **After any `app.json` change** (bundle id, plugins, icons, version) run
  `npx expo prebuild --no-install` and, on macOS, `cd ios && pod install` — then rebuild.

## Before every commit

```bash
npm run typecheck && npm run lint && npm test
```

Never claim a check passed without running it. Conventional Commits only (`feat:`, `fix:`, `chore:`,
`test:`, `docs:`, `refactor:`).

## Phase discipline

Work one phase at a time from `docs/PHASES.md`. At the end of a phase, produce a gate report and
**stop**. Do not start the next phase without explicit approval.
