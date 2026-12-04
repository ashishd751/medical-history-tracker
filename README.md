# Medical History Tracker

A private, offline medical-history app for one family. Everything stays on the device: no backend,
no account, no analytics, no camera, no notifications.

**Status:** Phase 5 (backup and migration) built: Home's **Back up** button opens a screen that shows
what the archive will contain and creates `medical-history-backup-YYYYMMDD-HHmm.zip`, which is handed
to the share sheet and removed from the cache at the next launch. **Restore a backup** inspects a zip
(entry-name safety, format/schema versions, Zod, `dataSha256`, per-file SHA-256), previews it, and
either replaces everything in one transaction with a directory swap and rollback or merges the rows
this phone is missing. On a new phone, onboarding offers "I already have a backup" and lands on Home
with everything restored. Home also shows an in-app reminder when records exist and the last archive
is missing or over 30 days old. Verified on the iOS simulator **and** the Android emulator: create,
host inspection, Replace, the new-phone path, Merge and post-restore search pass on both, and the
archive was refused cleanly for a truncated zip, a `../evil` entry and a future schema version. Still
open: an Android-made archive restored on iOS, the rejections on iOS, kill-during-import, device
volume, the passphrase on iOS, and the dark/XL appearance checks — the per-item table is in
`docs/PHASE5-PROGRESS.md`. See `docs/DECISIONS.md` (ADR-052 to ADR-060).

Phase 4 (PDF export) is complete: the Export PDF screen picks a person, a period and record types,
chooses the columns (FR-10's six by default, thirteen available) and the sort order, shows a live
count from the same predicate the PDF uses, and generates an A4 PDF that is renamed, handed to the
share sheet and deleted at the next launch. Headers repeat on every page (the document is paginated
explicitly, because iOS does not repeat `thead`), no row splits, and 1,000 records export to 72 pages
in ~3 s on both platforms. See `docs/PHASE4-PROGRESS.md` for the task-by-task evidence.

Phase 3 (profile and measurements) is complete: the profile is derived from the newest measurement of
each kind, a "Profile updated" sheet with Undo follows every save, a recorded blood type is only
replaced after confirmation, and the Profile screen has a measurement history with a trend and
standalone measurements. Phases 1 and 2 are complete: manual records with search and filters, and
attachments with a relative-path file store, a startup sweeper and a zoomable viewer.

**Current medication** is listed on the Profile screen, one tap from being stopped: a confirmation
marks the course `stopped` from today and leaves the record it came from untouched (ADR-073). Home is a
read-only summary — snapshot card, backup reminder and recent records.
**Scan to fill (Phases 6 and 7)** turns a photograph or a PDF of a prescription or a lab report into a
**pre-filled record form for review** — never a silent save. The platform OCR engine reads it on the
device (Apple Vision on iOS, ML Kit on Android: the first Android read may need the internet once so
Google Play services can install its language model — the app itself never calls out). Medicines are
matched against a bundled formulary (RxNorm's prescribable names plus ~24.7k Indian brands, ADR-069,
ADR-072), and a name the matcher is unsure of is offered as up to three tappable candidates beside the
literal **As read** token rather than guessed (ADR-076). Every pre-filled value carries a **Check** chip;
a row read from a scan that nobody confirms says so in the record ("Read from a scan, not checked") and
one tap stamps it as reviewed (ADR-077). A page the device thinks is **handwritten** is flagged loudly
and cannot be saved without acknowledging it, because handwriting reads badly and a wrong dose is worse
than an empty field (ADR-071, ADR-074). Vitals printed on a page (BP, weight, height, pulse) pre-fill the
form and reach the profile like any other measurement (ADR-070).

- Node 24.3+ (or 22.13+), npm
- JDK 17 (`brew install openjdk@17`), `JAVA_HOME` exported
- Android Studio + Android SDK 37 (compileSdk), NDK 27.1.12297006, CMake 3.22.1
- Xcode 27.2+ with the iOS 27 SDK, CocoaPods 1.17+

See `docs/PHASE0-ENV.md` for the exact versions this project was built and verified with.

## Getting started

```bash
npm install
npm run start          # Metro with the dev client
npm run android        # local debug build + install
npm run ios            # local debug build + install
```

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run deps:check     # layer/dependency rules
npm run doctor         # expo-doctor
```

CI runs the same set on every push (`.github/workflows/ci.yml`).

## Documentation

| File                   | What it covers                                     |
| ---------------------- | -------------------------------------------------- |
| `AGENTS.md`            | Rules for contributors and AI agents               |
| `docs/ARCHITECTURE.md` | Layers, dependency rules, data invariants          |
| `docs/DECISIONS.md`    | ADRs for every non-obvious choice                  |
| `docs/PHASES.md`       | Phase plan and checklist                           |
| `docs/PRIVACY.md`      | What is stored, where, and what leaves the device  |
| `docs/PHASE0-ENV.md`   | Verified toolchain versions                        |
| `docs/TESTING.md`      | Manual test scripts for the simulator and emulator |

## Not committed, ever

`private-samples/` (real documents), signing material, backups. The repository is public and a
pre-commit hook blocks these, along with a wrong git identity.
