# Phase 7 progress — Handwriting hardening

Branch `feat/phase-7-handwriting`. One task, one commit. A box is ticked **only** when the task is
fully verified, and the row for it in the evidence log says how. A task whose device checks are
incomplete stays unticked, with what happened written under it.

Rules for the next session: read `AGENTS.md`, then this file, then only the files a task needs. The
first unticked box is where work resumes. If context runs out, stop at a clean commit and say so.

## Checklist

### Part A — close Phase 6

- [x] **T0** Branch, this file, baseline gate
- [ ] **T1** A1 privacy scrub + local denylist guard in the pre-commit hook
- [ ] **T2** A2 formulary asset + build script + synonyms + matcher + NLM attribution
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

| Task | What the user can do afterwards | How it is proven                                    |
| ---- | ------------------------------- | --------------------------------------------------- |
| T0   | — (process)                     | the gate output, pasted into the evidence log below |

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

| #   | Deliverable                         | Acceptance                                                                                                          | Evidence | State    |
| --- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------- | -------- |
| A1  | Privacy scrub + denylist guard      | no real identifier in any tracked file; the hook rejects a staged denylisted term and works when the file is absent | —        | NOT DONE |
| A2  | Formulary + drug matcher            | RxNorm prescribable subset + synonyms; 0.92/0.08 rule; top-3; lazy load; attribution on About                       | —        | NOT DONE |
| A3  | Printed prescription, both devices  | name/strength/dose/frequency/duration/doctor/date prefilled; misspelling corrected or flagged; sub-gate dose blank  | —        | NOT DONE |
| A4  | Vitals from a scan                  | BP/weight/pulse/SpO2 prefill with chips and reach the profile sync                                                  | —        | NOT DONE |
| A5  | Blood group on a device             | dialog appears; Cancel keeps the old value; Change updates after the commit                                         | —        | NOT DONE |
| A6  | Measurement                         | measured per-engine thresholds ADR, timings, fresh Android install, printed accuracy table                          | —        | NOT DONE |
| A7  | Docs, Maestro, blank-screen cause   | PHASES/README/AGENTS/PRIVACY/ARCHITECTURE/TESTING updated; gate/discard/removed-row flows; ADR on the timer         | —        | NOT DONE |
| A8  | Phase 4/5 device items + pagination | the open items in PHASE4/PHASE5 progress; the pagination risk proven or disproven                                   | —        | NOT DONE |
| D1  | Handwriting detection               | 7 of 7 handwritten samples flagged on both engines; printed false positives reported; LOO check                     | —        | NOT DONE |
| D2  | "Handwritten" toggle                | visible, pre-set from D1, authoritative, survives a kill, saved as `attachment.handwriting_likely`                  | —        | NOT DONE |
| D3  | Strong banner                       | persistent until "I've checked everything"; View original; not an OS notification                                   | —        | NOT DONE |
| D4  | Chip policy under handwriting       | no `confident` field; sub-gate dose/frequency never filled; chips clear and travel                                  | —        | NOT DONE |
| D5  | Save gate for handwriting           | gate on unacknowledged banner or any chip; dismissal saves nothing; `reviewed_at` only on confirmed                 | —        | NOT DONE |
| D6  | Top-3 candidate chips               | up to three candidates + "As read: <token>"; tap replaces and confirms                                              | —        | NOT DONE |
| D7  | Crop spike                          | measured; shipped only if it helps; no half-built screen                                                            | —        | NOT DONE |
| D8  | Honest measurement                  | per-engine field accuracy before/after D4–D6 if ground truth exists; otherwise "awaiting Ashu"                      | —        | NOT DONE |
| D9  | "Not checked" detail tag            | `source='ocr'` + no `reviewed_at` shows the tag; tapping stamps `reviewed_at`                                       | —        | NOT DONE |
| D10 | Tests and flows                     | domain + component tests; Android and iOS Maestro flows through the banner and the gate                             | —        | NOT DONE |

## Evidence log

One row per task. Ticked boxes must have a row here.

| Task | Evidence                                                                                                                                                                                                                                                                                                                      |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0   | Branch `feat/phase-7-handwriting` from `main` (`de16a18`, the Phase 6 merge). Baseline gate on that head, run to completion: `typecheck` 0, `lint` 0, `deps:check` 278 modules 0 violations, `format:check` clean, `npm test` **89 suites / 768 tests** — the handoff's figure confirmed. This file added in the same commit. |
