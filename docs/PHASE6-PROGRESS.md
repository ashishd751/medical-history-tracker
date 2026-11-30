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
- [ ] **T9** Platform: `RecognitionEngine` port, engine normalisers, all-pages PDF renderer, fakes
- [ ] **T10** Scan service: pick → stage → rasterise → recognise → classify → parse → prefill
- [ ] **T11** UI: Add-sheet card, processing screen, review mode, save gate, `source`/`reviewed_at`
- [ ] **T12** Maestro flows + the manual iOS script
- [ ] **T13** Verification on both simulator and emulator, accuracy table
- [ ] **T14** Documentation: ADRs, PHASES, README, ARCHITECTURE, TESTING, PRIVACY, AGENTS, Maestro
- [ ] **T15** Final gate (`npm run doctor` too) and the report

## Where this session stopped

The domain half of Phase 6 is done and committed; **nothing was exercised on a device this session**,
so T2, T3, T4 and T9 to T15 are untouched and every device-dependent claim in this file is absent on
purpose rather than assumed.

Next session, in order:

1. **T2, T3, T4** — the Part A device debts. Boot the simulator and the emulator per
   `docs/TESTING.md`, then work T9/T11 of `PHASE5-PROGRESS.md` and items 2, 3, 4, 7, 11, 12 of
   `PHASE4-PROGRESS.md`. Item 8 (kill during import) can now be tested against the journal: it is the
   one defect Part A was blocked on, and the crash tests in `restoreCrash.test.ts` describe the states
   to reproduce by hand.
2. **T9** — `src/platform/ocrEngine.ts` over `expo-ai-kit` (read the installed typings first:
   `recognizeText` returns `{ text, blocks }`, blocks have `lines` with normalised bounds), the
   all-pages PDF renderer next to the existing first-page one, and the fakes.
3. **T10** — the scan service, then **T11** the screens.

Two things to settle before T11: **vitals from a prescription** (assumption 3) and **where the prefill
lives** — ADR-062 assumes the record draft, which means the draft schema gains an extraction key and
the sweeper's `readDraftStaging` must keep protecting the staged file.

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
