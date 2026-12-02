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
- [x] **T11** UI: Add-sheet card, processing screen, review mode, save gate, `source`/`reviewed_at`
      — done. The card is active, `/scan` reads with progress and a cancel, the form reviews the
      prefill with chips, a pinned original, the keep-or-discard gate and the blood-group question.
      Android verified end to end; the iOS picker confirmation is owed to Ashu (manual script in the
      report). See the T11 evidence row and the device table below. **Three defects the owner found
      on the devices were fixed on 1 Dec** — see that section.
- [ ] **T12** Maestro flows + the manual iOS script
      — **partly done.** `.maestro/scan/upload-and-review.yaml` drives Add → upload → pick → review →
      gate → save on Android. The iOS manual script is written in the T11 report but has not been
      run by Ashu.
- [ ] **T13** Verification on both simulator and emulator, accuracy table
      — the T11 device table below is a start; the per-engine accuracy table and threshold
      calibration are still outstanding (the real 6-page report produced no readings, see below).
- [ ] **T14** Documentation: ADRs, PHASES, README, ARCHITECTURE, TESTING, PRIVACY, AGENTS, Maestro
      — ADR-064–068 and PHASES are done; the README/ARCHITECTURE/TESTING/PRIVACY pass is not.
- [ ] **T15** Final gate (`npm run doctor` too) and the report

## Where this session stopped

T11 is implemented and committed (`f5770da` feature, `039c1ed` + the polish commit for device
findings), and the three review-screen defects the owner found on the devices are fixed, tested, and
checked by hand on **both** the emulator and the simulator (the 1 Dec section below). **T12–T15
remain.** The next session should re-read the T11 device table: both iOS pickers are now scriptable
with Maestro, and any remaining parser gap on the real report is T13 work, not a UI defect.

Still deliberately open from earlier sessions: T2/T3 (Phase 4/5 device items), T4 (PDF pagination
proof), T8 (formulary), T12–T15.

## T11 follow-up — 30 Nov 2026, the owner's device run

The owner scanned the real report's _image_ on the iPhone and reported: the recognised text was
complete, but almost every field said "Could not read this" and the facility said `DIAGNOSTICS`.
Both were real defects, and both are now fixed and re-verified on the devices.

**Why it happened.** The parsers were line-based; the engines flatten a table into one column of
strings. Apple Vision emits _runs_ (all labels, then all values, then all ranges), so no value shares
a line with its label. ML Kit _interleaves_ the columns, so runs break and a phone number can sit under
a test name. The facility rule also accepted a bare `DIAGNOSTICS®` from the letterhead, and a
named-month date with a collection time was not a date format the reader knew.

**What changed** (ADR-063, revision section): `alignColumnBlocks` pairs label/value/range runs and
refuses to pair when the evidence is thin; `rebuildRowsFromBounds` reconstructs visual rows from the
engines' boxes when the runs cannot be paired (ML Kit's case); numbers keep thousands separators and a
merged token is refused; a named-month date is read; a patient name is read from `Name` + `: Mr. …`;
`Dr.SELF` and bare facility words are rejected; a split letterhead is joined.

| Document                           | Engine             | Before                                       | After                                                                                              |
| ---------------------------------- | ------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Real report (page 1)               | Apple Vision (iOS) | 0 readings, no date, facility `DIAGNOSTICS®` | **12 readings** with ranges and flags, the date, patient name, facility joined from the letterhead |
| Same report, 6 pages               | ML Kit (Android)   | 0 readings, no date                          | **10 readings**, the date, doctor; no phone-number false positives                                 |
| Owner's synthetic PDF (Files, iOS) | Apple Vision       | not reachable (app blanked after the picker) | review opens with date and doctor                                                                  |

**The blank screen.** After either picker returned, navigating straight from `/scan` to `/record/new`
left the iOS root view mounted and empty (no JS error; the draft was written and restored on the next
launch). The scan screen now returns to the tabs and opens the form a beat later — the same route the
"Fill in manually" button takes. Verified with both the photo and the document picker on the
simulator; the owner's PDF was read from Files (select the file, then **Open**).

**Tests.** 20 new domain tests (column blocks, geometry fallback, date/patient/doctor/facility rules,
phone-number refusal, merged-value refusal, thousands separators) plus the updated scan-screen
navigation test. Gate after the fixes: `typecheck` 0, `lint` 0, `deps:check` 277 modules 0 violations,
`format:check` clean, `npm test` **88 suites / 755 tests**.

**Still open.** A wrong digit the engine read confidently (one real value came back a digit out) cannot
be detected by the gate; it arrives with a Check chip. Units printed in their own block stay unpaired
(canonical unit + chip). Per-engine accuracy table and calibration remain T13.

## T11 follow-up — 1 Dec 2026, three review-screen defects

The owner scanned a real report on the iPhone and the Android emulator and reported three defects in
the review screen. All three are fixed, each with a test that failed against the previous code.
ADR-066 (row-carried chips), ADR-067 (dismissal) and ADR-068 (the fact grid) record the decisions.

| #   | Symptom                                                                                  | Cause                                                                                                 | Fix                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Save with chips left, then tap the scrim or press Android back: **the record was saved** | `AppDialog` wired Paper's `onDismiss` to `onCancel`, and this dialog's cancel button is "Save anyway" | `AppDialog` takes an optional `onDismiss` (default `onCancel`, so every other caller is unchanged); the gate passes the same behaviour as Review — close, save nothing |
| 2   | Eight readings prefilled, one deleted, Save still said "8 fields are still marked Check" | `pending` was seeded once from index-keyed chips and only ever shrank on confirmation                 | the row carries its `scanKey` (`reading.2`); `pendingKeysRemaining` drops the keys of a row that is gone, and `reviewed_at` is resolved by key, not position           |
| 3   | The five general facts printed as one narrow column with half the card empty             | five custom full-width label-over-value rows                                                          | the shared `AppFactGrid`: two columns, one at font scale ≥ 1.5, with the Check chip as the tile's accessory                                                            |

**Tests.** 13 new, and each relevant one was run against the previous implementation first:
`AppDialog` default vs explicit dismissal (new suite); the gate dismissed by the scrim and by the
Android back handler; four row-deletion cases (the chip goes with its row, a surviving row keeps its
chip, a moved-up row stays confirmable and is the one stamped, a pre-ADR-066 draft is still gated);
four domain cases (`rowScanKey`, `rowScanKeyOf`, `pendingKeysRemaining`); and the review card's five
tiles sharing the row.

Gate: `typecheck` 0, `lint` 0, `deps:check` **278 modules / 694 dependencies, 0 violations**,
`format:check` clean, `npm test` **89 suites / 768 tests**.

**Device check, Android (`emulator-5554`), 1 Dec.** A synthetic three-reading PDF was pushed to
`Download` and scanned from the Add sheet; the app was backed up first and restored to Home
afterwards, `staging/` left empty.

| Defect | What was pressed                                         | Result                                                                                                              |
| ------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1      | Save with the gate showing "3 fields…", then a scrim tap | Dialog closed, the form stayed open, **no record written** (8 before, 8 after)                                      |
| 1      | Same, then Android's back button                         | Same: gate closed, form stayed, no record wrote, and the discard question did not appear                            |
| 2      | Two chipped readings; `Remove` on the first, then Save   | Gate said **"2 fields are still marked Check"**, and the surviving chip stayed on its own row ("White blood cells") |
| 3      | Review card, 360 dp, light theme                         | Patient/date, doctor/facility side by side, blood type below; the facility's Check chip sat inside its own tile     |

**Device check, iOS (`iPhone 18 Pro`, iOS 27.2), 1 Dec.** The first attempt at this failed for a
reason worth writing down: the simulator was still running the JS bundle it had loaded **before** the
fix. A dev client keeps its last bundle until it is reloaded, and the fix is JavaScript only, so an app
that was open while the code changed keeps showing the old behaviour — which is what "all three
defects are still there" was. After `simctl terminate` + relaunch against Metro, the same three checks
pass:

| Defect | What was pressed                                              | Result                                                                                                |
| ------ | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 3      | Review card, 360 dp, light theme                              | Patient/date and doctor/facility side by side, blood type below — the narrow-column layout is gone    |
| 1      | Save with "4 fields are still marked Check", then a scrim tap | Dialog closed, the form stayed open with every chip intact, **no record written** (9 before, 9 after) |
| 2      | Three readings, one chipped one removed, then Save            | Gate said **"3 fields are still marked Check"**, and the surviving chip stayed on its own row (MCV)   |

Apple Vision is confident about every value it reads on the synthetic pages, so that scan produced no
chips at all — the gate was therefore exercised through the path the app uses to restore a scan: a
record draft whose extraction carries `status: 'check'` for the doctor, the facility and two readings.
That is the same screen state a kill during review restores, and the state the owner's real report
produced. Records stayed at 9, `staging/` was left empty, the draft was discarded.

**Two observations from the runs, neither caused by this change.** Relaunching the app swept one
orphan file (`attachments/<record>/<id>` with no `attachment` row, dated before the session) — that is
the startup sweeper doing its job (ADR-033). And two synthetic images were added to the simulator's
photo library to drive the picker; the owner may delete them.

**What is left for these three fixes:** nothing on a device. T12's Maestro flows should still cover the
gate, the discard dialog and a removed reading; the iOS walk-through is now scriptable (select the
photo, then Done; select the file, then Open).

## T11 device results — 30 Nov 2026

Documents: the owner's real report (supplied privately, never in the repo: a PDF and a photograph of
the same page, kept in the git-ignored `private-samples/` and copied to `/tmp` and to the device
sandboxes only) plus synthetic documents generated on the host with `cupsfilter`/`sips` (3-page,
11-page, blank page, rotated image).

| #   | Item                                               | Android (`emulator-5554`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | iOS (iPhone 18 Pro, iOS 27.2)                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Printed lab report: pick → process → review → save | **Pass, with a caveat.** Real 6-page PDF: review showed banner, pinned original, doctor + facility with Check chips, everything else `Could not read this`; saved with `ocr_text` (several thousand characters) and role `lab_report`. A synthetic 3-page PDF gave a reading (Hemoglobin 13.5, range, chip) and `source='ocr'`. **Caveat: the real report produced 0 readings and no date** — the parser's line shape does not match that table layout. That is T13 accuracy work, not a UI defect. | Add sheet and picker open; a photo can be _selected_ by coordinate tap (contradicting the earlier note that iOS selection never works), but the dev-menu gear overlays the picker's confirm control, so the scan itself was not completed. **Awaiting Ashu.** |
| 2   | Printed prescription                               | Not run — no prescription document was supplied.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Not run.                                                                                                                                                                                                                                                      |
| 3   | Multi-page PDF, and over the cap                   | **Pass.** 3 pages processed (`pageCount: 3` in the draft). An 11-page PDF was refused with "That document has more pages than this app reads at once." and both actions.                                                                                                                                                                                                                                                                                                                            | Not run.                                                                                                                                                                                                                                                      |
| 4   | Rotated / low-quality image                        | **Pass (graceful).** A 90°-rotated report reached the review with every field `Could not read this` and nothing invented.                                                                                                                                                                                                                                                                                                                                                                           | Not run.                                                                                                                                                                                                                                                      |
| 5   | No-text document                                   | **Pass.** Blank PDF → "No readable text was found in that document." + attach-and-fill + Cancel; nothing saved.                                                                                                                                                                                                                                                                                                                                                                                     | Not run.                                                                                                                                                                                                                                                      |
| 6   | Never auto-saved; kill during review               | **Pass.** Force-stop during review, relaunch, Add → Fill in manually restored the scan (banner, chips, preview) from the draft, and `staging/` still held the file. Back → "Discard this scan?" → Discard removed the file.                                                                                                                                                                                                                                                                         | Draft seeding through the simulator DB did not restore (recorded as unresolved rather than as a pass).                                                                                                                                                        |
| 7   | Save gate, Review, Save anyway, `reviewed_at`      | **Pass.** Gate appeared with "2 fields are still marked Check"; Review closed it and wrote nothing; Save anyway saved. Tapping a reading chip cleared it and the saved row had `source='ocr'` **and** a `reviewed_at` timestamp.                                                                                                                                                                                                                                                                    | Not run.                                                                                                                                                                                                                                                      |
| 8   | Blood group differs from the profile               | Covered by component test (Cancel keeps the old value, Change updates it after the record commits). **Not exercised on a device** — neither test document carried a blood group.                                                                                                                                                                                                                                                                                                                    | Not run.                                                                                                                                                                                                                                                      |
| 9   | Vitals in a scan                                   | **Unbuildable**: the extraction contract has no vitals field. Recorded, not faked.                                                                                                                                                                                                                                                                                                                                                                                                                  | —                                                                                                                                                                                                                                                             |
| 10  | Both engines, accuracy table                       | Not run; the real-document result above is the only data point (ML Kit read all 6 pages; the lab parser matched nothing).                                                                                                                                                                                                                                                                                                                                                                           | —                                                                                                                                                                                                                                                             |
| 11  | Performance                                        | Not measured beyond "a 6-page PDF completes in a few seconds on the emulator"; no numbers recorded.                                                                                                                                                                                                                                                                                                                                                                                                 | —                                                                                                                                                                                                                                                             |
| 12  | Offline                                            | **Pass.** Airplane mode on, 6-page PDF scanned with the model already installed. A fresh install with no model was not tested.                                                                                                                                                                                                                                                                                                                                                                      | Not run.                                                                                                                                                                                                                                                      |
| 13  | Appearance and sizes                               | **Pass (spot check).** Dark theme at 360 dp with font scale 1.3: banner, chips and the pinned Save all visible, nothing clipped. Light at default size was used for the rest.                                                                                                                                                                                                                                                                                                                       | Light only (the picker flow stopped early).                                                                                                                                                                                                                   |
| 14  | Regression smoke                                   | **Partly.** The two records created by scanning were deleted by restoring the pre-test backup; attach/delete, export and backup round-trip were **not** run in this session.                                                                                                                                                                                                                                                                                                                        | Not run.                                                                                                                                                                                                                                                      |

Two defects were found _only_ on the device and fixed in `039c1ed`/the polish commit:

- the chip wrapper's `alignItems: 'flex-start'` collapsed Paper's text fields into tall empty boxes
  (Doctor was 330 px of white with no text);
- a classified document kept the placeholder `other` role, so the saved attachment was not a lab
  report.

Two smaller fixes came out of the same runs: the "Unsaved draft restored." banner no longer appears
for a draft written moments ago, and the scan's staged role now follows the classified kind.

## Device results (earlier session) — ADR-061 recovery on the real file system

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

1. **Ambiguous numeric dates are read day-first** (`07/03/2025` → 7 March). The app is used in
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

| Task | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0   | Branch `feat/phase-6-scan` from `main` (`3b7501d`, the Phase 5 merge). Baseline gate on that head: `typecheck` 0, `lint` 0, `deps:check` 236 modules 0 violations, `format:check` clean, `npm test` **71 suites / 589 tests** — the handoff's figure confirmed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| T1   | `src/domain/backup/restoreJournal.ts` (journal schema, marker key, `decideRestoreRecovery`) + 8 tests; `src/data/restoreRecovery.ts` (roll forward / roll back, `isProtectedRestoreFolder`) wired into `startupSweep.ts` **before** the sweeper; `fileSweeper.ts` skips a staging folder holding a journal or `old/`; `backupRepository.replaceAll(rows, marker)` writes `restore.completedId` inside the import transaction; `applyRestore` journals the archive's folder list before the first rename. `restoreCrash.test.ts` kills the process at five stages (before the first rename, after both folders moved aside, mid-swap, inside `replaceAll`, after the commit) and asserts the end state is entirely old or entirely new; plus malformed-journal and foreign-marker cases. Gate: `typecheck` 0, `lint` 0, `deps:check` 240 modules 0 violations, `format:check` clean, `npm test` **73 suites / 608 tests**. ADR-061 amends ADR-056.                                                                                                                                                                                                                                                                                                                                                                                                              |
| T6   | `src/domain/extraction/`: `types.ts` (engine-independent `OcrLine`, `ExtractedField`, `ExtractedReading`, `ExtractedMedication`, `ExtractionResult`), `thresholds.ts` (per-engine table, `gateConfidence`, `meanConfidence`), `fields.ts` (`fieldFrom` — a value below the gate is `null`, so "blank beats wrong" is structural; `pendingCheckKeys`; `capOcrText` at 20,000 chars), `result.ts` (Zod schema for the persisted draft + tolerant parse). 18 tests: the three gate bands, a null/NaN confidence chipping rather than trusting, out-of-range clamping, per-engine thresholds being independently calibratable, the key list, the cap, and schema rejections. Gate: `typecheck` 0, `lint` 0, `deps:check` 247 modules 0 violations, `format:check` clean, `npm test` **75 suites / 626 tests**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| T7   | `assets/analytes/analytes.json` (72 common analytes: name, canonical unit, synonyms, **no** reference ranges) + `analytes.ts` (normaliser, boundary-aware longest-label matcher, known-unit reader, documented unit factors, flag derivation); `documentFields.ts` (date with day-first policy and calendar validation, blood group, doctor, facility, patient); `labParser.ts` (two columns, wrapped names, H/L/arrow flags, one- and two-sided ranges, mmol/L conversion, unit-less readings chipped); `frequency.ts` (codes to words, `1-0-1` patterns, durations); `prescriptionParser.ts` (form, name, strength, dose, frequency, duration, numbered lines); `classifier.ts` (weighted keywords + dictionary hits + ranges, `other` within one point). **68 tests** in 6 suites over synthetic fixtures rendered in **both** engine shapes (Apple line-per-block at 0.95, ML Kit paragraph blocks at 0.8), which is why the status assertions differ and the values do not. Two real bugs the tests caught: a line starting with a strength became a drug named `500 mg BD`, and `Doctor advised rest` became a doctor. Gate: `typecheck` 0, `lint` 0, `deps:check` 259 modules 0 violations, `format:check` clean, `npm test` **79 suites / 676 tests**.                                                                                                 |
| T9   | `src/platform/ocrEngine.ts`: the engine-independent port over `expo-ai-kit` (`recognizeText` read from the installed 0.19.0 typings, not memory), `flattenRecognitionBlocks` for both shapes, `mapNativeError` for the `CODE:model:id:reason` contract, `RecognitionError`, and `prepare()` that only downloads on Android. `pdfThumbnail.ts` gains `renderPages`/`renderAllPages`: one page at a time with a 10-page cap, progress, and end-of-document detected from the librarys `INVALID_PAGE` (its `generateAllPages` would rasterise a 200-page PDF into memory with no cap or progress). Fakes added for both. **17 tests**: both engine shapes, blank lines, confidence clamping, block-bounds fallback, five native error codes plus a wrapped message, engine ids per platform, page cap/truncation/progress/failure propagation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| T10  | `src/features/records/scan/scanService.ts` (in `records` because it must reuse the attachment pipeline and features may not reach into each other): pick → stage through `attachmentService` → `prepare()` → rasterise a PDF or use the staged image → recognise page by page → classify → parse → return the extraction plus the staged file and a preview URI. Cancel is checked between pages; every failure path removes only the files this attempt staged; a picker cancel cleans nothing. Errors map to `RECOGNITION_UNAVAILABLE` (Android model not installed), `FILE_CORRUPT`, `RECOGNITION_NO_TEXT`, `TOO_MANY_PAGES`, `RECOGNITION_FAILED`. **11 tests** with fakes: image and 3-page PDF, explicit kind over classifier, cap, no text, model missing, undecodable file, cancel mid-document, picker cancel, refused file, empty picker. Gate: `typecheck` 0, `lint` 0, `deps:check` 264 modules 0 violations, `format:check` clean, `npm test` **82 suites / 704 tests**.                                                                                                                                                                                                                                                                                                                                                                          |
| T11  | `scanDeps.ts` (real ports, one module to mock); the Add sheet card is active with a kind chooser ("Not sure" sends `null`, so the classifier stays the default) and two pickers; `/scan` runs `scanDocument` with per-page progress, Android's one-time model sentence, a Cancel and a failure screen offering "Attach the file and fill in manually" or Cancel; the record form reviews the prefill with the pinned zoomable original, the persistent banner, a Check chip per uncertain field (tap or edit clears it), a collapsible Recognised text card, `couldNotRead` where the gate rejected a value, a save gate (Review / Save anyway), a discard question on back, and the blood-group confirmation. Save writes `source='ocr'`, `reviewed_at` only for rows a human checked, `ocr_text` capped, and the attachment gets the classified role. The prefill lives in the record draft (a kill during review keeps it), and a failed read keeps its staged file so attach-and-fill is real. **31 new tests** (prefill mapping, review section, processing screen, add sheet, form review flow, repository provenance). Gate: `typecheck` 0, `lint` 0, `deps:check` 275 modules 0 violations, `format:check` clean, `npm test` **87 suites / 735 tests**. Device: see the T11 table; two layout/provenance defects were found on the emulator and fixed. |
