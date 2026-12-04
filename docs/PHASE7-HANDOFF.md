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
  that. Commits (oldest first):
  - `3ab5cd6` checklist renumbered to the handoff's task list, 2 Dec answers, baseline gate.
  - `730859d` **T1/D1b** detector wired into the pipeline, verdict in the draft, `handwriting_likely`
    persisted, ADR-074.
  - `7bfab60` **T2/D2–D5** Handwritten switch, strong banner, all-values chip policy, save gate
    (device-verified on both platforms).
  - `494a587` Phase 4/5 closed on the owner's attestation; crop decision recorded.
  - `6206bce` **T3/D6** candidate chips + **T4/D9** detail tag; ADRs 075–077; `dev/measure` gated.
  - `8feb265` this handoff (the 2 Dec version).
  - `59aedeb` **T5/D10** `.maestro/scan/handwriting-review.yaml` + `scripts/make-scan-fixture.mjs`.
  - `cadae8a` **T6/A5 fix** — a scanned blood group is now written when the profile has none (ADR-078).
  - `fee4b10` **T9/A7** docs (README, AGENTS, PRIVACY, ARCHITECTURE, TESTING) + the blank-screen ADR-079
    and its regression test.
- Last gate (**4 Dec 2026**): `typecheck` 0, `lint` 0, `deps:check` 298/735 0 violations,
  `format:check` clean, **98 suites / 859 tests**. `expo-doctor` still reports the same 3 **pre-existing**
  patch notices (`expo` 58.1.0→58.1.1, `expo-file-system`, `expo-router`; `package.json` is untouched vs
  `main`, so it is registry drift).
- `docs/DECISIONS.md` ends at **ADR-079**; your next new ADR is **ADR-080**.

---

## 4. What is DONE and what is LEFT

**Done** (evidence in `docs/PHASE7-PROGRESS.md`, section "Evidence log — 4 Dec 2026"): D1 detection
(ADR-071); **D1b** pipeline wiring + `handwriting_likely`; **D2** switch, **D3** banner, **D4** chip
policy, **D5** gate; **D6** candidate chips and **D9** detail tag — now **device-verified on both
platforms** (chip replaces the name, clears the row's chip, saves the chosen name; the tag disappears and
`reviewed_at` becomes a number); **D7** crop decided against; **D10** the Maestro flow, green on both
devices; **A3/A4** walked on both platforms; **A5** with both answers on Android, plus the defect it
exposed and its fix (ADR-078); **T2's three open sub-checks** (force-stop banner, toggle on a printed
page, 360 dp + 1.3 font) ; **A7** docs and **T9** the blank-screen timer (ADR-079). **A8** closed on your
attestation.

**Left — the work:**

1. **T8 / D8 + A6, the only task in the phase that is not done.** The answer sheet in
   `private-samples/LABELS.md` is what unblocks it. Still missing: per-engine field accuracy (medicine
   names exact and top-3, doses, frequencies), the printed accuracy table, the measured printed
   thresholds, **OCR time per page and PDF rasterising time** (the `/dev/measure` harness scores pages but
   records no timings — add timing fields first), and a **fresh Android install with no ML Kit text
   model**. Measured so far: the formulary's lookup cost, 58 ms cold and ~1.2 ms warm, in Node on the
   dev Mac (not a phone).
2. **T12, as a true final gate**, once T8 lands: re-run `npm run doctor` and produce the phase report.
   The report in `docs/PHASE7-PROGRESS.md` for 4 Dec is a **status** report and says so.
3. **A5 on iOS** — one walk-through, same dialog, same branch; not observed there yet.
4. Optional, not Phase 7 scope: at 360 dp with font scale 1.3 the Home greeting clips and `AppFactGrid`
   stays two-column, so a wrapped value sits under its neighbour's Check chip (ADR-068's one-column
   fallback needs a larger scale). Recorded in the T2 evidence row.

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

## 9. What each remaining task must prove

Add one row per task to the **this session** evidence log in `docs/PHASE7-PROGRESS.md`, tick the box only
when every line below is observed, update the traceability row. A tick without a log row is a lie the next
session inherits.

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
   confirm **98 suites / 859 tests** before touching anything.
2. **T8 is the only task left.** It is all measurement, no features. Read its entry in
   `docs/PHASE7-PROGRESS.md` first: the harness records no timings, so the first commit adds
   `Date.now()` brackets around prepare, rasterise (per page) and recognise (per page) in
   `app/dev/measure.tsx` and writes them into `report-<engine>.json`. Then run it on both engines with
   the labelled samples in `Documents/measure/` and transcribe the answer sheet from
   `private-samples/LABELS.md` into a comparison — aggregate numbers only in any tracked file.
3. Then the two loose ends: **A5 on iOS** (one walk-through, same dialog) and **T12 as a true final
   gate** (re-run the five checks plus `npm run doctor`, replace the 4 Dec status report).
4. Do **not** start Phase 8. The next ADR is **ADR-080**.
5. If budget runs out again: stop at a clean commit and update this file rather than leaving a half-driven
   session behind.
