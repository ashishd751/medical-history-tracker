# Phase 7 progress — Handwriting hardening

Branch `feat/phase-7-handwriting`. One task, one commit. A box is ticked **only** when the task is
fully verified, and the row for it in the evidence log says how. A task whose device checks are
incomplete stays unticked, with what happened written under it.

Rules for the next session: read `AGENTS.md`, then this file, then only the files a task needs. The
first unticked box is where work resumes. If context runs out, stop at a clean commit and say so.

## Checklist

### Part A — close Phase 6

- [x] **T0** Branch, this file, baseline gate
- [x] **T1** A1 privacy scrub + local denylist guard in the pre-commit hook
- [x] **T2** A2 formulary asset + build script + synonyms + matcher + NLM attribution
- [ ] **T3** A4 vitals in the extraction contract, parsers, prefill, profile sync
- [ ] **T4** A3 printed prescription end to end on both devices
- [ ] **T5** A5 blood group on a device
- [ ] **T6** A6 calibration, timings, fresh Android install, printed accuracy table
- [ ] **T7** A7 docs, Maestro coverage, iOS blank-screen root cause
- [ ] **T8** A8 Phase 4/5 device items and the PDF pagination proof

### Part B — Phase 7

- [ ] **T9** D1 handwriting detection (domain, both engine shapes, measured locally)
- [ ] **T10** D2 toggle, D3 strong banner, D4 chip policy, D5 save gate
- [ ] **T11** D6 top-3 drug-name candidate chips
- [ ] **T12** D7 crop spike and the decision
- [ ] **T13** D9 "not checked" tag in record detail (default yes)
- [ ] **T14** D10 Maestro flows for Android and iOS
- [ ] **T15** Device verification of Part B on simulator + emulator, D8 measurement
- [ ] **T16** ADR-069 onward and the documentation pass
- [ ] **T17** Final gate (`npm run doctor` too) and the report

## Restate-before-build log

One line per deliverable, written **before** it is started: what the user will be able to do, and how
it will be proven. Kept in task order.

| Task | What the user can do afterwards                                                                                                                                                              | How it is proven                                                                                                                                                                |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0   | — (process)                                                                                                                                                                                  | the gate output, pasted into the evidence log below                                                                                                                             |
| T1   | Commit a change that quotes a real sample: the hook refuses it. Real identifiers are gone from every tracked file, and a fresh clone (no denylist) still commits.                            | The dummy term `ZQXPROBETERM` in a temporary `private-samples/.denylist`: hook exits 1 with "term #1"; with the term absent it exits 0; with no denylist it exits 0.            |
| T2   | A printed prescription's drug name arrives corrected when the match is unmistakable, or as read with a Check chip plus up to three suggestions when it is not; Settings → About credits NLM. | 16 matcher tests (thresholds as standalone cases), 4 parser tests (corrected / flagged / bridged / untouched), and the built asset's own metadata (11,554 names, release date). |

## Assumptions taken without asking

The four questions in the handoff were answered by their stated defaults, because no answer arrived
before work started. Each is recorded here so a later session can reverse it in one place.

1. **No ground-truth answers for the handwritten samples** — D8's field-accuracy rows will be marked
   "awaiting Ashu" rather than invented. (Detection only: D1.)
2. **D9 is built** (the handoff's default was yes).
3. **No Indian brand dataset** — RxNorm's Current Prescribable Content subset plus the bundled
   synonym list only. A licence question is not answered by guessing.
4. **The archive behind the manual iOS restore is unknown**, so Phase 5 item 6 (Android-made archive
   restored on iOS) is treated as **not verified**.

## Traceability table

Every deliverable in the handoff, its acceptance, and where the evidence lives. A row with no
evidence is written **NOT DONE**.

| #   | Deliverable                         | Acceptance                                                                                                          | Evidence                                                                                      | State    |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------- |
| A1  | Privacy scrub + denylist guard      | no real identifier in any tracked file; the hook rejects a staged denylisted term and works when the file is absent | T1 row; scrub in PHASE6-PROGRESS, DECISIONS and 4 test/fixture files; hook proven in 4 states | DONE     |
| A2  | Formulary + drug matcher            | RxNorm prescribable subset + synonyms; 0.92/0.08 rule; top-3; lazy load; attribution on About                       | T2 row: 11,554-name asset + 20 tests + ADR-069                                                | DONE     |
| A3  | Printed prescription, both devices  | name/strength/dose/frequency/duration/doctor/date prefilled; misspelling corrected or flagged; sub-gate dose blank  | —                                                                                             | NOT DONE |
| A4  | Vitals from a scan                  | BP/weight/pulse/SpO2 prefill with chips and reach the profile sync                                                  | —                                                                                             | NOT DONE |
| A5  | Blood group on a device             | dialog appears; Cancel keeps the old value; Change updates after the commit                                         | —                                                                                             | NOT DONE |
| A6  | Measurement                         | measured per-engine thresholds ADR, timings, fresh Android install, printed accuracy table                          | —                                                                                             | NOT DONE |
| A7  | Docs, Maestro, blank-screen cause   | PHASES/README/AGENTS/PRIVACY/ARCHITECTURE/TESTING updated; gate/discard/removed-row flows; ADR on the timer         | —                                                                                             | NOT DONE |
| A8  | Phase 4/5 device items + pagination | the open items in PHASE4/PHASE5 progress; the pagination risk proven or disproven                                   | —                                                                                             | NOT DONE |
| D1  | Handwriting detection               | 7 of 7 handwritten samples flagged on both engines; printed false positives reported; LOO check                     | —                                                                                             | NOT DONE |
| D2  | "Handwritten" toggle                | visible, pre-set from D1, authoritative, survives a kill, saved as `attachment.handwriting_likely`                  | —                                                                                             | NOT DONE |
| D3  | Strong banner                       | persistent until "I've checked everything"; View original; not an OS notification                                   | —                                                                                             | NOT DONE |
| D4  | Chip policy under handwriting       | no `confident` field; sub-gate dose/frequency never filled; chips clear and travel                                  | —                                                                                             | NOT DONE |
| D5  | Save gate for handwriting           | gate on unacknowledged banner or any chip; dismissal saves nothing; `reviewed_at` only on confirmed                 | —                                                                                             | NOT DONE |
| D6  | Top-3 candidate chips               | up to three candidates + "As read: <token>"; tap replaces and confirms                                              | —                                                                                             | NOT DONE |
| D7  | Crop spike                          | measured; shipped only if it helps; no half-built screen                                                            | —                                                                                             | NOT DONE |
| D8  | Honest measurement                  | per-engine field accuracy before/after D4–D6 if ground truth exists; otherwise "awaiting Ashu"                      | —                                                                                             | NOT DONE |
| D9  | "Not checked" detail tag            | `source='ocr'` + no `reviewed_at` shows the tag; tapping stamps `reviewed_at`                                       | —                                                                                             | NOT DONE |
| D10 | Tests and flows                     | domain + component tests; Android and iOS Maestro flows through the banner and the gate                             | —                                                                                             | NOT DONE |

## Evidence log

One row per task. Ticked boxes must have a row here.

| Task | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T0   | Branch `feat/phase-7-handwriting` from `main` (`de16a18`, the Phase 6 merge). Baseline gate on that head, run to completion: `typecheck` 0, `lint` 0, `deps:check` 278 modules 0 violations, `format:check` clean, `npm test` **89 suites / 768 tests** — the handoff's figure confirmed. This file added in the same commit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| T2   | **Asset:** `scripts/build-formulary.ts` (typed, run with `node scripts/build-formulary.ts --source … --release …`; the header carries the exact `curl`/`unzip` commands) filters `RXNCONSO.RRF` to English `RXNORM` `IN`/`PIN`/`BN` atoms and drops chemical noise; it wrote `assets/formulary/formulary.json` = **11,554 names, 215 KB, release 2026-11-02**, source and licence recorded inside the file. **Matcher:** `src/domain/formulary/matcher.ts` — `normaliseDrugToken` (form words, strengths, punctuation), `damerauLevenshtein` (OSA, transposition = 1), trigram shortlist (Dice, top 40) re-ranked by DL similarity, `selectIfConfident` (≥0.92 and ≥0.08 lead, epsilon 1e-9), top 3, floor 0.70, lazy `require` + lazily built index; `synonyms.ts` bridges 22 INN/USAN pairs. **Wiring:** `parseDrugLine` corrects a confident match, keeps a doubtful one as read **and forces its status to `check`**, keeps the printed spelling when only the case differs, and writes `read as …` into the row's notes; `ExtractedMedication.nameCandidates` + the Zod schema (`.default([])`, so an older draft still parses). **Attribution:** `strings.settings.drugNamesSource` rendered in Settings → About. **Tests:** 16 in `matcher.test.ts` + 4 in `prescriptionParser.formulary.test.ts`; two defects the tests caught are fixed (names lower-cased by the formulary, and a candidate floor that offered `glimepiride` for `Nimesulide`). **Gate:** `typecheck` 0, `lint` 0, `deps:check` **284 modules / 702 dependencies**, `format:check` clean, `npm test` **91 suites / 788 tests**. ADR-069. |

| T1 | **What leaked:** three real identifiers from one real printed report had been written into tracked files — its collection date **with the collection time**, the same date in the `DD/Mon/YYYY` form the laboratory prints, and one real measured value quoted with the digit the engine misread. They were in `docs/PHASE6-PROGRESS.md` and `docs/DECISIONS.md` (ADR-063) as prose, in `src/domain/extraction/documentFields.ts` (doc comments), in `documentFields.test.ts` and `labParser.test.ts`, and in the shared scan fixture `testing/ocrFixtures.ts`. All are now generic wording or a clearly synthetic `07/03/2025` / `07 Mar 2025`, and the export/scan tests that had reused the real date as a generic fixture date now use synthetic ones. **Searches:** the three patterns for the leaked date, collection time and value return no hit outside synthetic fixtures; a grep for the person and laboratory tokens taken from the `private-samples/` filenames returns **no hits in tracked files** (that search was run locally and its terms are deliberately not written here or anywhere else in the repo). **Guard:** `scripts/check-staged-secrets.sh` reads the git-ignored `private-samples/.denylist` (one term per line, `#` comments, CRLF tolerated) and greps the staged **added lines** with `-F`, printing only the line number so the guard cannot become the leak; the block is behind `-f`, so it is a no-op when the file is absent. Proven in four states with a dummy term: denylist absent → 0, matching term → 1 ("term #1"), term not staged → 0, denylist deleted again → 0. `AGENTS.md` gained non-negotiable 8 ("Privacy of real samples"). **Note for the owner:** the leaked text still exists in PR #6's commit history; rewriting that history is your call, and this session did not touch it. **Gate:** `typecheck` 0, `lint` 0, `deps:check` 278 modules 0 violations, `format:check` clean, `npm test` **89 suites / 768 tests**. (One intermediate run reported a Jest worker `SIGSEGV` in `rows.test.ts`; that suite passes alone and in the full run, so it was a worker crash, not a test failure. It is recorded rather than hidden.) |
