# Phase 6 progress — Scan to fill (printed documents)

Branch `feat/phase-6-scan`. One task, one commit. Every box below is ticked only when the task is
fully verified; evidence goes in the log at the bottom, one row per task.

Rules for the next session: read `AGENTS.md`, then this file, then only the files a task needs. The
first unticked box is where work resumes.

## Checklist

### Part A — debts

- [x] **T0** Branch, progress file, baseline gate
- [x] **T1** Restore crash-window recovery (journal, marker, recovery before the sweeper, crash tests)
- [ ] **T2** Phase 5 device checks (T9, T11 in `docs/PHASE5-PROGRESS.md`)
      — **not started.** Device-only work; the manual iOS script is owed to Ashu.
- [ ] **T3** Phase 4 device checks
      — **not started.**
- [ ] **T4** PDF pagination: prove or disprove, then fix only if proven
      — **not started.**
- [ ] **T5** Export-orientation decision (only if Ashu changes it)
      — no change was asked for, so nothing to apply.

### Part B — Phase 6

- [x] **T6** Domain: extraction contract, per-engine thresholds, confidence gate
- [x] **T7** Domain: analytes asset, `labParser`, `prescriptionParser`, `frequency`, `classifier`
- [ ] **T8** Formulary: build script, asset, matcher, synonyms, attribution
- [x] **T9** Platform: `RecognitionEngine` port, engine normalisers, all-pages PDF renderer, fakes
- [x] **T10** Scan service: pick → stage → rasterise → recognise → classify → parse → prefill
- [ ] **T11** UI: Add-sheet card, processing screen, review mode, save gate, `source`/`reviewed_at`
      — **not started.** This is the task that makes the feature visible; the card still says
      "Coming soon". Everything it needs now exists behind it (T9, T10, the domain from T6/T7).
- [ ] **T12** Maestro flows + the manual iOS script
- [ ] **T13** Verification on both simulator and emulator, accuracy table
- [ ] **T14** Documentation: ADRs, PHASES, README, ARCHITECTURE, TESTING, PRIVACY, AGENTS, Maestro
- [ ] **T15** Final gate (`npm run doctor` too) and the report

## Where this session stopped

Done and committed: **T6, T7, T9, T10** (domain contract, parsers, OCR port, scan service) plus T1
(restore journal) and its device checks. **T11 is the next task and the one that makes the feature
visible** — everything it consumes now exists behind it.

T11 is a single, large task; do it in this order so the app is never left half-wired:

1. **Wiring** — `src/features/records/scan/scanDeps.ts` building `{ attachments, engine, pdf, files }`
   from the real implementations (the same pattern as `backupDeps.ts`), plus `strings.scan.*` already
   in place.
2. **Entry** — `AddSheetContent` gains an `onUpload` prop; the card stops being disabled and the kind
   chooser (`AppChoiceGrid`: lab report / prescription / something else) opens before the picker.
   `app/` gets `/scan` and the Add sheet navigates to it with `personId` + a fresh `draftId`.
3. **Processing** — the screen runs `scanDocument` with `onProgress`/`isCancelled`, shows the phase
   copy (including Android's one-time model install), and on failure offers
   "Attach the file and fill in manually" and Cancel.
4. **Review** — the existing `RecordFormScreen` gains an optional extraction: banner, Check chips per
   field (`pendingCheckKeys`), pinned `AppZoomableImage` preview, collapsible recognised text, save
   gate via `AppDialog`, discard confirmation on back.
5. **Save** — rows carry `source: 'ocr'`, `reviewed_at` on confirmed values, `ocr_text` capped; the
   attachment moves through `attachmentService.moveIntoPlace`; blood group goes through
   `needsBloodTypeConfirmation`.
6. **Tests** — component tests for the chips/gate/dialog, then the 14-item device checklist.

Still deliberately open from earlier sessions: T2/T3 (Phase 4/5 device items), T4 (PDF pagination
proof), T8 (formulary), T12–T15.

## Device results (this session) — ADR-061 recovery on the real file system

Both devices were already booted (iPhone 18 Pro iOS 27.2 `D65428AF-…`; emulator `mht_play`,
`emulator-5554`), Metro was serving this branch on 8081, and the dev build was installed on both.
Baseline data: **iOS 9 records / 1 attachment / 8 measurements**, **Android 8 / 1 / 6**, attachment
sha `cb0501d6…` on both. Each `Documents` (iOS) and `files/` (Android) tree was copied to `/tmp/p6`
before anything was touched and restored byte-for-byte afterwards.

| #   | Scenario (state written on disk, then app relaunched)                                                    | iOS                                                                                                        | Android                                                     |
| --- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1   | **Boot on this branch** — no scenario files, just launch                                                 | **PASS** — Home, "Hello, Synthetic Person"                                                                 | **PASS** — same                                             |
| 2   | **Roll back**: journal + `old/attachments` with different bytes + swapped live folder + **no** marker    | **PASS** — live bytes became the saved copy (`OLD-COPY`), archive copy discarded, staging empty, 9 records | **PASS** — identical (`OLD-COPY`), staging empty, 8 records |
| 3   | **Roll forward**: journal + stale `old/` + committed live bytes + marker written in the same transaction | **PASS** — bytes stayed the committed copy, `old/` and staging deleted                                     | **PASS** — identical                                        |
| 4   | **Sweeper guard**: `staging/x/old/thumbs/…` with no journal                                              | **PASS** — kept                                                                                            | **PASS** — kept                                             |
| 5   | **Sweeper cleanup**: `staging/y/attachments/…` with no journal and no `old/`                             | **PASS** — deleted                                                                                         | **PASS** — deleted                                          |

Scenario 1 also proves the new `src/domain/index.ts` → `assets/analytes/analytes.json` import bundles
through Metro on both platforms, and that `recoverInterruptedRestore` runs at startup without throwing
on a real `Directory`/`File` implementation.

Two harness mistakes worth recording, because both looked like product failures for a minute:

- the first rollback attempt asserted on sentinel files with no `attachment` row — the **sweeper**
  correctly deleted them, so the assertion had to move to the bytes of a _referenced_ file;
- the first guard run sent "create the folders" and "relaunch the app" as two parallel shell commands,
  so the sweeper ran before the folders existed. Sequenced correctly, it passes. **The test harness
  was wrong, not the code.**

Still not exercised on a device: a full Replace through the wizard (which is what first writes the
marker through `replaceAll`), and everything in Phase 4/5's own open lists. Those are T2/T3.

### Reproducing the automated device checks

```bash
# iOS: document root
IOS=$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)/Documents
# Android: paths are relative to the app data dir, so always one quoted argument:
adb shell "run-as com.ashishd751.medicalhistory sh -c 'ls files'"

# Scenario 2 (roll back), iOS
xcrun simctl terminate booted com.ashishd751.medicalhistory
REL=01a21c4f-0987-7943-8e0b-000000000000/demo-0007/demo-att-1.jpg
S="$IOS/staging/restore-deviceA"; mkdir -p "$S/old/attachments"
cp -R "$IOS/attachments/." "$S/old/attachments/"
echo OLD-COPY > "$S/old/attachments/$REL"; echo FROM-ARCHIVE > "$IOS/attachments/$REL"
printf '%s' '{"restoreId":"t1","dirs":["attachments","thumbs"],"archiveDirs":["attachments"],"startedAt":1}' \
  > "$S/restore-journal.json"
xcrun simctl openurl booted "medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
# expect: cat "$IOS/attachments/$REL" → OLD-COPY, and $IOS/staging is empty
```

For roll-forward, add the marker to `app_setting` (`key='restore.completedId'`,
`value='"<restoreId>"'`) while the app is stopped. iOS has `/usr/bin/sqlite3` on the host; the Android
emulator has **no** `sqlite3`, so pull `files/SQLite/medical-history.db` (plus `-wal`), modify it on the
host, push it back and delete `-wal`/`-shm`.

## Manual checks for Ashu (this session's work)

Everything below is **repeatable by hand in a few minutes** and needs no test file. The automated
versions already pass on both platforms (table above); these are for you to see them yourself.

**A. The app still starts on this branch (30 s, both devices)**

1. With the dev build open, press `r` in the Metro terminal (or relaunch the app).
2. Expect Home with "Hello, Synthetic Person" and the same record count as before.
   A red screen mentioning `analytes.json` or `Unable to resolve` would be a bundling regression.

**B. A crash before the restore commit rolls back (2 min, either device)**

1. Quit the app fully (iOS: app switcher swipe; Android: `adb shell am force-stop
com.ashishd751.medicalhistory`).
2. Open a terminal and set `IOS=…/Documents` (see the block above) — or for Android prefix every path
   with `adb shell "run-as com.ashishd751.medicalhistory sh -c '…'"`.
3. Rename `attachments` to `staging/restore-manual/old/attachments`.
4. Create `attachments/` with a single file containing the word `WRONG`.
5. Write `staging/restore-manual/restore-journal.json` containing
   `{"restoreId":"manual","dirs":["attachments","thumbs"],"archiveDirs":["attachments"],"startedAt":1}`.
6. Do **not** add `restore.completedId` to `app_setting`.
7. Launch the app and wait for Home.
8. Expect: `attachments` is back with your real files, and the record's attachment **opens from
   Records** — that only happens if the recovery put the saved folder back, because the live folder
   held nothing but `WRONG`. `staging/restore-manual` is gone.

**C. A crash after the commit keeps the new files (2 min, either device)**

1. Repeat B with the folder named `staging/restore-manual2` and the live `attachments/` holding a
   sentinel file.
2. While the app is stopped, insert `app_setting` → key `restore.completedId`,
   value `"manual2"` (JSON string, quotes included). On iOS:
   `sqlite3 "$IOS/SQLite/medical-history.db" "insert or replace into app_setting(key,value) values('restore.completedId','\"manual2\"');"`
   Android has no `sqlite3`: pull `files/SQLite/medical-history.db` (+ `-wal`), edit on the host, push
   it back, delete `-wal`/`-shm`.
3. Launch. Expect: the live `attachments/` survives untouched, `staging/restore-manual2` is deleted.
4. Delete the `restore.completedId` row afterwards.

**D. Still manual, and not this phase's code**

- A real Replace through the wizard (which is the only path that writes the marker through
  `replaceAll`) — Phase 5 item 3, on iOS only reachable through the Files picker.
- Phase 5 items 7, 9, 11 and Phase 4 items 2, 3, 4, 7, 11, 12 — unchanged, listed in
  `docs/PHASE5-PROGRESS.md` and `docs/PHASE4-PROGRESS.md`.
- The Phase 6 scan checklist (section 6 of the handoff) has **nothing to test yet**: there is no
  Add-sheet card, no processing screen and no review form. It becomes runnable at T11.

## Assumptions taken without asking

1. **Ambiguous numeric dates are read day-first** (`02/11/2026` → 2 November). The app is used in
   India; a first number above 12 forces month-first, which is the only reading a US-format lab report
   can have. Recorded in `documentFields.ts` and tested both ways (ADR-063).
2. **The analyte dictionary ships no reference ranges.** A normal range differs by laboratory, sex and
   age, so a flag is derived only from the range printed on the document; with no range it stays
   `unknown`. Inventing a range would put a "normal" on a value nobody checked.
3. **Vitals are not extracted yet.** A weight or BP printed on a prescription does not become a
   measurement in this phase, because the extraction contract has no vitals field. Checklist item 9
   depends on it; recorded as open under T11/T13 rather than half-built.
4. **The classifier answers `other` when its two scores are within one point**, so the Add sheet
   pre-selects the neutral option instead of flipping a coin.

## Evidence log

| Task | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0   | Branch `feat/phase-6-scan` from `main` (`3b7501d`, the Phase 5 merge). Baseline gate on that head: `typecheck` 0, `lint` 0, `deps:check` 236 modules 0 violations, `format:check` clean, `npm test` **71 suites / 589 tests** — the handoff's figure confirmed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| T1   | `src/domain/backup/restoreJournal.ts` (journal schema, marker key, `decideRestoreRecovery`) + 8 tests; `src/data/restoreRecovery.ts` (roll forward / roll back, `isProtectedRestoreFolder`) wired into `startupSweep.ts` **before** the sweeper; `fileSweeper.ts` skips a staging folder holding a journal or `old/`; `backupRepository.replaceAll(rows, marker)` writes `restore.completedId` inside the import transaction; `applyRestore` journals the archive's folder list before the first rename. `restoreCrash.test.ts` kills the process at five stages (before the first rename, after both folders moved aside, mid-swap, inside `replaceAll`, after the commit) and asserts the end state is entirely old or entirely new; plus malformed-journal and foreign-marker cases. Gate: `typecheck` 0, `lint` 0, `deps:check` 240 modules 0 violations, `format:check` clean, `npm test` **73 suites / 608 tests**. ADR-061 amends ADR-056.                                                                                                                                                                                                                                                                                                              |
| T6   | `src/domain/extraction/`: `types.ts` (engine-independent `OcrLine`, `ExtractedField`, `ExtractedReading`, `ExtractedMedication`, `ExtractionResult`), `thresholds.ts` (per-engine table, `gateConfidence`, `meanConfidence`), `fields.ts` (`fieldFrom` — a value below the gate is `null`, so "blank beats wrong" is structural; `pendingCheckKeys`; `capOcrText` at 20,000 chars), `result.ts` (Zod schema for the persisted draft + tolerant parse). 18 tests: the three gate bands, a null/NaN confidence chipping rather than trusting, out-of-range clamping, per-engine thresholds being independently calibratable, the key list, the cap, and schema rejections. Gate: `typecheck` 0, `lint` 0, `deps:check` 247 modules 0 violations, `format:check` clean, `npm test` **75 suites / 626 tests**.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| T7   | `assets/analytes/analytes.json` (72 common analytes: name, canonical unit, synonyms, **no** reference ranges) + `analytes.ts` (normaliser, boundary-aware longest-label matcher, known-unit reader, documented unit factors, flag derivation); `documentFields.ts` (date with day-first policy and calendar validation, blood group, doctor, facility, patient); `labParser.ts` (two columns, wrapped names, H/L/arrow flags, one- and two-sided ranges, mmol/L conversion, unit-less readings chipped); `frequency.ts` (codes to words, `1-0-1` patterns, durations); `prescriptionParser.ts` (form, name, strength, dose, frequency, duration, numbered lines); `classifier.ts` (weighted keywords + dictionary hits + ranges, `other` within one point). **68 tests** in 6 suites over synthetic fixtures rendered in **both** engine shapes (Apple line-per-block at 0.95, ML Kit paragraph blocks at 0.8), which is why the status assertions differ and the values do not. Two real bugs the tests caught: a line starting with a strength became a drug named `500 mg BD`, and `Doctor advised rest` became a doctor. Gate: `typecheck` 0, `lint` 0, `deps:check` 259 modules 0 violations, `format:check` clean, `npm test` **79 suites / 676 tests**. |
| T9   | `src/platform/ocrEngine.ts`: the engine-independent port over `expo-ai-kit` (`recognizeText` read from the installed 0.19.0 typings, not memory), `flattenRecognitionBlocks` for both shapes, `mapNativeError` for the `CODE:model:id:reason` contract, `RecognitionError`, and `prepare()` that only downloads on Android. `pdfThumbnail.ts` gains `renderPages`/`renderAllPages`: one page at a time with a 10-page cap, progress, and end-of-document detected from the librarys `INVALID_PAGE` (its `generateAllPages` would rasterise a 200-page PDF into memory with no cap or progress). Fakes added for both. **17 tests**: both engine shapes, blank lines, confidence clamping, block-bounds fallback, five native error codes plus a wrapped message, engine ids per platform, page cap/truncation/progress/failure propagation.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| T10  | `src/features/records/scan/scanService.ts` (in `records` because it must reuse the attachment pipeline and features may not reach into each other): pick → stage through `attachmentService` → `prepare()` → rasterise a PDF or use the staged image → recognise page by page → classify → parse → return the extraction plus the staged file and a preview URI. Cancel is checked between pages; every failure path removes only the files this attempt staged; a picker cancel cleans nothing. Errors map to `RECOGNITION_UNAVAILABLE` (Android model not installed), `FILE_CORRUPT`, `RECOGNITION_NO_TEXT`, `TOO_MANY_PAGES`, `RECOGNITION_FAILED`. **11 tests** with fakes: image and 3-page PDF, explicit kind over classifier, cap, no text, model missing, undecodable file, cancel mid-document, picker cancel, refused file, empty picker. Gate: `typecheck` 0, `lint` 0, `deps:check` 264 modules 0 violations, `format:check` clean, `npm test` **82 suites / 704 tests**.                                                                                                                                                                                                                                                                          |
