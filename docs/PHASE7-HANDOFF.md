# Phase 7 handoff — finish handwriting hardening and its evidence

Written 2 Dec 2026 at the end of a session that shipped the visible behaviour and two more deliverables,
then ran out of budget before the device work. **Read this file, then `AGENTS.md`, then
`docs/PHASE7-PROGRESS.md`.** This document is self-contained: the product, what is done, what is left, and
exactly how to run each remaining check on the simulator and the emulator.

---

## 1. The product in one paragraph

A private, **offline** medical-history tracker for one family (owner: Ashu), Android + iOS, never published
to a store. Records, medications, lab readings, vitals, attachments and a profile live in SQLite plus files
on the device. Users can export a PDF and move phones with a backup file. Phase 6 added **scan to fill**:
photograph or pick a printed lab report or prescription, the device reads it with the platform OCR engine,
and the record form opens **pre-filled for review** — never saved silently. Doctors' handwriting reads
badly, so Phase 7 makes a handwritten page **loudly flagged and impossible to save without acknowledging
it**.

**Hard constraints** (from `AGENTS.md`, none negotiable):

1. No real medical data in tracked files. Real samples live only in the git-ignored `private-samples/` and
   in device sandboxes. Fixtures are synthetic. The pre-commit hook reads a local denylist.
2. **No camera** and no camera permission (`expo-image-picker` removes them from the manifest).
3. **No network calls** by the app. The only future exception is the opt-in Phase 9 reader.
4. **No OS notifications** — warnings are in-app banners, sheets and dialogs.
5. No analytics, no crash reporting, no mandatory lock.
6. TypeScript strict. Expo SDK 58.1, RN 0.88 (New Architecture), Zod 4, Paper 5 wrapped by `src/ui`.

---

## 2. Architecture you must respect

```
app/ routes ──► src/features/* ──► src/domain (pure TS) ◄── src/data
                      │                                        src/platform
                      └──► src/ui  (never the reverse)
```

- `src/domain/` imports nothing from React/Expo. Pure functions, fully unit-testable.
- `src/data/` = Drizzle + expo-sqlite repositories; **synchronous** transactions (ADR-020); all file I/O
  through `src/data/fileStore.ts` returning `Result`.
- `src/platform/` = one interface per capability with a real impl and a fake.
- `src/ui/` wraps Paper; **features must never import `react-native-paper`**.
- Every user-visible string lives in `src/ui/strings.ts`.
- Dates stored `YYYY-MM-DD`, displayed **DD/MM/YYYY**. Measurements stored metric.
- Attachment work only through `src/features/records/attachments/attachmentService.ts`.
- `npm run deps:check` enforces the layering (298 modules / 735 dependencies, 0 violations).

The scan pipeline (`src/features/records/scan/`): `scanService.scanDocument()` → pick → stage → prepare
engine → rasterise PDF or use the image → recognise page by page → flatten both engines into `OcrLine[]` →
classify → parse → **`assessHandwriting`** → return `ExtractionResult` (+ staged file and preview URI).
`ScanScreen` writes the result into the **record draft** (`app_setting`) and opens `/record/new`, where
review happens (`RecordFormScreen` + `ScanReviewSection`).

---

## 3. Where the repo stands

- Branch **`feat/phase-7-handwriting-ui`** off `main` (`7d53ae8`). **Not pushed, no PR** — the owner does
  that. Commits (oldest first): `3ab5cd6` checklist + baseline, `730859d` T1/D1b detection in the
  pipeline (ADR-074), `7bfab60` T2/D2–D5 banner+switch+chips+gate, `494a587` Phase 4/5 closure and the
  crop decision, `6206bce` T3/D6 chips + T4/D9 tag (ADRs 075–077), `8feb265` the 2 Dec handoff,
  `59aedeb` **T5/D10** Maestro flow + generated synthetic document, `cadae8a` **T6/A5 fix** — a scanned
  blood group is written when the profile has none (**ADR-078**), `fee4b10` **T9/A7** docs + the
  blank-screen ADR-079 and its test, `2d1ef74` the 4 Dec device evidence and status report, and the
  commit that closes the phase: **T8/A6 measurement (ADR-080)**, the fresh-install fix, and A5 on iOS.
- Final gate: `typecheck` 0, `lint` 0, `deps:check` 298/735 0 violations, `format:check` clean,
  **98 suites / 863 tests**. `expo-doctor` still reports the same 3 **pre-existing** patch notices
  (`expo` 58.1.0→58.1.1, `expo-file-system`, `expo-router`; `package.json` is untouched vs `main`).
- `docs/DECISIONS.md` ends at **ADR-080**; the next new ADR is **ADR-081**.

---

## 4. What is DONE, and what a next session should know

**Phase 7 is complete and its checklist is fully ticked** (`docs/PHASE7-PROGRESS.md`, with one evidence
row per task and the final gate report at the end of that file) — the single exception is **T10**, left
unticked because its evidence is the owner's attestation rather than an observation, and the box says so.
Every deliverable A1–A8 and D1–D10 is DONE, including the ones this handoff listed as left:

- **T3/T4** — candidate chips and the "not checked" tag, device-verified on both platforms.
- **T5/D10** — `.maestro/scan/handwriting-review.yaml`, green on both devices, with the document
  generated by `scripts/make-scan-fixture.mjs`.
- **T6/A3–A5** — a printed prescription, vitals into the profile (both devices), and the blood-group
  question answered both ways on both; the walk-through found and fixed a dropped first blood group
  (ADR-078).
- **T8/D8/A6** — the measurement this phase was missing: printed medicine names 17/27 (Apple Vision)
  and 16/27 (ML Kit), **handwritten names 0/16 on both**, printed doses 10/17 and 2/16, frequencies
  12/17 and 7/16, OCR 1096 and 195 ms per page, rasterising 77 and 53 ms per page, engine prep 0 and
  691 ms, formulary lookup 58 ms cold / ~1.2 ms warm, printed-line confidence 0.91 and 0.75 with 16 %
  and 27 % below the 0.70 gate. **ADR-080** holds the tables, the method and the limits. The
  fresh-install leg ran on a second emulator image and found a second real defect — a new phone was
  told "could not be read, try again" instead of "connect once" — now fixed, tested and verified.
- **T9/A7** — README, AGENTS, PRIVACY, ARCHITECTURE and TESTING cover scanning, the formulary and its
  Indian-brand provenance, vitals and the handwriting rules; the iOS blank-screen timer is explained in
  code, pinned by a test and recorded in ADR-079.
- **T2's three leftovers** — force-stop banner, toggle on a printed page, 360 dp / 1.3 font.
- **T12** — the final gate report is in `docs/PHASE7-PROGRESS.md`.

**Loose ends worth knowing about, none of them Phase 7 tasks:**

1. Two strings say the same thing: `strings.scan.modelMissing` and `strings.errors.recognitionUnavailable`
   ("the text reader is not ready on this device yet…"). The banner renders the second one because the
   error code is what reaches it. Harmless, but a candidate for one string when someone next touches it.
2. At 360 dp with font scale 1.3 the Home greeting clips and `AppFactGrid` stays two-column, so a
   wrapped value sits under its neighbour's Check chip (ADR-068's one-column fallback starts later).
   Recorded in the T2 evidence row; not fixed.
3. A duration printed in a separate column is not associated with its drug, so Duration stays blank on
   such pages (T6/A3). Blank beats wrong, and the parser will not guess.
4. `mht_api36` (a second AVD) now has the dev build installed for the no-model check. It is an emulator
   only; `mht_play` is untouched and still has its ML Kit model.
5. The measured numbers are from a simulator and an emulator. Re-run section 14 of `docs/TESTING.md` on
   the family's real phones before quoting them anywhere.

**Do not start Phase 8 without the owner's say-so.** This phase is finished; the next ADR is ADR-081.

---

## 5. Test environment — exact commands

- iOS simulator **iPhone 18 Pro**, iOS 27.2, UDID `D65428AF-F679-40FB-817B-FCC564B975C6`.
- Android emulator **`mht_play`** (Pixel 10, API 36), serial `emulator-5554`.
- **JDK 17** for Android builds (26/27 break them). Do not rebuild natively unless `app.json` or a native
  module changed — a JS change only needs a **terminate + relaunch**.

```bash
# emulator, headless, if it is not running
$ANDROID_HOME/emulator/emulator -avd mht_play -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect &
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1" ]; do sleep 2; done

# Metro
npx expo start --dev-client --port 8081

# iOS launch (a running dev client keeps its OLD bundle — always terminate first)
xcrun simctl terminate booted com.ashishd751.medicalhistory
xcrun simctl openurl booted "medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"

# Android launch
adb reverse tcp:8081 tcp:8081
adb shell am force-stop com.ashishd751.medicalhistory
adb shell am start -a android.intent.action.VIEW -d "medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081"
```

**Gate before every commit** (run it, never claim it):

```bash
npm run typecheck && npm run lint && npm run deps:check && npm run format:check && npm test
```

Conventional Commits, header **≤ 100 characters** — commitlint rejected a 115-character one this session.

---

## 6. Driving the UI — what actually works

- **Use the Maestro CLI, not the MCP inspector.** `maestro --device <id> test <flow.yaml>` works on both
  platforms. The MCP `inspect_screen` on the iOS simulator answers _"Device became unreachable during
  screenshot"_ every time; the CLI is reliable.
- **Screenshots:** `xcrun simctl io booted screenshot /tmp/x.png`, `adb exec-out screencap -p > /tmp/x.png`.
  Resize before looking: `sips -Z 900 -s format jpeg in.png --out out.jpg`.
- **Hierarchy when a tap is ambiguous:** `maestro --device <id> hierarchy > /tmp/h.json` (~40 s) or
  `adb shell uiautomator dump`.
- **testIDs:** `tab-add`, `scan-kind-prescription`, `add-upload-photo`, `add-upload-file`, `save-record`,
  `scan-handwriting-toggle`, `scan-handwriting-banner`, `scan-handwriting-acknowledge`,
  `scan-handwriting-view-original`, `scan-save-gate`, `scan-discard-dialog`, `candidate-<row>-<slug>`,
  `as-read-<row>`, `unchecked-medication-<id>`, `unchecked-reading-<id>`, `check-medication-<i>`,
  `check-reading-<i>`, `remove-reading-<i>`, `scan-row-<field>-check`.
- **iOS photo picker** (reproducible): tap the thumbnail **by point** (e.g. `17%,78%` for a middle-row
  photo), then the **✓** at `90%,11%`. The dev-menu gear floats over the top-right corner, so the confirm
  control must be tapped by point, not by text.
- **Android photo picker:** tap the thumbnail, then `tapOn: 'Done'`. **iOS Files picker:** select, then
  **Open**.
- **Kill during review** to test persistence: `xcrun simctl terminate` / `adb shell am force-stop`, then
  relaunch and reopen the draft.

---

## 7. Getting samples onto the devices — and leaving them there

Real samples live in the **git-ignored** `private-samples/`. `private-samples/LABELS.md` lists them by
filename, groups them handwritten / printed, and now carries the **ground-truth answer sheet** (medicine
names, doses, frequencies per entry, `Unable to figure out` where the reader failed). **Refer to samples
generically** — "a handwritten prescription from the label sheet" — never by filename, never copy their
contents into a tracked file.

```bash
# iOS photo library (additive; no headless delete — LEAVE THEM, the owner retests with them)
xcrun simctl addmedia booted private-samples/<a handwritten JPEG>
# Android gallery
adb push private-samples/<a handwritten JPEG> /sdcard/Pictures/mht-sample.jpg
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/mht-sample.jpg
# PDFs
adb push private-samples/<a PDF> /sdcard/Download/     # iOS: drag onto the Simulator, save to On My iPhone
```

**Leave every image and PDF on both devices when you finish** (owner's instruction). Delete any record you
created **through the app**, so rows and files go together, unless the owner asked to keep it.

---

## 8. Reading the database off a device (pull the WAL or you see stale rows)

```bash
# iOS
APP=$(xcrun simctl get_app_container booted com.ashishd751.medicalhistory data)
cp "$APP/Documents/SQLite/medical-history.db" /tmp/ios.db
cp "$APP/Documents/SQLite/medical-history.db-wal" /tmp/ios.db-wal
# Android
adb exec-out run-as com.ashishd751.medicalhistory cat files/SQLite/medical-history.db > /tmp/and.db
adb exec-out run-as com.ashishd751.medicalhistory cat files/SQLite/medical-history.db-wal > /tmp/and.db-wal

sqlite3 /tmp/ios.db "select role, handwriting_likely, length(ocr_text) from attachment order by created_at desc limit 3;"
sqlite3 /tmp/ios.db "select name, source, reviewed_at from medication order by rowid desc limit 5;"
sqlite3 /tmp/ios.db "select name, source, reviewed_at from test_result order by rowid desc limit 5;"
sqlite3 /tmp/ios.db "select count(*) from record;"
```

`NULL` is meaningful: `handwriting_likely` NULL = never read, `1` = flagged; `reviewed_at` NULL = nobody
confirmed that value.

---

## 9. What each task had to prove (all satisfied on 4 Dec 2026)

One row per task is in the evidence log of `docs/PHASE7-PROGRESS.md`, and every box is ticked. The table
below is kept because it is the acceptance the ticks were measured against — a future session changing
one of these behaviours should re-read the row it belongs to.

| Task      | Acceptance to observe                                                                                                                                               | Record in                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| T3 device | scanned prescription shows up to three candidate chips + `As read: …`; tapping one changes the name and removes the row's Check chip; saving stores the chosen name | evidence row + D6         |
| T4 device | an unconfirmed scanned row shows the tag in the record detail; tapping removes it and `reviewed_at` becomes a number                                                | evidence row + D9         |
| T5 flows  | green runs on both devices for banner, gate, scrim/back dismissal (saves nothing), discard dialog, removed reading drops its chip                                   | evidence row + flow paths |
| T6 A3     | printed prescription: name/strength/dose/frequency/duration/doctor/date pre-filled; misspelling corrected or offered as candidates; sub-gate dose stays **empty**   | A3                        |
| T6 A4     | BP + weight pre-fill with chips; after saving the "Profile updated" sheet appears and `measurement` rows exist                                                      | A4                        |
| T6 A5     | different blood group raises the dialog; **Cancel** keeps the stored value; **Change** updates only after the commit                                                | A5                        |
| T8        | accuracy tables (**aggregate numbers only** in tracked files), timings, printed thresholds, fresh Android install                                                   | new ADR + `DECISIONS.md`  |
| T9        | docs updated; blank-screen root cause answered by a fix or an ADR + regression test                                                                                 | ADR + diffs               |
| T12       | gate output pasted into the report; devices left with the owner's media in place                                                                                    | report                    |

---

## 10. Gotchas this session paid for

1. **Rules of hooks vs a `__DEV__` guard.** An early `return` before hooks in a route fails
   `react-hooks/rules-of-hooks`. Use a wrapper (`MeasureScreen` → `MeasureHarness`).
2. **`setState` inside `useEffect` is rejected** by the compiler lint rule. Derive during render or set
   state in the event handler (that is how the handwriting chip latch works).
3. **Prettier formats everything except `private-samples/`** (it is in `.prettierignore`), so the answer
   sheet can stay plain; any unformatted tracked markdown fails `format:check`.
4. **Backticks inside a double-quoted shell string execute.** Write python helpers to a file with the
   editor and run them, rather than `python3 -c "...`cmd`..."`.
5. **Chat cannot read large images** (per-image cap). Render thumbnails at ~400 px; to read handwriting,
   crop regions.
6. **The iOS picker's confirm control sits under the dev-menu gear** — tap by point.
7. **The draft rewrites on a 400 ms debounce** and only when dirty or a scan field changed; give it a
   moment before force-stopping, or the persistence test proves nothing.
8. **Never run `VACUUM`** — the FTS index is keyed by `record.rowid`.
9. **Maestro's `text:` also matches accessibility labels, and the first match wins.** Android's
   DocumentsUI grid has a `Preview the file <name>` badge above each name, so `.*<name>.*` taps the badge
   and opens a PDF viewer that looks exactly like a slow scan. Anchor it: `^<name>.*`. Keep file names
   short too — a long name is truncated with an ellipsis the pattern will not match.
10. **A tap at `50%,6%` never dismisses a dialog on iOS** — that is the status bar. Use `50%,20%`.
11. **A leftover "Profile updated" sheet swallows every tap.** It survives navigation, so a flow that
    starts by deep-linking into a record can fail for no visible reason. Dismiss it (`Done`) first.
12. **The zoomable preview swallows swipes.** On both platforms, scrolling the review card has to start at
    the right edge (`swipe` from `92%,75%` to `92%,30%`); `scroll`/`scrollUntilVisible` from the centre
    moves the page barely at all.
13. **A-format values come from the fixture too.** `scripts/make-scan-fixture.mjs` writes the vitals and
    the blood group, and its date is **today** on purpose: a backdated record fills the vitals and saves
    them without ever showing the "Profile updated" sheet.

---

## 11. Start here

1. `git status` (clean, branch `feat/phase-7-handwriting-ui`), then `npm run typecheck && npm test` to
   confirm **98 suites / 863 tests** before touching anything.
2. **Phase 7 is closed.** Nothing in its checklist is open, `docs/PHASE7-PROGRESS.md` ends with the final
   gate report, and ADR-080 holds the measurements. Pushing the branch and opening the PR is the owner's
   step.
3. If you are here to change scan behaviour, re-read the evidence row for the task you are touching — a
   chip, a warning, a candidate or a saved field that loses its check is exactly what those rows prove,
   and `npm test` fails on several of them by design.
4. If you are here to re-measure (on the family's real phones, say): `docs/TESTING.md` section 14 has the
   harness, the answer-sheet comparison and the no-model emulator recipe. Update ADR-080's table rather
   than adding a second one.
5. **Do not start Phase 8 without the owner's say-so.** The next ADR is **ADR-081**.
