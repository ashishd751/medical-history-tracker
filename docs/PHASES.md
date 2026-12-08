# Phases

Each phase ends at a **gate**: acceptance items met, checks green, report delivered, then a pause for
approval. Never start the next phase unprompted.

## Phase 0 — Foundations and spikes

- [x] Scaffold Expo SDK 58 + Expo Router + TypeScript strict
- [x] ESLint (flat) + Prettier + Husky + lint-staged + commitlint
- [x] dependency-cruiser rules for the layer model
- [x] GitHub Actions CI (doctor, typecheck, lint, dependency rules, tests)
- [x] Design tokens, Paper theme, base `ui/` components
- [x] `lib/` primitives: Result, errors, logger, ids (UUIDv7), dates
- [x] Unit tests for `lib/` (17 tests)
- [x] Android prebuild + no-camera manifest verification
- [x] `expo-doctor` 20/20
- [x] Spike (a) Paper renders identically on Android + iPhone
- [x] Spike (b) expo-sqlite + Drizzle migration on device
- [x] Spike (c) new FileSystem API write/read/delete on device
- [x] Spike (d) library-only image picker + document picker on device (no camera prompt)
      — verified on both: iOS "Private Access to Photos", Android "will only have access to the photos
      you select". No camera prompt on either; selection round-trips on both.
- [x] Spike (e) PDF → images (`react-native-pdf-thumbnail`, ADR-015)
- [x] Spike (f) OCR candidate accuracy on real samples (ADR-015, ADR-016)
- [x] Spike (g) expo-print HTML → PDF
- [x] Spike (h) zip/unzip a 50-file folder
- [x] Spike (i) formulary dataset licence check → RxNorm (ADR-009)
- [ ] Gate report

## Phase 1 — Data core and manual records

- [x] Drizzle schema + migrations for all tables; repositories; person scoping
- [x] First-launch onboarding
- [x] Create/edit/delete record with every field
- [x] Home snapshot card, records timeline with search/filters, record detail
- [x] Repository + migration tests; Maestro manual-create flow
- [x] All user-facing dates render as `DD/MM/YYYY` (ADR-017); no raw `YYYY-MM-DD` visible anywhere
- [x] Bugfix pass on `bugfix/phase-1` (see `docs/PHASE1-BUGFIX-PROGRESS.md`):
  - [x] Records timeline pagination: 25-row pages, one month header across page boundaries (ADR-024).
        **Phase 8 no longer needs pagination.**
  - [x] FTS5 trigram search over records, trigger-maintained index, `rebuildSearchIndex()` (ADR-023)
  - [x] Truthful result count in the Records header (`records.count`, same predicate as the list)
  - [x] Tab labels: `typography.tabLabel` (15/20), one line, capped font scaling (ADR-027)
  - [x] Filters in the list header; 250 ms search debounce (ADR-027)
  - [x] `AppChoiceGrid` full-width choices on the form, onboarding, settings, filters and profile
        (ADR-025)
  - [x] `AppScreen` bottom inset only on pinned-footer screens (ADR-026)
  - [x] Profile uses the full width: two-column fact grid plus full-width medical rows
  - [x] Component tests, a search benchmark (`npm run bench:search`) and the docs to match
  - [x] Follow-up review: Home snapshot grid, record-title hierarchy, dialog radius (ADR-028)

## Phase 2 — Attachments

- [x] Library image + PDF/file pickers, compression, thumbnails, SHA-256 (ADR-030 to ADR-032)
- [x] Relative-path FileStore, orphan sweeper, zoomable viewer (ADR-034, ADR-035)
- [x] Prescription "upload image or type" control
- [x] Files survive restart; deleting a record deletes its files; still no camera permission
      — verified on the Android emulator (EXIF upright, resize, checksum, staging across a kill,
      cascade delete, sweeper); see `docs/PHASE2-PROGRESS.md`. The iOS photo picker did not present
      under automation in this session and still needs a manual pass.

## Phase 3 — Profile and measurements (MVP)

- [x] Measurement history, BMI, BP categories, current-medication rule
      — `profileRepository.snapshot()` derives everything from `measurement` rows; `listCurrent` now
      applies the end-date rule (ADR-038, ADR-043).
- [x] `computeProfileDiff` + "Profile updated" sheet with Undo
      — Undo flags rows out of the profile instead of deleting them (ADR-039 to ADR-041).
- [x] Blood-type confirmation, backdated-record behaviour
      — a recorded group is only replaced after an explicit confirmation (ADR-044).
- [x] Profile screen with history
      — kind picker, trend from plain Views, standalone measurements with delete (ADR-045).
      Verified on the iOS simulator and the Android emulator; see `docs/PHASE3-PROGRESS.md` for the
      per-item results and the two remaining large-text truncations (Phase 8).

## Phase 4 — PDF export

- [x] Column picker, filters, sort order, profile header, landscape logic, repeated headers
      — the document is paginated by hand (14 rows landscape / 16 portrait) because iOS's print
      renderer does not repeat `thead`; verified with 1,000 records on both platforms (ADR-048).
- [x] Share via expo-sharing; verified on both platforms; 100+ records
      — 120 and 1,000 synthetic records on the iOS simulator and the Android emulator; see
      `docs/PHASE4-PROGRESS.md` for the per-item results, timings and what was not verified.

## Phase 5 — Backup and migration

- [x] Zip bundle with manifest + checksums
      — one archive (`manifest.json`, `data.json` by SQL column name, `attachments/`, `thumbs/`), a
      drift test that fails if a migrated column is not covered, versions negotiated rather than
      guessed (ADR-052, ADR-053).
- [x] Import preview, Replace/Merge, atomic import
      — inspect (zip-slip whitelist, caps, Zod, `dataSha256`, per-file sha256) → preview → Replace in
      one transaction with a directory swap and rollback, or Merge by id (ADR-054 to ADR-056).
      Backups written before schema v3 are upgraded; newer ones are refused.
- [ ] Round trip Android → iPhone → Android lossless; corrupted file rejected safely
      — device-verified in both directions except **both cross-platform directions are now verified by
      hand**: Android-made on iOS and iOS-made on Android (owner, 1 Dec 2026); Create, host inspection,
      Replace, the new-phone path, Merge, three rejections and post-restore search pass on the Android
      emulator; Create, inspection, Replace, the new-phone path, Merge and search pass on the iOS
      simulator. Still open: the rejections on iOS, kill-during-import, device volume, and the passphrase
      on iOS. See `docs/PHASE5-PROGRESS.md` for the per-item table.

## Phase 6 — Scan to fill (printed documents)

- [ ] Tier 1 OCR adapter, staging/normalise, PDF pages, classifier
      — **classifier and the engine-independent contract done** (ADR-062, ADR-063, 68 tests); the
      `expo-ai-kit` adapter, the all-pages PDF renderer and the scan service are not started.
- [ ] Lab + prescription parsers, formulary matcher
      — **both parsers done** against a 72-analyte dictionary, tested in both engine shapes on
      synthetic fixtures; the formulary matcher is not started.
- [ ] Review form with Check chips and general banner
      — **done** (T11): pinned original, banner, per-field chips that clear on edit or tap, a
      collapsible recognised-text card, the save gate and the discard question. Android verified;
      the iOS picker steps are owed to Ashu. See `docs/PHASE6-PROGRESS.md` for the device table.

## Phase 7 — Handwriting hardening

- [x] Handwriting detection + user override
      — `assessHandwriting` (dictionary hit rate, line irregularity, ML Kit confidence as extra evidence,
      authoritative user toggle), **calibrated on the owner's 18 labelled samples** and measured on both
      engines: every sample labelled handwritten is flagged; printed false positives 0/9 on iOS and 3/9 on
      Android. See ADR-071 and `docs/PHASE7-PROGRESS.md` (T9).
- [x] Persistent handwriting banner, save gate, candidate chips
      — the detector now runs in the scan pipeline and its verdict lands in `attachment.handwriting_likely`
      (ADR-074); the review screen shows a strong, non-dismissible handwriting banner with **View
      original** / **I've checked everything**, an authoritative **Handwritten** switch, a Check chip on
      **every** pre-filled value while the page is handwritten, and a save gate that opens on an
      unacknowledged banner or any remaining chip (ADR-074); drug names carry up to three formulary
      candidates plus **As read: …** (ADR-076), and an unconfirmed scanned row says **“Read from a scan,
      not checked”** in the record detail until it is tapped (ADR-077). The banner, the switch, the
      value chips and the gate are verified on **both** platforms (T2), and so are the candidate chips
      (T3) and the detail tag (T4) — including that the tap replaces the name, clears the row's chip and
      stamps `reviewed_at`; a Maestro flow walks the banner, the gate, a dismissal that saves nothing,
      a removed reading's chip and the discard dialog on both platforms (T5, D10). The crop step was
      decided against and **not shipped** (ADR-075). Vitals printed on a page pre-fill the form and
      reach the profile on both platforms (A4), and a blood group read from a scan asks before it
      replaces a stored one — it is now also applied when the profile has none, which the walk-through
      found was being dropped (ADR-078). See `docs/PHASE7-PROGRESS.md`.
- [x] Owner-review fixes after the first hands-on session (ADR-073): prescription text is the Rx
      section, weight ignores birth weight, the duplicate-key warning is gone, current medication
      moved from Home to Profile, and a medication can be stopped without deleting its record.
- [x] Thresholds tuned on real samples; honest accuracy table in DECISIONS.md
      — **both measured.** Detection thresholds are in ADR-071; field-level accuracy and timings are in
      **ADR-080**: printed medicine names 17/27 (Apple Vision) and 16/27 (ML Kit), handwritten names
      **0/16 on both**, printed doses 10/17 and 2/16, OCR 1096 ms/page and 195 ms/page, rasterising 77
      and 53 ms/page. The formulary lookup is 58 ms cold / ~1.2 ms warm. The measurement also found and
      fixed the fresh-install message (a new phone was told to "try again" when the model had never been
      downloaded). Reproduce with `scripts/scan-accuracy.mjs`; `docs/TESTING.md` section 14 has the
      commands.

## Phase 8 — Polish and release

- [ ] Records table view; accessibility audit; empty/error states; dark mode (pagination already shipped
      in Phase 1, ADR-024)
- [ ] Signed APK + iOS build; `docs/RELEASE.md`; no camera permission; no network calls
- [ ] Install on a family phone using the written instructions

## Phase 9 — Optional vision engines

- [ ] Tier 2 on-device VLM spike
- [ ] Tier 3 bring-your-own-key cloud spike (off by default, per-upload consent, secure key storage)
- [ ] Accuracy comparison against Tier 1
