# Decisions (ADRs)

Short records of non-trivial choices. Newest last. Format: context, options, decision, consequences.

---

## ADR-001 Git identity is repo-local

**Context.** The machine's global `user.email` is the user's work address; this repository is
public and personal. An earlier commit was authored with the work address.

**Options.** (a) change global identity, (b) repo-local override, (c) per-repo `includeIf` blocks.

**Decision.** (b) Repo-local `user.email = ashishd751@gmail.com`; global config untouched because
work repositories rely on it. A pre-commit hook fails the commit if the identity is wrong.

**Consequences.** New personal repos must set this again; the hook makes the mistake loud. The
original commit was rewritten (author + committer) and force-pushed with `--force-with-lease`.

---

## ADR-002 JDK 17 from Homebrew instead of Azul Zulu

**Context.** Expo/React Native document Azul Zulu 17. The cask is a `.pkg` installer requiring sudo;
this environment has no passwordless sudo.

**Options.** (a) Zulu cask (needs password), (b) Homebrew `openjdk@17` keg-only (no sudo),
(c) system JDK 26 (installed, unsupported — RN warns "problems using higher JDK versions").

**Decision.** (b). `JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home`
exported from `~/.zshrc`. Same JDK major version, different distribution.

**Consequences.** Gradle/AGP 9 build against JDK 17. Android Studio's bundled JBR should be pointed
at the same JDK for consistency. Switching to Zulu later is one command and changes nothing else.

---

## ADR-003 `exactOptionalPropertyTypes` is disabled

**Context.** The spec asks for it "if practical". React Native 0.88 and React Native Paper 5.15
declare props as `testID?: string` rather than `testID?: string | undefined`, so passing a
conditionally-undefined prop at a Paper boundary fails typecheck under this flag.

**Options.** (a) keep the flag and thread conditional spreads through every Paper wrapper,
(b) disable it.

**Decision.** (b) disabled; `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride` and
`noFallthroughCasesInSwitch` remain enabled.

**Consequences.** Slightly weaker optional-property safety, in exchange for not littering the UI
layer with spread hacks caused by third-party typings we do not control.

---

## ADR-004 `react-dom` pinned to 19.3.0

**Context.** Removing web support dropped `react-dom`, but `expo-router`'s Radix dependencies
peer-depend on it. npm then resolved `react-dom@19.3.1`, which requires `react@^19.3.1`, conflicting
with the SDK-pinned `react@19.3.0`, and `npm install` failed.

**Decision.** Keep `react-dom@19.3.0` as a dependency (as the official template does) even though we
build no web target.

**Consequences.** Unused JS in `node_modules`; installs are reproducible.

---

## ADR-005 Continuous Native Generation (native folders are git-ignored)

**Context.** The spec defaults to CNG plus a local signing plugin, with an ADR required to commit
`android/` and `ios/` instead.

**Decision.** CNG. `android/` and `ios/` stay in `.gitignore` and are regenerated with
`npx expo prebuild`.

**Consequences.** App configuration lives in `app.json` + config plugins, which is reviewable.
Signing must be supplied at build time from untracked files (see `docs/RELEASE.md`). Release builds
must always start from a clean `prebuild --clean` so local edits cannot silently diverge.

---

## ADR-006 React Native Paper, wrapped

**Context.** Paper 5.15.5 is maintained by Callstack and is pure JS, so New Architecture support is
not a concern.

**Decision.** Use Paper for Material 3 primitives, but wrap every component used by features in
`src/ui/components`. Features never import `react-native-paper` directly (enforced by review and by
`AGENTS.md`).

**Consequences.** Swapping Paper later touches `src/ui` only. Component names carry an `App` prefix
to avoid clashing with React Native's `Text`/`Button`.

---

## ADR-007 No web platform, no server output

**Context.** SDK 58's default template enables web with `"output": "server"`, which contradicts the
"no servers" requirement.

**Decision.** `platforms: ["ios", "android"]` only; no `web` key, no `react-native-web` dependency.

**Consequences.** Web is not testable in a browser. `react-dom` remains as a transitive requirement
(ADR-004) but is unused at runtime.

---

## ADR-008 `android.allowBackup = false`

**Context.** Android auto-backup would copy the SQLite database and attachments to Google Drive —
the opposite of "data stays on this device".

**Decision.** Disable Android auto-backup. Migration between phones is handled by the app's own
export/import (Phase 5).

**Consequences.** Losing or factory-resetting a phone without a manual backup loses the data. The
Home screen shows a gentle in-app backup reminder after 30 days (documented in PRIVACY.md).

---

## ADR-009 Formulary source: RxNorm (Phase 6/7)

**Context.** Drug-name fuzzy matching needs a bundled, permissively licensed medicine list. Indian
brand lists match local prescriptions better but their licences vary.

**Decision.** Start with RxNorm generic names (US NLM, public domain). Revisit an Indian dataset
only after the licence is verified with the user.

**Consequences.** Brand-name prescriptions rely on the fuzzy matcher and manual entry more than with
a local list. Tracked as an open question.

---

## ADR-010 Asian BMI preset by default

**Decision.** Default to Asian thresholds (normal 18.5–22.9, overweight 23–24.9, obese ≥25); WHO
preset selectable. Labels are informational only.

**Consequences.** The user will confirm the preset with a clinician; the setting is user-changeable.

---

## ADR-011 UUIDv7 identifiers generated in `src/lib/ids.ts`

**Decision.** UUIDv7 (time-ordered) generated locally with an injectable RNG; prefers
`crypto.getRandomValues`, falls back to `Math.random`.

**Consequences.** Ids sort chronologically and index well. They are identifiers, not secrets; no
cryptographic guarantee is claimed for the fallback path.

---

## ADR-012 Watchman not installed

**Context.** The original prerequisites list asked for Watchman; Expo's SDK 58 docs state it is only
required for SDK 55 and earlier.

**Decision.** Skip it; Metro's built-in watcher is used.

**Consequences.** If file-watching becomes unreliable, installing it later is purely a performance
improvement.

---

## ADR-013 System font for Phase 0

**Decision.** Use the platform system font until the design pass. Inter will be added with
`expo-font` once the `.ttf` files and their licence are committed (they are not in the repo yet).

**Consequences.** Typography differs slightly between Android and iOS until then; the type scale is
centralised in `src/ui/tokens.ts` so this is a single-file change.

---

## ADR-014 Chips express selection with colour, not an icon

**Context.** Paper draws a checkmark for selected filter chips. Without
`react-native-vector-icons` installed that glyph renders as a tofu box (observed on Android, and
reported on iOS). Pulling in a vector-icon font package for one glyph is not justified.

**Decision.** Set `showSelectedCheck={false}` and express selection with the primary background and
on-primary text. Also removed an invalid `minHeight` from the chip's `textStyle`.

**Consequences.** No icon dependency yet. When icons are genuinely needed (Phase 8 polish), add
`@react-native-vector-icons/material-design-icons` and wire `settings.icon` once.

---

## ADR-015 Native libraries for spikes (e), (f) and (h)

**Context.** The Phase 0 spike list needs PDF rasterisation, on-device OCR and zip.

**Options and decision.**

- **PDF → image:** `react-native-pdf-thumbnail@2.0.0` (Oct 2026, RN ≥0.76). Preferred over
  `react-native-pdf-page-image`, which was last published Sep 2024.
- **OCR:** `expo-ai-kit@0.19.0` (Nov 2026, Expo module, Apple Vision on iOS / ML Kit on Android).
  It exposes `recognizeText()` returning blocks with per-line `confidence`, which HW-3 needs.
  Rejected: `@react-native-ml-kit/text-recognition` (last published Sep 2025).
- **Zip:** `react-native-zip-archive@9.5.3` (Oct 2026). It also exposes `zipWithPassword`, which
  keeps the optional passphrase stretch goal (section 14) open.

**Consequences.** Three native dependencies added; all three verified running on the iOS simulator.
Android verification is still outstanding (physical phone unavailable, no emulator image installed).

**Amendment (Android build).** `expo-ai-kit`'s Vision backend is **opt-in**: the config plugin must be
declared as `["expo-ai-kit", { "vision": true }]`, which writes `expoAiKit.vision=true` into
`android/gradle.properties` and pulls the ML Kit text-recognition dependency into the build. Without
it, `recognizeText()` fails at runtime on Android with
`ModelError: Vision is opt-in ... make a new native build`. iOS linked Apple Vision either way, so this
only bites on Android — the kind of difference a single-platform spike would have missed.

---

## ADR-016 OCR confidence cannot detect handwriting (measured)

**Context.** HW-3 proposed `handwriting.likely = true` when mean OCR confidence falls below 0.6.

**Method.** `expo-ai-kit` on both platforms — Apple Vision (iOS 27.2 simulator) and ML Kit
(Android 16 / API 36 emulator) — over the same 13 real sample images, labelled by the user as
7 handwritten / 6 not handwritten. Metric is the per-image mean of per-line confidence.

**Results — iOS (Apple Vision).**

| Group           | Files | Mean     | Range       |
| --------------- | ----- | -------- | ----------- |
| Handwritten     | 7     | **0.90** | 0.79 – 0.95 |
| Not handwritten | 6     | **0.92** | 0.86 – 0.97 |

**Results — Android (ML Kit).**

| Group           | Files | Mean     | Range       |
| --------------- | ----- | -------- | ----------- |
| Handwritten     | 7     | **0.66** | 0.58 – 0.79 |
| Not handwritten | 6     | **0.77** | 0.72 – 0.82 |

**At the proposed 0.60 threshold.**

| Engine             | Handwritten caught | Printed false positives |
| ------------------ | ------------------ | ----------------------- |
| Apple Vision (iOS) | **0 / 7**          | 0 / 6                   |
| ML Kit (Android)   | **2 / 7 (29%)**    | 0 / 6                   |

**Decision.** Confidence cannot carry HW-3 on either engine, and the same number does not mean the same
thing on each: ML Kit separates by 0.11 and sits ~0.25 lower overall, Apple Vision separates by 0.02.
Therefore:

1. thresholds must be **per engine**, never shared;
2. on iOS, ignore confidence as a document classifier entirely;
3. on Android, confidence may only _add_ evidence;
4. HW-3 relies primarily on the user's "Handwritten" toggle, dictionary-hit rate and line-height
   irregularity, and defaults to **over-warning** when they disagree.

Confidence remains useful as a per-field pre-fill gate, which is a different question from "is this
document handwritten".

**Caveats.** 13 images from one household, one document type each. The engines also disagree on the
text itself — 574 lines (Vision) vs 602 (ML Kit) for the same 13 images — so parser accuracy will need
per-platform measurement too.

**Consequences.** Phase 7's acceptance test is "every handwritten sample shows the strong banner",
not "mean confidence below X". This table is the baseline that Phase 7 must beat or justify.

---

## ADR-017 Dates: ISO in storage, DD/MM/YYYY on screen

**Context.** Dates without time are stored as `YYYY-MM-DD`, which sorts correctly and avoids timezone
drift. The owner wants every date the user sees rendered as `DD/MM/YYYY`, consistent across Android
and iOS.

**Options.** (a) render with `toLocaleDateString` and let the device locale decide; (b) format the
stored string directly.

**Decision.** (b). `formatDisplayDate()` in `src/lib/dates.ts` slices the stored `YYYY-MM-DD` and
returns `DD/MM/YYYY`, zero-padded. No `Date` object, no locale dependency. The `locale` parameter was
removed so no caller can accidentally reintroduce locale-dependent output. Invalid input is returned
unchanged so a bad value is visible rather than silently blanked.

**Consequences.**

- Storage format is unchanged; migrations and sorting are unaffected.
- 24-hour vs 12-hour times are a separate question and not covered here.
- Month section headers on the Records timeline remain textual labels ("November 2026"), not dates.
- The native date picker still shows the OS's own format while open; the chosen value is echoed beneath
  it as `DD/MM/YYYY`.
- Phase 4's PDF export must use the same helper so the printed output matches the app.

---

## ADR-018 Forward-only SQL migrations driven by `PRAGMA user_version`

**Context.** Phase 1 introduces the first real schema. Migrations must run on first launch, must be
reviewable in the pull request, and must be testable from every prior version. `drizzle-kit` is not a
dependency, and its generated `migrations.js` bundle hides the SQL that actually runs.

**Options.** (a) `drizzle-kit generate` + `drizzle-orm/expo-sqlite/migrator`; (b) ordered migration
modules containing plain SQL, applied by a small runner that tracks `PRAGMA user_version`.

**Decision.** (b). `src/data/migrations.ts` holds an immutable ordered list of
`{ version, name, statements }`; `src/data/migrate.ts` applies every migration above the current
`user_version`, each one inside a single transaction that also sets `user_version = N`. There are no
down-migrations — a released version only ever moves forward.

**Consequences.**

- The SQL in the repository is exactly the SQL that runs on the device, so it can be reviewed and
  tested directly.
- `src/data/schema.ts` and the SQL are maintained by hand; a **schema-drift test** compares the
  migrated database (`PRAGMA table_info` / `index_list` / `foreign_key_list`) against the Drizzle
  definitions, so the two cannot silently diverge.
- Every migration is tested from every prior version, which makes a future v2 covered automatically by
  the existing loop rather than by a new bespoke test.
- Adding `drizzle-kit` later stays possible: it can generate SQL that is copied into a new migration
  module, without adopting its migrator.

---

## ADR-019 Repository tests run on real SQLite via Node's built-in `node:sqlite`

**Context.** Repository behaviour (constraints, cascades, transactions) must be tested, not mocked.
Jest cannot load the native `expo-sqlite` module, and Drizzle's expo driver talks to a synchronous
client surface (`prepareSync` → `executeSync` / `executeForRawResultSync`).

**Options.** (a) `better-sqlite3` dev dependency + Drizzle's `better-sqlite3` dialect; (b) a
`node:sqlite`-backed shim implementing the expo-sqlite client surface, keeping the **same** Drizzle
dialect as the app; (c) mocking Drizzle itself.

**Decision.** (b). `src/data/testing/testDatabase.ts` opens `new DatabaseSync(':memory:')` and exposes
`prepareSync`, which is the only client method the expo driver uses. Tests therefore exercise the real
session, the real transaction handling and the real SQL, with **no new dependency** and no second
dialect to keep in sync. Verified before implementing: real Drizzle queries, `ON DELETE CASCADE`,
`PRAGMA user_version` and rollback all behaved correctly through the shim.

**Consequences.**

- `node:sqlite` is still marked experimental in Node 24 (it prints a warning and its API may change).
  The risk is confined to one adapter file; swapping its internals for `better-sqlite3` would not touch
  a single repository.
- Tests declare `@jest-environment node` and stub `expo-sqlite`, because
  `drizzle-orm/expo-sqlite/index.js` re-exports a live-query hook that imports the native module at
  runtime.
- This is a **test-only** dependency on a Node built-in: nothing in the app bundle changes, and the app
  still ships only `expo-sqlite`.
- Loading `@types/node` project-wide (tsconfig `types`) is the price of typing that harness, so an
  ESLint `no-restricted-globals` rule bans `process`, `Buffer`, `require` and friends in `src/` and
  `app/` — device code cannot quietly start using APIs the React Native runtime does not have.

---

## ADR-020 Repositories are synchronous, and transactions take synchronous callbacks

**Context.** Drizzle's expo-sqlite session is synchronous: it prepares with `prepareSync`, executes with
`executeSync`, and brackets a callback with `begin`/`commit`/`rollback` **without awaiting it**.

**Options.** (a) wrap every repository call in `Promise.resolve()` for a future async driver; (b) expose
the synchronous API the driver actually has.

**Decision.** (b). Repository functions are synchronous and return `Result<T, AppError>`; every write
uses `db.transaction((tx) => { … })` with a **synchronous** callback.

**Consequences.**

- A measured trap, not a theoretical one: an `async` transaction callback commits before its `throw`, so
  the rollback never happens (observed during the Phase 1 probe: the "rolled back" row was still
  present). Repository write paths are sync by design and a rollback test guards it.
- Async work (file I/O in Phase 2, zip in Phase 5) stays outside repositories, in `fileStore`/platform
  code, which is where it already belongs.
- TanStack Query accepts synchronous `queryFn`/`mutationFn` results, so features are unaffected.
- Long DB work runs on the JS thread. At one family's data volume this is milliseconds; it is revisited
  only if a measurement shows otherwise.

---

## ADR-021 `@react-native-community/datetimepicker` for date entry

**Context.** The record form needs a date picker. Phase 1 has no way to enter a date without either a
native picker or a hand-built text field, and the phase spec requires a native picker with the chosen
value echoed as `DD/MM/YYYY` (ADR-017).

**Options.** (a) `@react-native-community/datetimepicker`; (b) a hand-rolled calendar; (c) a plain text
field parsing `DD/MM/YYYY`.

**Decision.** (a), at the version Expo pins for this SDK (`9.2.1` in `bundledNativeModules.json`), so the
native side matches the platform toolchain. It requests no permissions, makes no network calls and adds
no camera capability.

**Consequences.**

- One native rebuild per platform (prebuild + `pod install` / Gradle), which Continuous Native Generation
  already makes routine (ADR-005).
- The OS picker renders its own locale while open; the field beneath it always echoes `DD/MM/YYYY`, which
  is the value the user is agreeing to.
- If a future SDK drops it, the fallback is (c): a validated `DD/MM/YYYY` text field.

---

## ADR-022 Settings and the record draft live in `app_setting`

**Context.** Phase 1 needs persistent preferences (units, BMI preset, active person, onboarding state)
and a record draft that survives the app being killed. No key-value storage dependency is installed.

**Options.** (a) add `@react-native-async-storage/async-storage`; (b) store both in the existing
`app_setting` table behind the settings repository.

**Decision.** (b). Values are JSON-encoded TEXT under stable keys (`settings.units`, `settings.bmiPreset`,
`settings.activePersonId`, `settings.onboardedAt`, `draft.record`), read through one typed accessor that
applies defaults and Zod validation.

**Consequences.**

- One storage mechanism, one backup path (Phase 5 exports the database anyway), and no new dependency.
- Draft writes are debounced (~400 ms) and the payload is capped at 64 KB so a runaway form cannot bloat
  the database; the draft is cleared on save or explicit discard.
- Backups therefore include the draft. That is acceptable for a single-family device and is simpler than
  a separate file.

---

## ADR-023 Full-text search over records uses FTS5 with the trigram tokenizer

**Context.** The timeline searches title, condition, symptoms, facility, prescription text, comments and
the doctor's name. Symptoms are the field people actually search ("headache", "cough"), and they are
stored as a JSON array in one TEXT column. The pre-FTS predicate was six `instr(lower(column), ?)` tests
plus a doctor subquery, so every query was a full scan whose cost grew with the number of records.
Phase 1 closed with an open question: if symptom search feels slow over years of data, normalise
symptoms into their own table (migration v2). The answer was to make it fast if volume demanded it.

**Options.** (a) a normalised `record_symptom` table with joins; (b) an FTS5 index over the searchable
columns, external-content over `record`; (c) keep `instr` and add indexes; (d) FTS5 with the default
`unicode61` tokenizer.

**Decision.** (b), with `tokenize='trigram'`, added as migration v2:

- `record_fts` is an external-content FTS5 table over `title, condition, symptoms, facility,
prescription_text, comments`, keyed by `record.rowid`. Migration v2 backfills it, and `AFTER
INSERT/DELETE/UPDATE` triggers keep it in step — including rows removed by the person-delete cascade
  (a test proves the delete trigger fires).
- Needles of three or more characters become one quoted FTS phrase (`"ache"`), so punctuation and
  `AND`/`OR`/`*` cannot turn the search box into query syntax. Fewer than three characters fall back to
  `instr`, because trigram cannot match a shorter string; in that branch symptoms are walked with
  `json_each` instead of scanning the raw JSON, so searching `"` no longer matches every record that has
  any symptom.
- A doctor's name is matched through a subquery over `doctor`, not copied into the index: the table is
  tiny, and renaming a doctor must not require re-indexing every record.
- The FTS branch is written as `record.rowid IN (SELECT rowid FROM record_fts WHERE record_fts MATCH ?)`
  and the caller's `WHERE` already scopes the person. This shape matters: joining `record` inside the
  subquery let SQLite drive from the person index and probe the FTS table once per row — **440 ms** for
  a rare term over 10,000 records on the benchmark data, against **0.33 ms** in the shape above.
- `rebuildSearchIndex(db)` runs FTS5's `rebuild` command. It exists because the index is keyed by
  `rowid`: `VACUUM` may renumber rowids and silently desynchronise it. **The app must never run
  `VACUUM`.** Phase 5's backup import must call `rebuildSearchIndex` after a bulk write that bypasses
  triggers.

**Why trigram.** Symptom search is substring search: a person typing `ache` expects `headache`, and
`coug` expects `cough`. `unicode61` only matches token prefixes, so it would need a normalised table of
whole words and would still miss mid-word input. Trigram also makes the JSON array's own punctuation
harmless for 3+ character queries, because a phrase like `"***"` matches no word trigrams.

**Benchmark** (`npm run bench:search`; Apple M4 Pro, macOS, Node 24.14.0, SQLite 3.51.2, 20,000 synthetic
records — 10,000 per person — 15.3 MiB, 21 timed runs after 3 warm-ups):

| scenario                        | instr median | instr p95 | FTS median | FTS p95 | FTS speed-up |
| ------------------------------- | -----------: | --------: | ---------: | ------: | -----------: |
| common `ache` · page (LIMIT 25) |      0.12 ms |   0.13 ms |    1.04 ms | 1.16 ms |         0.1× |
| rare `sarcoidosis` · page       |      8.01 ms |   8.53 ms |    0.33 ms | 0.42 ms |          24× |
| common `ache` · count           |      5.95 ms |   6.78 ms |    1.74 ms | 1.81 ms |         3.4× |
| rare `sarcoidosis` · count      |      7.63 ms |   7.95 ms |    0.27 ms | 0.30 ms |          28× |

Both sides return the same rows. The common page case is the one where the old scan wins: the
`(person_id, date)` index delivers rows in display order, so an `instr` scan can stop after 25 matches.
FTS has to collect every match in the index and sort it before applying the limit, so it pays ~1 ms for
4,262 matches. Even there the absolute cost is negligible; the cases that scale badly for `instr` —
rare terms and **counts**, which cannot stop early — are 3–28× faster, and FTS cost depends on the
number of matches rather than the size of the table. That is the property that matters as the family's
history grows, and the header count (ADR-024) runs on every filter change.

**Answers to the open question.** Yes: symptom search is now indexed with FTS5. No normalised symptom
table is needed for Phase 1; if a future feature needs per-symptom aggregation (for example "how often
did this symptom recur"), a table is still the right shape for that query, and the version-matrix test
already supports adding migration v3.

**Consequences.**

- The index costs disk and write time: every insert/update writes six columns into `record_fts` through
  a trigger. Records are written at human speed, so this is not measurable in practice.
- Trigram needs SQLite 3.34+; `expo-sqlite` in SDK 58 bundles 3.53.3 with FTS5 compiled in on both
  platforms, and the Node test harness (3.51.2) runs the same SQL.
- The index is derived data. Anything that bulk-rewrites `record` without firing triggers must call
  `rebuildSearchIndex()`; anything that renumbers rowids (i.e. `VACUUM`) is forbidden.
- The index contains the raw symptom JSON; the `<3`-character fallback no longer does. A 3+ character
  query for JSON punctuation is a curiosity, not a supported search, and returns nothing.
- Search is person-scoped in SQL, not in the index, so one family member's records can never appear in
  another's results (tested).

---

## ADR-024 The Records timeline pages 25 rows at a time; counts are a separate query

**Context.** Phase 1 closed with an open question: should the Records timeline be a virtualised list with
pagination, or is a capped history acceptable for this family's volume? Reviewing the app made the
answer explicit — there may be a lot of records over time, so paginating is the better choice. The
timeline also needs a truthful header ("42 records"), not the number of rows currently loaded.

**Options.** (a) `FlatList` over a capped in-memory list (the Phase 1 behaviour: 500, then 50); (b) keyset
pagination on `(date, created_at, id)`; (c) offset pagination with `limit + 1`; (d) a virtualised list
that loads everything in one query.

**Decision.** (c), implemented in `recordRepository.listPage(personId, filter, limit, offset)`:

- The query fetches `limit + 1` rows and returns `{ items, hasMore }`. One extra row answers "is there a
  next page?" without a second `COUNT` on every scroll.
- `RecordsScreen` uses `useInfiniteQuery` with `PAGE_SIZE = 25`, `initialPageParam: 0`, and
  `onEndReached` (threshold 0.5), so a 60-row history is three requests and the UI never holds more rows
  than the user has scrolled through.
- `buildTimeline(rows)` flattens every loaded page into month headers plus records. A month that straddles
  a page boundary produces one header, not two.
- `listSummaries` keeps a safety cap of `DEFAULT_PAGE_LIMIT = 50` for callers that genuinely want a short
  list (Home's four recent records, tests).
- The header total comes from `count(personId, filter?)`, which shares `filterConditions` with the list —
  the same date range, kinds, FTS-aware search and person scope. The screen keeps the previous number
  while the next one loads instead of flickering.
- Offset, not keyset: a page is 25 rows, ordering is stable (`date DESC, created_at DESC, id DESC`), and
  this is a single-user offline app. Keyset would need a composite cursor and would complicate the
  filter/skip logic for a gain that only matters if rows are inserted while the user pages. New records
  appear at the top on the next refresh, which is what a person expects after saving.

**Answers to the open question.** Yes: pagination is implemented now, in Phase 1. **Phase 8 no longer
needs it**; its release work is the table view, accessibility and error/empty states.

**Consequences.**

- `count()` runs on every filter change (including each settled search keystroke, after the 250 ms
  debounce in ADR-027). The benchmark in ADR-023 measures it: 1.74 ms FTS for a common term over 20,000
  records, versus 5.95 ms for the old scan.
- The count is a separate request from the page, so a slow count cannot block the first rows; the header
  may show the previous total for a moment after a filter change.
- Adding a filter means adding it to `filterConditions` only, and both the list and the count stay
  consistent. A test creates 30 matches, loads 25, and asserts the total is 30.
- Maestro's `1 record` / `0 records` assertions remain valid because the header string is unchanged.
- Any future export (Phase 4) must page through the repository rather than call `listSummaries()` with no
  limit; the 50-row cap is deliberate.

---

## ADR-025 `AppChoiceGrid` replaces Paper's `Chip` for exclusive choices

**Context.** Paper's `Chip` sizes itself to its label. Once a screen has six or eight options the pills
end at ragged, uneven widths and leave most of a row empty — the Phase 1 review described the record
form's chips as "cluttered, not using the full horizontal space". The review also asked for the same
treatment on onboarding, Settings, the Records filter sheets and the Profile edit sheet.

**Options.** (a) keep `Chip` with manual widths; (b) style Paper `Chip` through `style` overrides; (c) a
project-owned grid of equal-width pressable pills in `src/ui`.

**Decision.** (c): `src/ui/components/AppChoiceGrid.tsx`.

- `columns` is 1–4; every cell is `100 / columns` percent wide, so rows line up with the screen gutters
  and the last row does not stretch.
- Selection is shown by colour only (filled primary background, `onPrimary` text) — there is no icon
  font, so no check glyph (ADR-014). `accessibilityState.selected` carries the state for screen readers.
- It is single- or multi-select without owning the toggle rule: it reports the pressed value and the
  caller decides (the Records type filter appends/removes, the record form replaces).
- Pressing an option dismisses the keyboard first. This is both expected behaviour and the reliable way
  to dismiss it on Android in the Maestro flow.
- `testIDPrefix` keeps the existing ids (`${prefix}-${value}`), so Maestro selectors did not change.
- Used by: record form (kind, 3 columns), onboarding (sex 2, units 2, blood type 4), Settings (units 2,
  BMI preset 2), the Records filter sheets, and the Profile edit sheet (blood type, 4 columns).

**Consequences.**

- Option labels must be short: each label is `numberOfLines={1}` and will ellipsise rather than push the
  row. Every current label fits ("Female", "Imperial (ft, lb)" at two columns).
- `AppChip` stays for non-exclusive content and inline actions: the Home person switcher, medication
  tags, and the Records filter buttons that open a sheet.
- The grid is pure `ui`; it imports no repository, feature or Paper internals, so a design-system change
  stays in one file.

---

## ADR-026 Only pinned-footer screens pad the bottom safe area

**Context.** The interim fix made `AppScreen` add `insets.bottom` whenever `scroll={false}`, to stop the
record form's Save button from sitting under the home indicator. But Records is also `scroll={false}`
(it is a `FlatList`), and it lives inside the tab navigator, whose bar already clears the home indicator.
Records therefore gained a double gap at the bottom — the regression in R3.

**Options.** (a) keep the inset for every non-scrolling screen and special-case the tab screens; (b) make
the inset an explicit opt-in prop; (c) drop the inset and let footers use their own padding.

**Decision.** (b): `AppScreen` has `safeAreaBottom?: boolean`, **default false**. The root pads
`insets.bottom` only when `safeAreaBottom && !scroll`. Scrollable content keeps its own
`insets.bottom + spacing.xxl` padding inside the scroll area, where it cannot create a visible gap.

Only two screens opt in today: `RecordFormScreen` and `OnboardingScreen` — both full-screen routes
outside the tab navigator with a button pinned to the bottom. Records, Home, Profile and Settings do not.

Opt-in screens also wrap their body in a `KeyboardAvoidingView` (`behavior="padding"`), so a pinned
footer clears the **software keyboard**, not just the home indicator. Device QA found Save completely
hidden behind the Android keyboard: with edge-to-edge the window no longer resizes, so the footer has
to be lifted explicitly.

**Consequences.**

- A new full-screen route with a pinned footer must set `safeAreaBottom`; forgetting it puts the footer
  under the gesture bar, which is visible immediately on QA.
- A tab screen must never set it. `AppScreen.test.tsx` asserts default 0, the opt-in value at 34 pt, and
  that the opt-in is ignored while scrolling.
- The same test asserts the keyboard-avoiding wrapper exists only for opt-in screens, so a future
  `safeAreaBottom` screen cannot silently lose it.
- The rule is structural rather than a per-screen height guess, so devices with no home indicator
  (inset 0) need no special case.

---

## ADR-027 Records filter UX, search debounce, tab label and Profile layout

**Context.** The post-Phase-1 review found four UX problems: the tab labels were small; the Records page
spent half the screen on filters; the Profile card used only its left half; and the record form's chips
were cluttered while the fixed Save button was partly cut off. The interim commit addressed most of the
first three; this ADR records the rules so later screens stay consistent.

**Decision.**

- **Records filters** live in the `FlatList` header, not above it: a search field, two chips that open
  bottom sheets ("Type: …", "Period: …"), a "Clear filters" chip when anything is active, and a count.
  Everything scrolls away as soon as the user reads the list, because the list is the point. Filtering is
  multi-select for kind and single-select for period presets computed on the device's local calendar.
  The count is the true total from `count()` (ADR-024), not the loaded rows.
- **Search is debounced by 250 ms** (`useDebouncedValue`) before it becomes a query. Clearing the box
  applies immediately, so "Clear filters" never feels stuck. The debounce reduces both the page query and
  the count query to one per pause in typing, and stops paging from resetting on every keystroke.
- **Tab labels** use `typography.tabLabel` (15/20) instead of a hard-coded size, are `numberOfLines={1}`,
  and cap OS font scaling at `maxFontSizeMultiplier={1.2}`. Five even slots on a 360 dp phone leave
  ~72 dp each; without the cap, Android's largest font scale ellipsised "Settings".
- **Profile** uses `AppFactGrid` from `src/ui`: a two-column grid of fact tiles (label in `caption`/
  muted above, value in `subtitle` below) for Date of birth | Sex, Blood type | BMI (+ category badge),
  Height | Weight, with a hairline divider and two full-width rows for Allergies and Chronic conditions.
  The same grid is used one-column for long text and is the same visual language as the Home snapshot.
  At OS font scales of 1.5 or more it collapses to one column (`useWindowDimensions().fontScale`),
  because two columns wrapped a `DD/MM/YYYY` date mid-string on the iOS simulator at accessibility XL.
  The edit sheet uses `AppChoiceGrid` for blood type (ADR-025).

**Consequences.**

- The filters are reachable only by scrolling to the top of the list; that is the deliberate trade-off
  for giving the list the screen. The search field is still the first thing at the top of the list.
- The grid is width-driven (`100 / columns` percent), so a tablet simply gets wider tiles; no breakpoints
  or device classes are involved, and light/dark themes come from tokens.
- `AppFactGrid` keys tiles by label, so labels must be unique within one grid. Values stay strings; a
  badge or other accessory is passed as `accessory`.
- Capping tab-label scaling is a small accessibility trade-off (labels scale to 120%, not 200%). The
  alternative — truncating "Settings" — hides the destination entirely, and the tab has an
  `accessibilityLabel` and `accessibilityRole="tab"` for assistive technology. Verified on the Android
  emulator at 360 dp and 1.3× font: all four labels stay on one line in five even slots.
- The Profile test asserts the tile ids, the DD/MM/YYYY date, metric units, the BMI value and the
  four-column blood-type grid, so a layout regression fails CI even though CI cannot see pixels.

---

## ADR-028 Dialogs pin their own radius, and record rows lead with the title

**Context.** A follow-up review of the running app (iOS and Android) found three visual inconsistencies:

- The Home snapshot's four vitals had no shared column width, so each row of two facts clustered to the
  left and the card looked half empty.
- On Home and the Records timeline the record type badge read at least as large as the record title: a
  13 pt semibold caption on a filled pill next to a 14 pt semibold title.
- The unsaved-changes dialog had enormous corners, with the title and the destructive action sitting
  almost against the curve. Paper's Material 3 `Dialog` computes its radius as **7 ×
  `theme.roundness`**; our theme uses the 12 pt card token as roundness, so the dialog was 84 pt.

**Decision.**

- `SnapshotCard` renders its four vitals through `AppFactGrid` (two columns), the same primitive as the
  Profile page. Facts share the width evenly, the values use the Profile type scale, and the
  large-text one-column rule (ADR-027) applies to Home too. The Last BP block stays a full-width block
  of its own.
- `AppListRow` gives the title `body` (16/24) semibold; the type badge stays a `caption` (13) semibold
  pill. The title is the subject of the row and the badge is metadata, so the hierarchy is now explicit.
- `AppDialog` pins `borderRadius: radius.card` (12) on the dialog surface, overriding Paper's 7×
  multiple. Theme roundness stays at the card radius because other Paper surfaces depend on it.

**Consequences.**

- Home and Profile share one fact-grid primitive; a layout change lands in one file.
- List rows are a little taller because the title uses the 24 pt body line height. The accessible
  label and the Maestro text assertions are unchanged.
- Any future Paper component that multiplies `theme.roundness` can produce an unexpected radius. Check
  the rendered value and pin the token explicitly, as `AppDialog` does.
- Tests guard the two regressions: `SnapshotCard.test.tsx` asserts four 50% cells at normal text size,
  and `AppListRow.test.tsx` asserts a 16 pt semibold title beside a 13 pt badge. The dialog radius is
  verified on the simulator and emulator (a Paper-internal style is not reachable from a unit test
  without asserting implementation details).

---

## ADR-029 Every text field opts out of system AutoFill

**Context.** On the iOS 26 simulator with a hardware keyboard, focusing a record field and typing one
character brought up the system "AutoFill" prompt over the form and took the keyboard away, blocking
further input. Two problems at once: the fields were eligible for the system's form filling, and
nothing typed into a medical record should ever be offered to iCloud Keychain, Contacts or a password
manager. The app itself was not dropping keystrokes — automation typed consecutive characters, paused
past the 400 ms draft save, switched fields, saved and read the values back.

**Options.** (a) leave `textContentType` unset (the default) and treat the prompt as environment noise;
(b) opt every field out explicitly; (c) also hide the edit menu (`contextMenuHidden`) and the QuickType
bar (`autoCorrect={false}`) to remove every system surface.

**Decision.** (b), in `AppField`, so every input in the app inherits it (`AppField` backs the record
form, onboarding, Profile, Settings, medications, readings and vitals; `AppTagInput` wraps `AppField`):

- `textContentType="none"` — React Native maps this to an empty `UITextContentType`, the documented way
  to tell iOS that a field has no AutoFill semantics.
- `autoComplete="off"` — the same intent, and the value RN maps to `none` on iOS.
- `importantForAutofill="no"` — the Android opt-out, so no autofill service offers content here.

Option (c) was rejected: hiding the context menu would remove copy/paste from prescription and comment
fields, and disabling autocorrect changes text entry everywhere. If a system prompt still appears, the
next step is a targeted accessory-view change, not a global one.

**Consequences.**

- No system AutoFill prompt or credential offer on any medical field, and medical text never enters the
  keychain or contacts autofill stores. That also matches the app's no-network, on-device model.
- Copy/paste, selection and autocorrect behave as before.
- `AppField.test.tsx` asserts the three props, so a refactor cannot silently restore the default.
- The overlay is system UI. The headless simulator here has no Simulator.app, so the prompt could not be
  re-triggered with real hardware keystrokes; with the software keyboard and automation, entry across
  fields, a pause past the draft save, save and read-back all pass. If it still appears, dismissing it

---

## ADR-030 Attachments live in the documents directory under relative paths

**Context.** A backup restored on a new phone (Phase 5) must find every attachment, and the app's
container path changes between installs and between platforms. Phase 2 also has to store files for
records that do not exist yet.

**Decision.** Files are written only through `src/data/fileStore.ts`, as paths relative to the
documents directory:

```
attachments/<personId>/<recordId>/<attachmentId>.<ext>
thumbs/<attachmentId>.jpg
staging/<draftId>/<attachmentId>.<ext>
staging/<draftId>/thumbs/<attachmentId>.jpg
```

SQLite stores those relative strings and never an absolute URI. `FileStore` is built over an
injected `FileSystemPort` (one Expo implementation, one in-memory implementation for tests) and
every operation returns a `Result`. Hashing is `File.digest('SHA-256')` inside the store rather than
a separate platform port: reading a stored file to hash it is file I/O, and the file layer already
owns I/O.

**Consequences.** A restored backup resolves anywhere. Tests exercise copy/move/delete/list/hash
without a device. An absolute URI reaching SQLite is a bug, so the path builders in `src/domain`
reject segments that could escape a directory.

## ADR-031 Images are re-encoded to JPEG, and transparent PNG/WebP are flattened onto white first

**Context.** Photos arrive as HEIC (iPhone), JPEG, PNG or WebP, often 4000 px and 8 MB, sometimes
rotated by an EXIF tag. JPEG has no alpha channel and both platforms' encoders drop transparency
without compositing, which turns transparent pixels black.

**Decision.** `expo-image-manipulator` (installed, ADR-015) decodes with `maxWidth`/`maxHeight` of
2000 so a 12-megapixel photo is down-sampled while decoding and the EXIF orientation is baked into
the pixels. The result is saved as JPEG at quality 0.8, re-encoded at 0.6 then 0.45 only if the
stored file is still over 1.5 MB. PNG and WebP sources take one extra step: the normalised image is
drawn on a white `expo-print` PDF page and rendered back to JPEG with
`react-native-pdf-thumbnail`, whose renderer draws on white. If that step fails, the direct JPEG is
kept and a warning is logged rather than losing the attachment.

**Consequences.** Every stored image is upright, at most 2000 px, JPEG, under the size target, and
free of EXIF (a backup cannot leak a GPS tag). HEIC works on both platforms. The flatten step costs
about a second and a temporary PDF in the cache, only for PNG/WebP. OCR in Phase 6 receives a
2000 px JPEG, which is ample for a printed page.

## ADR-032 Device capabilities sit behind interfaces with fakes

**Context.** Pickers, the image manipulator and the PDF renderer cannot run in Jest, yet the import
pipeline is where the interesting ordering lives.

**Decision.** `src/platform/` holds one interface per capability — `ImageLibraryPicker` (library
only: there is no camera call anywhere), `DocumentPicker`, `ImageProcessor`, `PdfThumbnailer`,
`FileSharer` — with one Expo implementation each and recordable fakes in
`src/platform/testing/fakes.ts`. Platform outcomes are their own unions (`picked`, `cancelled`,
`denied`, `failed`), so the layer knows nothing about `AppError`; features map outcomes to error
codes and friendly sentences. Dependency-cruiser enforces that `src/platform` imports no feature,
data or UI module.

**Consequences.** The whole pipeline is unit-tested with the in-memory file system. Cancellation is
a distinct outcome, never an error. A picker swap (or a future scanner) is one file.

## ADR-033 Save ordering: files first, one transaction, files back on failure

**Context.** A record and its attachments must not disagree. Attachments can be picked before the
record has an id, and the database cannot be rolled back after files have moved.

**Decision.** The record form generates the record id (`uuidv7`) before saving, so final paths are
known in advance. On Save:

1. move each staged file and thumbnail into `attachments/…` and `thumbs/`;
2. if a move fails, move the already-moved files back to staging and stop;
3. write the record, its children and its attachment rows in **one** transaction (the repository
   takes `attachments` and `removedAttachmentIds`);
4. if the transaction fails, move the files back to staging;
5. after a successful commit, delete the files of removed rows and the empty staging folder.

`recordRepository.remove()` reads the attachment paths inside the transaction and returns them, so
the screen can delete the files after the commit. Attachment rows are never written outside the
record's transaction.

**Consequences.** A failed save leaves the user's files and draft exactly as they were, ready to
retry. A failed file deletion leaves an orphan that the sweeper removes on the next launch.

## ADR-034 The startup sweeper keeps rows whose file is missing

**Context.** Files can outlive rows (a failed delete, an interrupted save, a discarded draft whose
folder remained). The original brief said a row whose file is missing should be removed.

**Decision.** After migrations, `sweepAttachmentsAtStartup()` runs in the background and deletes:
unreferenced files under `attachments/` and `thumbs/`, empty record/person folders, staging folders
that no stored draft references, and unreferenced files inside the live draft's staging folder. It
**keeps** rows whose file is missing and logs how many there were; the UI shows "File missing" on
that thumbnail and the record can still be edited or deleted deliberately. Staging paths referenced
by the stored draft are protected, so a killed app does not lose unsaved attachments.

**Consequences.** Nothing the user believes is recorded disappears silently. The sweeper is
idempotent, never throws, and is not a `VACUUM`-style job: it never touches `record_fts` (ADR-023).

## ADR-035 The viewer is in-app; a PDF is handed to another app

**Context.** A prescription photo must be readable: pinch-zoom, pan, double-tap. A PDF cannot be
rendered by this app without a viewer dependency, and the file must still be reachable.

**Decision.** `app/attachment/[id].tsx` is a modal route. Images render in `AppZoomableImage`, built
with the installed `react-native-gesture-handler` and `react-native-reanimated` (no new
dependency): pinch 1–5×, pan only while zoomed, double-tap toggles 1× and 2.5×, and zooming out
re-centres. PDFs show their first-page thumbnail and an **Open** action that shares the file through
`expo-sharing`, so the user's own reader opens it. The share sheet is also the fallback when a file
cannot be displayed.

**Consequences.** Full-screen zoom works on both platforms without another native dependency. A PDF
Open leaves the app; on a device with no reader the UI says so. `expo-sharing` never touches the
network. Jest maps Reanimated to a small inert mock; gestures and animation are verified on devices.

## ADR-036 Attachment limits

**Context.** A family phone has finite storage and a record screen must stay readable.

**Decision.** `src/domain/limits.ts` owns: ten attachments per record, 25 MB per PDF, 40 MB per
image source (it is re-encoded), images at 2000 px, thumbnails at 400 px, JPEG quality 0.8 with a
1.5 MB target. Allowed types are JPEG, PNG, HEIC/HEIF, WebP and PDF; anything else is refused with
one sentence. Checks happen twice: before copying (a rejected file is never written) and again on
the real staged size for PDFs. The reason (`unsupported_type`, `too_large`, `too_many`) is mapped to
user text in the service, so the form never composes an error message.

**Consequences.** A 26 MB PDF is refused without being copied. A picker that withholds a size cannot
cause a false rejection, because the real size decides. Raising a limit is a one-line change plus a
test.

---

## ADR-037 The SDK patch set is upgraded as a unit, and `expo-doctor` is pinned

**Context.** CI failed at `npx expo-doctor` on a branch that changed no dependencies. `expo@58.1.0` and
new patches for eight Expo packages were published hours earlier; because the doctor was fetched with
`npx` (unpinned), its "packages match the installed Expo SDK" check started failing on every branch,
including `main`.

**Decision.** Take the versions the SDK now expects (`npx expo install --fix`: `expo ~58.1.0` plus
`expo-crypto`, `expo-dev-client`, `expo-file-system`, `expo-image`, `expo-router`, `expo-sharing`,
`expo-splash-screen`, `jest-expo`), which also adds the `expo-image` config plugin to `app.json`, and
pin the doctor as a dev dependency (`expo-doctor@1.21.9`), run by name. Its check set now changes only
when someone bumps that pin deliberately.

**Consequences.** CI is reproducible and version drift becomes a reviewable commit. Changing native
package versions means both development builds must be rebuilt (`expo prebuild` + `pod install`;
`./gradlew assembleDebug`) before device results are trusted again; the Phase 2 device evidence was
recorded against `expo@58.0.26`.

## ADR-038 The profile is a derived snapshot, and changes are a pure diff

**Context.** The product brief asks for a profile that shows the newest height, weight, derived BMI,
last blood pressure, blood type and current medication, and for a sheet that says what changed after
a save. It also says a backdated record must not overwrite a newer value.

**Decision.** Nothing about the profile is stored. `src/domain/profile.ts` defines `ProfileSnapshot`
and `buildProfileSnapshot()`, and `ProfileRepository.snapshot(personId, { today, bmiPreset })`
assembles it from the newest non-excluded `measurement` row per kind, the person's `blood_type` and
`listCurrent()` medication. Home and Profile both read that one query, so they cannot disagree
(section 4.3 of the phase brief). `computeProfileDiff(before, after)` is pure and returns typed
`ProfileChange` rows in metric; `formatProfileChange()` in `src/ui` is the only code that knows about
the unit setting, so comparisons never depend on it.

Equality has tolerances, because a difference the user cannot see is not news: **0.05 kg** for
weight, **0.5 cm** for height (a tenth of an inch, since height is entered in inches under the
imperial setting), blood pressure compared as rounded integers, and BMI compared at the one decimal
place the UI shows. A blood pressure that repeats the same numbers on a later date is _not_ a change
(the number is what the profile shows); the date still moves in the snapshot. BMI appears as its own
row when it moves, so the user sees the consequence of a weight change, and it is never stored.

**Consequences.** Backdating is safe by construction rather than by a rule someone must remember. A
diff is a value, so it can be tested exhaustively (24 cases in `profile.test.ts`) and reused by the
Phase 4 PDF header. A change of unit system re-renders the same diff correctly.

## ADR-039 Undo takes rows out of the profile instead of deleting them

**Context.** The brief's wording for Undo ("removes the derived measurement … but keeps the record")
would delete the record's own vitals, leaving a record that displays a weight its own form no longer
has.

**Decision.** Migration v3 adds `profile_excluded INTEGER NOT NULL DEFAULT 0` to `measurement` and
`medication`. Undo sets it for the rows the save contributed: the profile is derived again without
them, while the record keeps its values and the history keeps the row (marked "Not in profile" with
a badge). The flag is forward-only and one-way; re-including a row is not offered, because the row
is still editable through its record and a second flag flip would make the state harder to explain
than to re-enter.

**Consequences.** Undo is exact for a **new** record (the rows did not exist before) and for
newly-added medication. The alternative — deleting rows — would have made "Undo" destroy the data
the user had just typed, which is the one thing it must not do. `latest()` filters excluded rows, so
a flagged row can never win; `listByKind()` keeps returning it so the history can show it.

## ADR-040 The pending change lives in a module store, and the sheet is hosted at the shell level

**Context.** After Save the form navigates to the record's detail screen (and after a delete it goes
back), so the screen that produced the change is gone before the sheet can be shown.

**Decision.** `src/lib/profileChangeStore.ts` holds one `ProfileChangeReport` in memory and exposes
`useProfileChange()` over `useSyncExternalStore`. `ProfileChangeHost` renders the sheet once, in
`app/_layout.tsx` above the navigator. Zustand is installed but stays unused: one value read through
`useSyncExternalStore` is a dozen lines, has no provider, and is trivially testable. The store is
deliberately not persisted — a sheet that reappeared days later would offer an undo nobody connects
to anything.

**Consequences.** The sheet survives the navigation that follows the save, a second save replaces it
rather than stacking, and an app kill loses only the sheet (the data is already committed). No new
dependency.

## ADR-041 Edit and delete show the sheet, but Undo is offered only where it is exact

**Context.** The brief wants the sheet after an edit and after a delete, and says a delete shows it
"without Undo and say why". An edit replaces the record's measurement rows wholesale, so there is
nothing left to restore.

**Decision.** The report carries `undo` (a plan) _or_ `undoUnavailable: 'edit' | 'delete'`, never
both. A new record gets the plan; an edit and a delete get the matching explanation ("Editing a
record replaced its earlier values, so this change cannot be undone here. Edit the record to change
it again." / "The record and its values were deleted, so the profile went back to what it held
before. There is nothing to keep."). A save that changes nothing publishes `null`, which also clears
any sheet left over from an earlier save.

**Consequences.** Undo never leaves the profile in a state the user did not ask for, and the two
"no undo" cases explain themselves instead of showing a disabled button. Verified on both platforms
(item 3 of the device checklist).

## ADR-042 Sheets, grids and dialogs at large text and with the keyboard open

**Context.** The add-measurement sheet has seven kind pills, two fields, a date and a primary
button. On the Android emulator the button sat behind the software keyboard; at the largest iOS
accessibility text size the pills rendered as "H…", "W…" and the record form's Save label
truncated.

**Decision.** Four small changes in `src/ui`: `AppSheet` wraps its content in a
`KeyboardAvoidingView` (`padding` on iOS, `height` on Android, whose Modal window does not resize);
`AppChoiceGrid` allows two lines per pill, so a wrapped word stays readable; `AppDialog`'s action
row wraps, so a long confirm label moves to its own line instead of being clipped (the blood-type
dialog also uses the short labels "Change" and "Clear"); and a list row's subtitle gets three lines
while its accessibility label reads "value, source, date" instead of just the value.

**Consequences.** Verified on both platforms at 360 dp / font scale 1.3 and at iOS accessibility XL.
Two truncations remain at the extreme size — the "Glucose" pill and the record form's
"Vitals · Height (cm)" label — and are listed for the Phase 8 accessibility audit.

## ADR-043 "Current medication" is one rule, with today injected

**Context.** `listCurrent` filtered on `status = 'ongoing'` only, so a medication whose end date had
passed still appeared on Home.

**Decision.** `isCurrentMedication({ status, endOn }, today)` in the domain is the definition:
ongoing, and either no end date or an end date on or after today. The repository's SQL matches it
(`end_on IS NULL OR end_on >= ?`), takes `today` as an argument defaulting to the device's local
date, and a test asserts the two agree row by row. Rows an undo excluded are left out here too
(ADR-039).

**Consequences.** A medication that ends today is still current; one that ended yesterday is not,
even if its status was never changed. "Today" is the device's local calendar date, never UTC. The
app has **no screen that sets an end date** in this phase — the column, the rule and its tests
exist for Phase 5/6 to use.

## ADR-044 A recorded blood type is never replaced without confirmation

**Context.** A blood type is the one profile value where a wrong number has consequences in an
emergency, and Phase 6 will let a scanned document propose one.

**Decision.** `requiresBloodTypeConfirmation(previous, next)` is true whenever a value is already
recorded and the new value differs — including clearing it. Setting a blood type for the first time
is silent. `AppBloodTypeDialog` is a presentational, reusable component; the rule lives in the
domain so Phase 6 applies exactly the same test. Because a Paper dialog renders into the app window
and the edit sheet is a `Modal` above it, the sheet closes while the question is asked and reopens
afterwards with the rest of the draft intact.

**Consequences.** Cancel keeps the recorded value and returns to the sheet. Verified on both
platforms (item 5).

## ADR-045 Standalone measurements: added on Profile, edited in their record

**Context.** The Profile screen could not change height or weight; the brief asks for an
"Add measurement" action and a deletable history.

**Decision.** "Add measurement" opens a sheet with a kind picker, the value(s) in the user's units
and a date defaulting to today. `toMeasurementSubmission()` converts to metric **before**
range-checking against `src/domain/limits.ts`. A row created this way has no `record_id`, so the
history offers Delete (with confirmation); a row that came from a record shows "From record", opens
that record when tapped, and has no Delete — its value is edited there, which keeps one owner per
number. The trend is a row of plain `View` bars (no charting dependency); the values it stands for
are all listed below it.

**Consequences.** The profile can be corrected without inventing a record, and a record's own vitals
can never be edited from two places.

## ADR-046 Real-device findings that changed the UI

**Context.** Driving Phase 3 on the simulator and the emulator exposed four things Jest could not.

**Decision.**

1. "Edit profile" moved from the header's right corner into the body: the dev client draws its
   floating menu button exactly there, so the tap opened the dev menu instead (the same fix
   `RecordDetailScreen` needed in Phase 2).
2. A confirmation dialog cannot be raised from inside a sheet (see ADR-044).
3. The sheet's keyboard handling and the large-text wrapping are in ADR-042.
4. A list row's accessibility label includes its subtitle and date; a row that only announced
   "70 kg" hid both where the value came from and when.

**Consequences.** Everything above was re-verified on both platforms afterwards. The dev-menu
collision only affects development builds, but moving the button also gives the primary action a
full-width target on a phone.

## ADR-047 Where the PDF export lives, and the one column added to FR-10

**Context.** The export needs a table model, compact cell text, an HTML document and an
orchestrating service. The domain layer owns no user-facing string, but every cell needs unit
symbols, enum labels and `DD/MM/YYYY`.

**Decision.**

- `src/domain/export/` owns the **layout**: `EXPORT_COLUMN_IDS` and their canonical order, the six
  defaults, normalisation of a stored selection, the A4 page sizes and the portrait/landscape rule,
  the sort comparator, the per-page row budget, `escapeHtml`/`textToHtml` and `buildExportHtml(model)`.
  `model` carries already-rendered strings, so the builder never needs a label.
- `src/features/export/exportFormat.ts` owns the **text**: the compact reading (`Hb 13.5 g/dL (13–17)`,
  `LDL 142 mg/dL (70–100) — High`), vitals, medications, symptoms, the attachment roles and the
  profile facts. It is a feature module because it imports `src/ui` formatters — the same split the
  profile already uses (domain derives, `ui/format.ts` renders).
- A High/Low reading is written as the word; `Normal` and `Not flagged` are omitted, because on a
  compact page they bury the two results that matter. Colour is never the signal.
- **A thirteenth, optional column `title` (`Record`) is added.** FR-10's list omits the record's own
  title, which is the only field that names a lab panel or a vaccination, so the default export of a
  `lab_test` would not say what was tested. The default set is still exactly FR-10's six.
- The attachments column reports **roles** (`2 files: 1 prescription, 1 lab report`) rather than file
  names: a stored file's name is a generated id, and the original name is not kept (ADR-030).

**Consequences.** The HTML builder is a pure function with hostile-input tests; the formatters are
tested against the profile snapshot in the user's units. Adding a column is one entry in the id
tuple plus a label and a weight.

## ADR-048 Printing: A4, page size, and why the PDF is paginated by hand

**Context.** `expo-print ~58.0.9` writes HTML to a PDF in the cache. Its options are
`{ html, width, height, margins, base64, textZoom, useMarkupFormatter }`; `orientation` exists only
on `printAsync` and only on iOS. FR-10 wants A4, portrait up to five columns, landscape beyond, a
header row on **every** page and no row split across pages.

**Decision.**

- **A4**, defined once as 595 × 842 pt (portrait) and 842 × 595 pt (landscape) at 72 PPI, and passed
  as `width`/`height` to `printToFileAsync` — the only page-size control that behaves the same on
  both platforms. CSS carries `@page { size: A4 <orientation>; margin: 10mm 8mm }` as well.
- **The document is paginated in the builder**, one `<table>` per page, each with its own `<thead>`
  and `<tfoot>`, separated by `break-before: page`. Reason, measured on the iOS simulator:
  WKWebView's print renderer **does not repeat `thead`** on later pages, so a single long table
  printed pages 2–6 of a 120-record export with **no column headers at all**. Android (Chrome's
  print path) does repeat them, but relying on that would give two different documents.
- Budgets are 14 rows landscape, 16 portrait — below the ~20–24 rows a page physically holds, so a
  page cannot overflow and lose its header. The cost is white space at the bottom of each page.
- `tr { break-inside: avoid; page-break-inside: avoid }` keeps a record whole.
- **Limitations, recorded rather than worked around:** `FilePrintResult.numberOfPages` is correct on
  iOS and **always 1 on Android** (a 72-page export reported 1), so the UI never shows a page count;
  there are no page numbers (neither engine supports `@page` margin boxes); the profile header
  appears on page 1 only.

**Consequences.** Verified with 1,000 records on both platforms: 72 pages each, 72 header rows, 72
footers, 1,000 rows, every page after the first starting with the header (see
`docs/PHASE4-PROGRESS.md`).

## ADR-049 The exported file's name and lifecycle

**Context.** `printToFileAsync` writes `<uuid>.pdf` into the cache. The file contains the family's
medical history in plain text; this repository is public and the phone is the only copy.

**Decision.** `src/platform/exportFiles.ts` is the only module that touches an export's file:

1. `adopt(tempUri, fileName)` moves the printer's file to
   `cache/exports/medical-history-<person-slug>-YYYYMMDD.pdf` (the slug is ASCII-only, capped at 40
   characters, and `person` for a name with no Latin form, so it can never contain a path separator);
2. `clearPrevious()` deletes every file in `cache/exports/` and never throws.

`clearPrevious()` runs **at launch** (beside the attachment sweep, in `AppProviders`) and **again
before every new export** — never after `adopt`, which would delete the file about to be shared. So
at most one exported PDF exists on the device, and only until the next launch. The cache (not the
documents directory) is deliberate: the OS may reclaim it, and nothing there is a source of truth.
Sharing hands a copy to another app, which this app cannot delete.

**Consequences.** `docs/PRIVACY.md` states this. Verified on both platforms: the startup log
`Removed earlier PDF exports {"files": 1}` after a relaunch, and the folder empty at launch.

## ADR-050 The exported preferences' shape

**Context.** The column choice, sort order and last filters must survive a relaunch, and a corrupted
value must never break the screen.

**Decision.** One JSON row under `settings.exportPreferences`:

```json
{
  "columns": ["date", "symptoms"],
  "sortOrder": "newest",
  "filter": { "from": null, "to": null, "kinds": [] }
}
```

- Validated with Zod on read; **a value that fails any part falls back to the defaults as a whole**
  and logs one warning. Half-applying a damaged preference is worse than forgetting it.
- A selection is normalised on read _and_ on write: unknown ids dropped, duplicates removed, the
  canonical table order restored. An empty selection becomes the six defaults; the screen also
  refuses to remove the last column.
- **Only the two dates are stored, not the preset** ("last 30 days" is saved as the concrete range).
  On relaunch a stored range is shown as **Custom**, so it reproduces exactly the range the user
  exported instead of silently sliding forward with today's date.
- The screen writes on every change (one small upsert), so an app kill cannot lose the choice.

**Consequences.** Tested with corrupted JSON, a wrong sort order, a `DD/MM/YYYY` date and a retired
column id — each falls back to the documented defaults (`settings.test.ts`).

## ADR-051 No native print preview; the stretch appendix is skipped

**Context.** A print preview differs per platform (`printAsync` opens the OS print window, which on
iOS can be cancelled and on Android resolves immediately). FR-10 asks for a generated file that is
shared, not a print job.

**Decision.** No preview is offered, and **no direct printing** either (out of scope this phase). The
export screen _is_ the preview: person, period, types, the exact column list, the sort order, the
orientation that will be used, and a live record count from the same predicate the PDF uses. After
the share sheet closes, an in-app banner in the pinned footer reports success or the failure.

**Decision (the T7 stretch item).** The attachments **column** ships (count and roles). The
**thumbnail appendix** is deliberately **not** built: embedding base64 images multiplies the HTML and
the WebView's memory for a feature FR-10 does not ask for, and a poor thumbnail is worse than none.
It is recorded as skipped in `docs/PHASE4-PROGRESS.md` rather than half-built.

**Consequences.** The user sees exactly what will be exported before generating it, and the screen
has no platform-specific branch.

## ADR-052 Two device-review fixes: Home's medication list and the record's type

**Context.** Reviewing Phase 4 on the simulator exposed two layout problems that no test caught.

1. **Home grew with the medication list.** One chip per current medication meant that a person on a
   dozen drugs saw twelve full-height pills, pushing "Recent records" (and the Export/Back up
   buttons) off the screen. Two rows can also share a name, and two identical chips are noise.
2. **The record type floated above the date.** The detail screen's first row was
   `[badge][date][spacer][Edit]` with `alignItems: 'center'`, but `AppBadge` carries
   `alignSelf: 'flex-start'` (it is designed to hug the top of a card), so the badge ignored the
   row's centring and sat above the date — visible at every text size.

**Decision.**

- Medication chips are **deduplicated by name and capped at four** (`VISIBLE_MEDICATIONS`). When
  more exist, the section header gains the same "View all" action "Recent records" already uses, and
  it opens a bottom sheet with the full, scrollable list and a Close button. Home's height no longer
  depends on how many medications the person takes; the sheet is where the whole list lives.
- The record type **moved into `AppScreen`'s eyebrow**, above the title, and the row below is just
  the date and Edit. The eyebrow is the app's existing slot for a category caption, so the type
  reads as metadata instead of competing with the date. `AppBadge` is untouched: other screens rely
  on its top-hugging behaviour.

**Consequences.** Verified on both platforms by reading the rendered bounds: iOS
`Doctor visit` y = 122–140, title y = 142–178, date and Edit both y = 207–227; Android 300–348,
353–448, and 523–576 / 524–577. Home shows four chips plus "View all" with six medications seeded.

## ADR-052 A backup is a zip of `data.json`, `manifest.json` and the files

**Context.** Phase 5 has to move a family's whole history to a new phone with no server, no account
and no OS backup (`android.allowBackup = false`, ADR-008). The archive must survive a schema change,
be readable by a human with `unzip`, and never lose a column a later migration adds.

**Decision.** One zip named `medical-history-backup-YYYYMMDD-HHmm.zip` (local time: the person
reading the name is holding the phone) containing:

- `manifest.json` — `formatVersion`, `appVersion`, `schemaVersion` (the database `user_version`),
  `createdAt`, `counts` per table, `files` (`path`, `bytes`, `sha256`), `dataSha256`, `encrypted`,
  and `missingFiles` (rows whose file was gone at backup time);
- `data.json` — one array per table, **rows keyed by SQL column name**;
- `attachments/…` and `thumbs/…` at their stored relative paths.

`src/domain/backup/tables.ts` is the single descriptor of what travels: eight tables in
foreign-key-safe order, with each column's type, nullability and the value an older archive gets
(`whenMissing`). The reader (`backupRepository.readAll`) uses `SELECT *`, so a column a future
migration adds lands in every new archive without touching the writer.

**Excluded on purpose:** `record_fts` (derived; rebuilt with `rebuildSearchIndex` after an import,
ADR-023), `settings.recordDraft` (a half-typed form is not history), `settings.activePersonId`
(device state) and `settings.lastBackupAt` (it describes _this_ phone's backups). `onboardedAt`
travels: it is a fact about the family's setup, and a restore sets it anyway if absent.
`unitSystem`, `bmiPreset` and `exportPreferences` travel so the new phone looks like the old one.

**Consequences.** `backupDrift.test.ts` fails when a table or column exists in the migrated database
but not in the descriptor, which is what keeps the promise true for Phase 6's `ocr_text` and
`handwriting_likely`. The archive is a plain zip: anyone holding it can read it, which is why
`docs/PRIVACY.md` and the Backup screen both say so (ADR-057).

## ADR-053 Version negotiation: an older archive is upgraded, a newer one is refused

**Context.** `formatVersion` describes the container; `schemaVersion` describes the rows. A phone can
receive an archive written by a newer build only by hand, but it will happen eventually.

**Decision.** `checkBackupCompatibility` accepts an equal `formatVersion` and a `schemaVersion` less
than or equal to this build's. An older schema is upgraded by validating each row against the column
descriptor, whose `whenMissing` supplies exactly the value the migration used as its default (v3's
`profile_excluded = 0` is the only case today). A newer `schemaVersion` or `formatVersion` is refused
with "update the app" — never guessed at, because a column this build does not know could mean
something different rather than nothing.

Rows are validated by Zod objects built from the descriptor; unknown keys are stripped. That can only
happen with a newer schema, which is refused first, so nothing is lost by stripping.

**Consequences.** `manifestData.test.ts` proves the v2→v3 upgrade, a mandatory column's absence being
rejected, and a newer version being refused before any row is read.

## ADR-054 Merge adds by id and never overwrites

**Context.** "Merge" has to mean something precise when the same person exists on both phones.

**Decision.** `planMerge` inserts a row when its primary key is absent locally and skips it when it is
present. Ids are UUIDv7 generated on the device that created the row, so a shared id means the same
row; the local copy wins because this phone may have edited it. Parents are inserted before children.
A child whose parent is neither in the archive nor on the phone makes the transaction fail, which
rolls the whole merge back — a broken archive changes nothing.

Attachment files are copied **only** for attachment rows that will be inserted. A skipped attachment
keeps the file its existing row already points at (the path is derived from the same ids). The sweep
afterwards deletes files no row references.

**Consequences.** No duplicates, no silent overwrites, and a merge that cannot fail halfway
(`restoreApply.test.ts`).

## ADR-055 The archive is hostile input

**Context.** A backup file can be sent by anyone. Zip-slip, a zip bomb and a hand-edited manifest are
all one tap away.

**Decision.** Four independent checks, in this order:

1. `isSafeArchivePath` (whitelist per segment, no `..`, no absolute path, no backslash, no `%2e`,
   ≤ 512 characters, ≤ 12 segments) runs on every entry name **before** extraction, and again on
   every path in the manifest and on each attachment row;
2. caps: ≤ 20,000 entries and ≤ 8 GiB uncompressed, refused before extraction;
3. `react-native-zip-archive`'s own native guard rejects an unsafe entry as a second line of defence;
4. Zod validates both JSON files, `dataSha256` is recomputed, and every listed file's size and
   SHA-256 are verified before anything is written.

Unknown extra entries are ignored; nothing from the archive is ever joined onto a directory before it
passes check 1.

**Consequences.** A truncated zip, a renamed PDF, a flipped byte and a `../evil` entry each produce
`IMPORT_INVALID` or `BACKUP_CHECKSUM` with the staging folder removed and the database untouched
(`restoreInspect.test.ts`).

## ADR-056 Replace is one transaction, one directory swap, and a rollback

**Context.** The database and the files must never disagree after an import. A phone that crashes
mid-restore must come back either entirely old or entirely new.

**Decision.** Replace moves `attachments/` and `thumbs/` into the staging folder, moves the archive's
folders into place, then runs `replaceAll` — a single transaction that deletes and inserts every row
and rebuilds the FTS index **inside** it. On success the staging folder (holding the old folders) is
deleted; on any failure the new folders are moved back out and the old ones renamed into place.

`movedIn` tracks only the folders the import installed, so a failure before the swap can never delete
the user's only copy. If even the rollback fails, the staging folder is left for the startup sweeper
rather than deleted.

After the commit: `sweepAttachmentFiles`, the active person (kept if it survived, else the first
person restored), `onboardedAt` if missing, `lastBackupAt = manifest.createdAt` (the archive just
installed is the most recent backup this phone knows of), and `session.refresh()` in the screen.

**Consequences.** `restoreApply.test.ts` proves a full round trip (every table and every file hash
equal), a rollback on a foreign-key failure and a rollback on a failed directory rename. The
in-process rollback above covers a _failure_; a process **kill** between the swap and the commit is
covered by the journal in ADR-061.

## ADR-057 Missing files, cache cleanup and what "last backup" means

**Context.** Three small questions with no free answer: a row whose file has vanished, the archive
left in the cache, and the fact that the share sheet reports nothing.

**Decisions.**

1. **Missing file at backup time:** the row still travels and the gap is listed in
   `manifest.missingFiles`. A backup that silently dropped the row would lose data the person could
   otherwise still re-attach; the Backup screen says how many files were missing.
2. **Archive lifecycle:** archives live in `cache/backups`, are cleared before each new archive and at
   every launch (`clearGeneratedArchivesAtStartup`), exactly like exported PDFs (ADR-049).
3. **`lastBackupAt` is set when the archive is created and the share sheet is presented**, and the UI
   labels it "Last backup created" — the only honest claim the platform allows. A failed share leaves
   it set; a failed archive leaves it untouched.

**Consequences.** `docs/PRIVACY.md` gains a paragraph; the reminder card (ADR-058) reads the same
stamp.

## ADR-058 The reminder is a card, not a notification

**Context.** The app has no OS notifications (a non-negotiable), and a family that never moves phones
still needs a nudge.

**Decision.** `shouldRemindBackup` (pure, 30-day window) decides; Home renders `AppReminderCard` when
records exist and the last archive is missing or older than 30 days. "Later" hides it for the session
(component state, not storage), so it returns on the next launch only while the condition still holds.
An empty database never reminds.

**Consequences.** The reminder disappears on its own the first time Home re-reads after a backup,
because `lastBackupAt` changed. No permission, no schedule, nothing outside the app.

## ADR-059 Passphrase: AES-256 plumbed, and stated as unverified

**Context.** `react-native-zip-archive` supports `zipWithPassword(…, 'AES-256')` and
`unzipWithPassword`. A backup of medical history is worth protecting.

**Decision.** The service accepts an optional `passphrase`, writes AES-256 and sets
`manifest.encrypted`; the reader refuses an encrypted archive without a password (`BACKUP_LOCKED`) and
maps a wrong one to `BACKUP_PASSPHRASE`. The Backup screen and the wizard both show an optional
password field.

**Status: not verified on a device.** The Phase 0 spike exercised `zip`/`unzip` only. Until the
both-platforms and cross-platform check has run (create on iOS, restore on Android and the reverse,
plus a wrong-password attempt), the feature is **not** to be claimed as working; if the round trip
proves unclean the field is hidden and this ADR amended. The automated tests cover the plumbing (the
passphrase reaches the archiver, the manifest records `encrypted`, a locked archive is refused) and
the no-password path end to end.

## ADR-060 Import limits and the blocked JS thread

**Context.** Repository transactions are synchronous (ADR-020), so a large import blocks the JS thread
and no progress indicator can animate during it.

**Decision.** Inserts are batched (200 rows per statement, ~15 columns each) to stay far below
SQLite's variable limit and keep the statement count in the dozens. Measured with `node:sqlite` on
this machine: **5,000 records + 5,000 readings write in 697 ms and read in 29 ms (62 statements)**.
The screens show the phase _before_ the transaction starts. The accepted limit is a backup of
**5,000 records with attachments on a mid-range phone**, well beyond a family's ten years of visits;
beyond that the app still works, it just blocks longer. The volume test caps the CI run at 10 s so a
regression to per-row statements fails loudly.

## ADR-061 A restore journals itself, so a kill between the swap and the commit is recoverable

**Context.** ADR-056's rollback runs when `applyRestore` _returns_ a failure. A force-stop or an OS
kill runs nothing: the app died between moving the user's `attachments/` and `thumbs/` into
`staging/<restore>/old/`, installing the archive's folders, and committing the rows. The next launch
saw old rows, the archive's files, and the user's only copy inside a staging folder that
`sweepAttachmentFiles` deletes because no draft references it. The window is short (the Replace
transaction measured 697 ms for 5,000 records) but the loss would be total, and the Phase 5 checklist
never exercised a kill during an import.

**Decision.** Replace records what it is about to do before it does it, and marks the commit:

1. **Journal first.** Before the first rename, `staging/<restore>/restore-journal.json` is written:
   `{ restoreId, dirs, archiveDirs, startedAt }`. `archiveDirs` is read from the extracted archive at
   that moment, so a rollback can tell "the phone had no such folder" from "the rename never ran".
   The journal is a _plan_, not a log: which folders already moved aside is read back from the disk
   (`old/<dir>` exists), so an interruption between two renames needs no bookkeeping.
2. **The marker rides the commit.** `replaceAll(rows, marker)` inserts `restore.completedId` into
   `app_setting` **inside** the import transaction. "The archive's rows are committed" and "this
   restore is done" are therefore one atomic fact, whichever side of it the process dies on.
3. **Recovery before the sweeper.** `sweepAttachmentsAtStartup` runs `recoverInterruptedRestore`
   first: a journal whose marker matches **rolls forward** (delete `old/` and the staging folder); one
   whose marker is absent or names another restore **rolls back** (park the archive's folders in
   `discard/`, rename the saved ones back, delete the staging folder). A journal that cannot be parsed
   leaves its folder untouched and is retried next launch.
4. **The sweeper is told.** A staging folder holding a journal or an `old/` directory is never
   deleted by `sweepAttachmentFiles`, whatever the draft says.

**Consequences.** `restoreCrash.test.ts` stops the whole process — every file-store call throws from
that point, so no rollback can run — at five points (before the first rename, after both folders moved
aside, mid-swap, inside `replaceAll`, and after the commit before cleanup) and proves the recovered
state is entirely the old phone or entirely the archive, rows included. Merge is unchanged: it copies
files and inserts rows without a swap, and a kill there leaves only unreferenced files, which the
sweeper already removes.

## ADR-062 The extraction contract: one line list, per-engine gates, blank beats wrong

**Context.** Phase 6 reads a printed document on the device and pre-fills the record form. The two
engines disagree about structure — Apple Vision returns one block per line, ML Kit paragraph blocks
with several lines — and about confidence: on the same 13 samples Apple averaged 0.92 on printed pages
and ML Kit 0.77 (ADR-016). Parsers written against either engine's tree would be untestable without a
device, and a single global confidence threshold would be wrong for one of the two.

**Decision.**

1. **One list of lines.** `OcrLine { text, page, confidence, bounds }` is the only thing parsers see.
   The platform adapter flattens both engines into it; `engine` travels alongside so the gate can pick
   the right thresholds. Fake output in both shapes is committed as synthetic fixtures.
2. **A field is a value plus its evidence.** `ExtractedField<T>` carries `confidence` and a
   `status` of `confident` or `check`. **A value below the check threshold is not a field at all**:
   `fieldFrom` returns `null`, so "blank beats wrong" is enforced by the type rather than by every
   caller remembering to look at a status.
3. **Thresholds are a per-engine table** (`ENGINE_THRESHOLDS`, starting at 0.85 / 0.5 from the
   handoff). T13 calibrates them against the synthetic documents on both platforms; until then the
   values are a starting point, not a measurement, and the file says so.
4. **A missing confidence is a chip, not trust.** An engine that reports nothing for a line produces
   `check`, because silence is not evidence.
5. **The result is persisted, so it is parsed.** The extraction goes into the record draft (which
   survives a kill during review) as JSON, and a Zod schema validates it on the way back. A draft that
   fails the schema is discarded, never half-applied.
6. **`ocr_text` is capped at 20,000 characters** and is **not** in `record_fts`: the search index is
   keyed by `record.rowid` and adding a column would need a migration and a rebuild for no search the
   user asked for.

**Consequences.** Every domain test runs in Jest, in both engine shapes, and asserts the _values_ are
identical while the _statuses_ differ by engine confidence — which is exactly the property the gate is
supposed to have. `pendingCheckKeys` gives the review screen and the save-gate dialog one list.

## ADR-063 Printed lab reports and prescriptions: a dictionary, two parsers, no invented ranges

**Context.** A printed Indian lab report is a table whose columns are separated by whitespace the
engine may collapse, whose analytes are spelled three ways each, and whose reference ranges are the
laboratory's. A printed prescription is a numbered list of `Form Name Strength Frequency Duration`
in no fixed order.

**Decisions.**

- **A bundled dictionary, no bundled ranges.** `assets/analytes/analytes.json` holds 72 common
  analytes with a canonical name, a canonical unit and synonyms — never a normal range. A flag is
  derived from the range printed on the document (or an explicit H/L/arrow), otherwise it is
  `unknown`. Deriving "normal" from a range the app invented would be a clinical claim this app cannot
  make.
- **Boundary-aware, longest-first matching.** A label counts only with a space on both sides (`alt` is
  not in `salt`, `t3` is not in `ft3`), and the longest alias wins (`hba1c` over `hb`). Two labels on
  one line are two columns; a label alone on a line is a wrapped name remembered for the next line.
- **Conversions are a short, explicit table.** mmol/L → mg/dL for glucose and lipids, µmol/L →
  mg/dL for creatinine and bilirubin, g/L → g/dL for haemoglobin, and a few more, applied to the value
  _and_ the range so the flag is computed in one unit. An unrecognised unit keeps its own text and the
  reading is chipped.
- **A reading with no printed unit is chipped.** The scale is then unknown, so even a confident line
  is shown with the chip and the canonical unit.
- **Dates are day-first when ambiguous.** `07/03/2025` is 7 March; a first number above 12 forces
  month-first. A date the calendar rejects is skipped.
- **The classifier scores words, not pixels.** Strong lab words, strong prescription words, dictionary
  hits and printed ranges; within one point the answer is `other` so the user picks on the Add sheet.
- **Frequency codes become words** (`BD` → twice a day, `1-0-1` → morning and night) and the printed
  token is kept in `notes`, so normalising loses nothing.
- **Out of scope, deliberately:** handwriting detection, a handwriting banner, candidate chips and
  crops (Phase 7), and vitals extracted from a prescription (the contract has no vitals field yet; the
  Phase 6 checklist item that depends on it stays open).

### Revision — 30 November 2026, after the owner scanned a real report

**What went wrong.** On an iPhone, the owner scanned a real printed lab report: the recognised text
was complete and correct, but the form showed "Could not read this" almost everywhere and the
facility read `DIAGNOSTICS®`. The text was fine; the parser was not. Both engines flatten a table into
a single column of strings:

- **Apple Vision** emits the page as _runs_ — every label, then every value, then every range, then
  every unit. No value ever shares a line with its label, so a line parser pairs nothing.
- **ML Kit** _interleaves_ columns — a label, a value from another column, the next label. Runs are
  broken, and a phone number can land directly under a test name.

**What changed.**

- **`alignColumnBlocks`** pairs a run of label lines with the run of value lines (and ranges) that
  follows it, emitting one `label value range` row per test for the ordinary parser. It refuses to
  pair when the runs do not line up, when a run is a single label with no printed range (ML Kit's
  interleaving case), or when a "value" is really an identifier (nine or more digits, no decimal).
  A parenthesised fragment like `(MCHC)` is a wrapped label tail, not a row.
- **`rebuildRowsFromBounds`** is the fallback: when the linear parse still finds no readings, the
  cells' boxes are used to rebuild visual rows (group by vertical centre, sort left to right). This
  is what recovers ML Kit's output. It needs every line to have bounds, and it never guesses.
- **Numbers** keep their thousands separators through normalisation, and a token the engine merged
  from two columns (`4.8.9`) is refused rather than truncated to `4.8`.
- **Dates** accept the `07/Mar/2025` form laboratories print.
- **Patient names** are read from a bare `Name` label and the `: Mr. …` line beneath it; `Client Name`
  (the employer) and `Test Name` (the analyte) are never the patient.
- **Doctors:** `Dr.SELF` is a laboratory placeholder and is rejected.
- **Facilities:** a bare `DIAGNOSTICS®` is not a name; a split letterhead (`SYNTHETIC` + `DIAGNOSTICS®`)
  is joined, and corporate registration footers are rejected.

**Measured on the owner's real 6-page report** (aggregate only): Apple Vision went from **0 readings
and no date** to **12 readings on page 1 alone**, with its date, patient name and letterhead; ML Kit
went from **0 readings** to **10 readings** and the correct date via the geometry fallback.

**Still limited, honestly.** A value the engine merged from two columns is dropped; a misread digit
(one real value came back a digit out) is shown _with a chip_, because the text really says the wrong
number — the gate cannot detect a wrong digit, only a doubtful line. Units printed in their own column
block stay unpaired, so a scanned reading shows the dictionary's canonical unit with the Check chip.
Calibration and a per-engine accuracy table remain T13 work.

## ADR-064 One scan service, and a failed read keeps its file

**Context.** Phase 6 needs to turn a picked document into a prefill without writing a record. The
device-facing pieces existed (the attachment pipeline, the recognition port, the all-pages PDF
renderer) but nothing joined them, and the first cut of the join deleted every file it had staged as
soon as anything went wrong — which made "Attach the file and fill in manually" impossible to offer.

**Decision.**

1. **One service, in `src/features/records/scan/`.** `scanDocument(deps, request)` is a straight
   line: pick → stage through `attachmentService` → `prepare()` the engine → rasterise a PDF page by
   page or use the staged image → recognise each page → classify (unless the user chose a kind) →
   parse → return the extraction plus the staged file. It lives under `records` because it must reuse
   that feature's attachment pipeline and features may not reach into each other (ADR-030).
2. **Everything device-facing is injected.** `ScanDeps` carries the attachment service, the engine,
   the PDF renderer, the file store, `onProgress` and `isCancelled`, so the whole pipeline runs in
   Jest with fakes. `scanDeps.ts` is a separate module for the same reason `backupDeps.ts` is: a
   component test mocks that one file instead of loading `expo-ai-kit`.
3. **`prepare()` runs once, before the first page.** On Android this is where the ML Kit script model
   is installed through Google Play services; a missing model is a named failure, not a generic one.
4. **A PDF is rasterised one page at a time, capped at ten.** The library's `generateAllPages` would
   hold a whole document in memory with no cap and no progress; `renderPages` reports each page as it
   lands and treats the library's `INVALID_PAGE` as end-of-document.
5. **Cancel is checked between pages.** A long PDF therefore stops promptly rather than instantly; the
   screen disables its Cancel button while it waits, and a cancelled run removes only the files that
   run staged.
6. **A failed read keeps its staged file and returns it.** This is a deliberate change from the first
   implementation, which cleaned up inside the service. The screen owns the two honest next steps:
   hand the file to the form with no prefill, or discard it. Nothing else ever deletes a draft's
   earlier attachments.
7. **Nothing here writes a record.** The service returns the prefill; saving stays on the normal path
   so the Phase 3 profile sync and the "Profile updated" sheet are untouched.
8. **The preview the service returns is a cache URI and is not persisted.** The review screen derives
   its pinned preview from the staged attachment instead (ADR-065).

**Consequences.** The scan is fully testable without a device (11 service tests plus the screen's 4).
The cost is that the caller must dispose of staged files on failure; the startup sweeper remains the
backstop for a kill in the middle of that decision. A scan that fails after `prepare()` has spent the
model download, which the user is told about before it happens.

## ADR-065 The review screen: a draft, chips that clear, and a gate that can be passed

**Context.** The prefill must survive a kill during review, the user must be able to check every value
against the original, and nothing may be saved by accident. Some of what a scan reads has no form
field at all — `patientName` belongs to the profile and `bloodType` is edited on the Profile screen.

**Decision.**

1. **The prefill lives in the record draft.** `/scan` writes the draft once, on success —
   `{recordId, draftId, values, attachments, scan: {extraction, previewRelPath, stagedId}}` — and then
   opens the normal form. The extraction is validated with the domain's Zod schema on the way back; a
   draft whose staged file is gone loses its `scan` rather than showing values with nothing to check
   them against. This is also what lets the startup sweeper protect the staging folder (ADR-022).
2. **The preview is a relative path.** `scanService` returns an absolute cache URI for a rendered PDF
   page; the draft stores `previewRelPath` (the full image, or a PDF's first-page thumbnail) so a
   reinstall or a container move cannot leave a dead URI behind.
3. **Chips sit where the value is.** Date, doctor, facility and each medication and reading row carry
   their own amber Check chip; the two keys with no field (`patientName`, `bloodType`) are listed in
   the review card above the form, where they can still be confirmed. A chip clears when it is tapped
   **or** when that field is edited — the edit calls back into the screen, so the chip does not depend
   on comparing watched values (which in practice could be a render behind).
4. **`reviewed_at` only means something was reviewed.** A row that started with a chip and no longer
   has one is stamped; a confident value nobody looked at keeps `reviewed_at` null. A typed row keeps
   the repository's existing behaviour (stamped at write time), because typing it _is_ the review.
5. **The card holds what a form field cannot:** the persistent banner, the original pinned at the top
   and pinch-zoomable (plus a full-screen "View original" sheet), a collapsible Recognised text
   section, and `couldNotRead` wherever the gate rejected a value — never an empty input pretending to
   be one.
6. **The save gate is a dialog with an honest way out.** Save with chips remaining opens
   `saveGateTitle` / `saveGateBody(count)`; _Review_ closes it and returns to the form, _Save anyway_
   saves. Backing out asks `discardTitle` and, on confirm, deletes the staged file, the draft and the
   setting.
7. **A scanned blood group is a question, not an edit.** If it differs from the profile,
   `requiresBloodTypeConfirmation` opens the existing dialog before the write. _Cancel_ keeps the
   stored value and still saves the record; _Change_ applies the new value **after** the record
   commits, so a failed save never moves the profile, and the profile diff then reports the change in
   the usual sheet.
8. **Provenance is explicit.** Rows the scan produced carry `source: 'ocr'` on the form row (so it
   travels through the draft), the scanned attachment is written with `ocr_text` capped by
   `capOcrText`, and readings gained the `source`/`reviewed_at` inputs the repository was missing.

**Consequences and limits, stated rather than hidden.**

- Chips are keyed by index (`reading.2`, `medication.0.name`) because that is what the domain's
  `pendingCheckKeys` produces. Deleting a row shifts the indices; the chips that remain still describe
  real rows, but a chip can attach to a neighbouring row after a deletion. Reordering is not possible
  in this form, so the window is narrow; Phase 8 can key chips by row id if it becomes a nuisance.
  **Superseded by ADR-066**, which carries the scan key on the row itself.
- The app keeps one record draft. Opening a scan while an older manual draft is unsaved replaces that
  draft (its staged folder is then swept). That is the pre-existing single-draft behaviour, not a new
  one.
- Thresholds are still the 0.85 / 0.5 starting point for both engines; the 14-item checklist provides
  the synthetic-document evidence, and calibration stays with T13.
- The extraction contract has **no vitals field**, so a weight or BP printed on a prescription is not
  extracted. Checklist item 9 stays open rather than being faked.
- The chip-index and single-draft limits above are the parts most likely to need revisiting; they are
  recorded here so a later session does not have to rediscover them.
- **iOS: the form is opened in two steps after a scan.** Navigating straight from `/scan` to
  `/record/new` once a picker returned left the root view mounted but empty — no JS error, no crash,
  just a blank screen (reproduced with both the photo and the document picker). The scan screen now
  returns to the tabs and opens the form a beat later, which is the same route the "Fill in manually"
  button takes and is stable. Android does not care either way, but both platforms use the one path.

---

## ADR-066 A Check chip travels on its row, not on its index

**Context.** `pendingCheckKeys` mints keys from the extraction's row indices (`reading.2`,
`medication.0.name`), and the review screen used them as positions. Deleting a scanned row therefore
left a chip pointing at its neighbour and the save gate counting a field that was no longer on screen
(the owner scanned eight readings, removed one, and Save still said "8 fields are still marked
Check"). ADR-065 recorded this as a known limitation.

**Options.** (a) an `onRowRemoved(index)` callback that drops the removed key and shifts every key
above it down — small, but every future reorder or insert has to remember the rule; (b) key chips by
`useFieldArray`'s `field.id` — regenerated on mount, so a draft restored after a kill loses the
mapping; (c) carry the scan key on the row itself.

**Decision.** (c). `scanKey?: string` on the medication and reading row schema, minted by
`rowScanKey(kind, index)` in the domain beside `pendingCheckKeys` (so the key the extraction produces
and the key the row carries cannot drift), stamped by `prefillFromExtraction`, and persisted in the
record draft with the rest of the values. `pendingKeysRemaining(initial, confirmed, liveRows)` drops
the keys of a row that is no longer in the form; chip lookups go through the row's key; and
`reviewed_at` is resolved by key rather than position, so a confirmation cannot be stamped onto the
row that moved up into its place. A draft written before this change is given keys by position in
`parseDraft` — the old behaviour exactly, because the old draft does not record which row was which,
but at least the gate does not silently empty.

**Consequences.** Deleting a row takes its chip and its keys with it, and the gate count matches what
is on screen. Chips stay on the rows they describe when a neighbour is removed. A row added by hand
carries no key and is never chipped. Keys are still minted from extraction indices, so two rows can
never share one — but a restored pre-ADR-066 draft keeps the old, slightly wrong attribution until it
is saved or discarded.

---

## ADR-067 A dismissed dialog means nothing happened

**Context.** `AppDialog` wired Paper's `onDismiss` to `onCancel`. The scan save gate uses "Save
anyway" as its cancel button, so tapping the scrim or pressing Android's back button saved the record
without the user ever choosing it (owner-reported, both platforms).

**Options.** (a) swap the gate's callbacks so the safe action is `onCancel` — fixes this dialog, moves
the trap to the next caller, and reverses the button semantics; (b) make a dismissal explicit.

**Decision.** (b). `AppDialog` gains an optional `onDismiss?: () => void` that defaults to `onCancel`,
so the discard, blood-group and delete confirmations keep today's behaviour (walking away from
"Delete this?" _is_ answering no). The save gate passes `() => answerGate(false)`, which is exactly
what Review does: close the dialog, save nothing. Paper routes the backdrop press, the Android back
button and the accessibility escape through that one `onDismiss`, so one parameter covers all three.

**Consequences.** A dialog whose cancel button _acts_ rather than declines must now pass `onDismiss`
explicitly; the shared default keeps every other caller honest. Covered by an `AppDialog` test (the
default) and two screen tests (scrim tap and hardware back both save nothing).

---

## ADR-068 The review card's general facts use the shared fact grid

**Context.** The five facts a scan can read but a record field cannot hold (`patientName`, date,
doctor, facility, blood type) were five custom full-width rows of label-over-value. On a phone they
read as a single narrow column and left the right half of the card empty (owner's screenshot).

**Options.** (a) hand-rolled two-column rows in `ScanReviewSection`; (b) `AppFactGrid`, the tile grid
Profile, Home, Backup and the restore wizard already use.

**Decision.** (b), with the amber Check chip passed as the tile's `accessory`. It shares the row
between tiles, collapses to one column at an OS font scale of 1.5 or more so a date never wraps
mid-string, and keeps one visual language across the app instead of a second copy of the same styles.
The `scan-row-*` test IDs stay, so the existing screen tests keep asserting the same rows.

**Consequences.** Values render in the grid's `subtitle` style, so a value the gate rejected is no
longer muted by colour — the words "Could not read this" carry it, as they already did on Profile.

---

## ADR-069 Drug names come from RxNorm's prescribable subset, gated at 0.92

**Context.** Phase 6 shipped no formulary (its T8 was never started), so a scanned prescription offered
the raw token the engine produced. `Metformln` reached the form as `Metformln`, and the user had to
spot the missing `i` against the original image. Phase 7 needs the name corrected when it is certain,
and clearly flagged when it is not.

**Decision — dataset.** The bundled asset is built from **RxNorm's Current Prescribable Content** only
(`RxNorm_full_prescribe_*`), which is public domain and omits the restricted source vocabularies the
full release carries. `scripts/build-formulary.ts` keeps English `RXNORM` atoms of type `IN`
(ingredient), `PIN` (precise ingredient) and `BN` (brand name), drops chemical noise (names that do not
start with a letter, `.-` notation, comma-number constructs) and de-duplicates by lower case. That
yields **11,554 names in a 215 KB JSON asset**; the clinical-drug term types (`SCD`, `SBD`, …) are
excluded because they spell out strength and dose form, which the record form already models in its own
fields. The release date is recorded in the asset (`release`) and on the About screen.

**Decision — synonyms.** `src/domain/formulary/synonyms.ts` bridges 22 INN/USAN pairs (`paracetamol` →
`acetaminophen`, `salbutamol` → `albuterol`, `frusemide` → `furosemide`, …). Every entry is a generic
name; no brand dataset is bundled. **Indian brand names mostly will not match**: the prescribable subset
is a US product, so a prescription written with an Indian brand is left as read, with its Check chip —
which is the honest outcome, not a failure to hide. Adopting an Indian brand dataset needs a licence
review and the owner's agreement; it is not in this phase.

**Decision — matching.** Normalise (lower case, strip dose form, strengths and punctuation), then take
trigram candidates (Dice) and re-rank by Damerau-Levenshtein, which counts a transposition as one edit —
the error OCR actually makes. **Auto-select only when the best score is at least 0.92 and leads the
runner-up by at least 0.08** (with a 1e-9 epsilon so binary floating point cannot decide a drug name);
otherwise the token stays as read, is chipped, and the top three candidates are offered. Candidates
below 0.70 are not offered at all: `Nimesulide` scored `glimepiride` at 0.55, and a list of near-misses
would teach the user to ignore the feature. A hit that differs from the printed token only in case keeps
the printed spelling (`Metformin` stays `Metformin`); a real correction replaces it and the original is
kept in the row's notes as `read as …`.

**Decision — loading.** The asset is `require`d inside the function that needs it, so Metro evaluates it
on the first prescription review instead of at app start; the trigram index is built on that same first
call and cached. A cold build took **26 ms in Node** on the development machine. The on-device figure is
recorded in the Phase 7 measurement ADR (T6), not claimed here.

**Consequences.** An auto-correction is invisible to the confidence gate — the name is now a known drug
— so the review screen must always show what was read: that is Phase 7's "As read: …" chip (D6). A name
the matcher changed is still `source = 'ocr'` and still carries `reviewed_at` only once the user confirms
it. The About section of Settings carries the NLM attribution line. 16 matcher tests and 4 parser tests
cover the rules, including the two thresholds as standalone cases.

---

## ADR-070 Vitals are read from the document, in storage units, and fill the form's own fields

**Context.** Phase 6 recorded "vitals in a scan" as unbuildable because `ExtractionResult` had no
vitals field, so a `BP 130/80` or `Wt 70 kg` written at the top of a prescription never reached the
profile. It is buildable: a prescription header is where a doctor writes exactly those values, and the
record form already has fields for height, weight and blood pressure. The profile sync already derives
everything from `measurement` rows, so a value that reaches the form reaches the profile.

**Decision.** `ExtractionResult` gains `vitals: ExtractedVitals | null` with `weightKg`, `heightCm`,
`systolic`, `diastolic` and `pulse`, each an `ExtractedField<number>`. `parseVitals` reads a labelled
`BP`/`Blood pressure`, an unlabelled `130/80` **only** when the document also says `mmHg` (a date must
never become a blood pressure), `Wt`/`Weight` in kg or lb, `Ht`/`Height` in cm or m, and
`Pulse`/`PR`/`HR`/`Heart rate`. Pounds become kilograms and metres become centimetres at parse time, so
the contract is metric like every other stored measurement. Each value passes the engine's confidence
gate, so a doubtful `BP` arrives with a Check chip and a value below the gate arrives not at all, and
each is range-checked (weight 1–400 kg, height 30–250 cm, systolic 50–300, diastolic 20–200, pulse
20–250): `BP 480/20` is a misread, not a vital sign.

**Not read, deliberately.** Temperature and SpO₂ are optional in the handoff and the record form has no
field for either. Parsing a value that cannot be shown or stored would be dead data pretending to be a
feature, so the contract does not carry them.

**Form and profile.** The record form gains a `pulse` input (schema range 20–250, `vital-pulse` test
ID); the four existing fields keep theirs. `prefillFromExtraction(extraction, unitSystem)` now
**converts** to the user's display units — filling `70` into a field labelled `lb` would have stored
31.8 kg — and `toRecordInput` writes the five values as `measurement` rows, so the existing profile sync
and its "Profile updated" sheet work unchanged. The review card shows the vitals in the same
`AppFactGrid` tiles as the general facts, each with its own Check chip; their pending keys
(`vital.weight`, `vital.height`, `vital.systolic`, `vital.diastolic`, `vital.pulse`) are header-like, so
a deleted reading row cannot remove them.

**Compatibility.** The Zod schema for the persisted extraction defaults `vitals` to `null`, so a draft
written before this change (or an old backup) still parses rather than being discarded.

**Consequences.** A scan can now change the profile: a document that states a different weight produces
a measurement row and the profile sheet. That is intended and is the same path a typed record takes;
there is no special case. 9 parser tests, 3 prefill tests, 1 review-card test and 1 gate-key test cover
it. Blood pressure is only written when **both** numbers are present — a lone systolic is not a
measurement.

---

## ADR-071 Handwriting is detected by dictionary hit rate and line irregularity, never by confidence

**Context.** ADR-016 measured the two engines on the same 13 real samples (7 handwritten, 6 printed):
mean line confidence was Apple Vision 0.90 handwritten against 0.92 printed, ML Kit 0.66 against 0.77.
At a 0.60 threshold Apple Vision flagged **0 of 7** handwritten samples and ML Kit **2 of 7**. Confidence
is therefore not a handwriting classifier, and Phase 7's requirement is that all seven are flagged.

**Decision — signals.** `src/domain/extraction/handwriting.ts` combines three signals, all computed from
the engine-independent line list so both engines are handled by the same code:

1. **Dictionary hit rate** — the share of words (3+ letters) found in the analyte dictionary, the
   bundled formulary or `handwritingWords.ts` (a hand-written list of ~95 ordinary document words, no
   licence). Below `0.55` it contributes up to `0.7` to the score: a page whose words are mostly unknown
   is not language, it is a guess.
2. **Line irregularity** — coefficient of variation of the box heights, at or above `0.25` contributing
   `0.25`. Needs at least four boxes; fewer says nothing about a baseline.
3. **Confidence, ML Kit only**, below `0.70` contributing `0.15`. Apple Vision's confidence is ignored
   outright rather than half-trusted, because ADR-016 showed it does not separate the classes.

`likely` is `score >= 0.5`, and **the user's toggle overrides everything** (still reporting the signals).

**Decision — the prescription fallback.** Signals alone do not reach 7 of 7 without flagging printed
pages, so a document the classifier called a **prescription** is handwriting-likely _unless_ strong
evidence says printed: at least `0.75` of its words known, regular lines, and (on Android) a confident
read. A printed prescription meets that bar because it names real drugs; a handwritten one cannot.

**What is NOT claimed.** The thresholds `0.55`, `0.75`, `0.25`, `0.70` and `0.5` are **reasoned, not
measured**: this session built the detector and its 11 unit tests but did **not** run it over the 13 real
samples, so the "before and after" table against ADR-016, the printed false-positive count and the
leave-one-out check are outstanding. That measurement is the next session's first job, and this ADR must
be amended with its numbers rather than left as a design note.

**Consequences.** The detector never decides that a document is _safe_; it decides whether to warn. A
false positive costs a glance at the original, a false negative costs a wrong dose, so every ambiguous
case resolves toward warning. Because the signals are engine-independent, they keep working when Phase 9
adds a stronger reader. 11 tests cover: both engine shapes, the hit rate on printed against garbled
pages, the irregularity measure and its four-box minimum, the Android-only confidence evidence, the
prescription fallback in both directions, the user override in both directions, and the short-page case.

---

## ADR-072 Indian brand names join the formulary (MIT dataset), because this app is used in India

**Context.** ADR-069 shipped RxNorm's prescribable subset alone and said, honestly, that Indian brand
names would mostly not match. The owner has since answered the open question: **this application is for
use in India, adopt an Indian brand dataset.** That is decisive — an Indian prescription is written with
brand names (`Azithral 500`, `Dolo 650`, `Pan 40`), so a formulary of US generics recognises almost
nothing a user will actually scan.

**Decision — dataset.** `junioralive/Indian-Medicine-Dataset` (GitHub, **MIT**, 253,973 products, 30 MB
CSV). `scripts/build-formulary.ts` gained `--indian-brands <csv>` and reads **only the product-name
column**: prices, manufacturers and compositions are not extracted, which keeps the derived asset to
names (and keeps the licence and database-right question as narrow as it can be). Product names are cut
to their **brand stem** — `Augmentin 625 Duo Tablet` → `Augmentin`, `Moxikind-CV 625 Tablet` →
`Moxikind-CV` — and a two-word stem also contributes its **first word**, because a prescription says
`Crocin`, not `Crocin Advance`.

**Decision — size, and why not all of it.** The stems number **145,771** across the source, which would
be a 1.7 MB asset and a trigram index no mid-range phone should build. A stem's **pack count in the
source** is the only popularity signal the file carries, and it is a good one: a brand sold in twenty
packs is one a prescription is likely to name. `--min-packs 3` (the default) keeps **24,744 brands**, and
the asset is **36,168 names in 423 KB** — 11,554 RxNorm generics plus the brands. Single-pack brands are
dropped: they are not wrong, they are simply not worth the memory, and an unknown name keeps its Check
chip rather than becoming a wrong one.

**Rejected alternatives.** The Kaggle "A-Z Medicine Dataset of India" declares **CC BY-SA 4.0**, which
would force a share-alike licence onto the derived asset and rests on an uploader's provenance for
scraped pharmacy data; the GitHub mirror's **MIT** grant is the same underlying data on clearer terms.
NPPA's ceiling-price lists and `data.gov.in` are government sources with an open licence, but they are
PDFs and keyed APIs, not a package list, and would need a scraper this phase cannot justify.

**Licence position, stated plainly.** The _compilation and the code_ are MIT and we ship only derived
names; a brand name is a trade name (a fact), used here so that a user's own prescription can be
recognised, with no implication of endorsement by, or affiliation with, any manufacturer. The asset
records both sources and their licences (`sources[]`), and the About screen credits them.

**Measured coverage, including the gaps.** Present: Augmentin, Azithral, Dolo, Pan, Monocef, Taxim,
Zedex, Crocin, Calpol, Ondem, Emeset, Meftal, Cetzine, Rantac, Gelusil, Moxikind-CV. **Absent from the
source altogether** — not a stemming bug: **Shelcal, Becosules, Zincovit, Liv 52**. They keep their Check
chips, and a future source that lists them can be added the same way.

**Normalisation change this forced.** An Indian prescription writes the brand followed by a _bare_
strength where a US one writes a unit, so `normaliseDrugToken` now drops a trailing bare number when at
least three characters remain (`Dolo 650` → `dolo`, `Pan 40` → `pan`). And because Indian brands are
often three letters, a three-character token is now matched **exactly** — fuzzy matching starts at four,
where trigrams mean something.

**Cost and risk.** The asset grows from 215 KB to 423 KB and the index from ~11.5k to ~36k names; both
are built lazily on the first prescription review (ADR-069). The on-device build time and memory are
**not yet measured** — that is Phase 7's T6, and until it is, this ADR does not claim the cost is
acceptable on a low-end phone, only that it is bounded and known.

---

## ADR-071 continuation — calibration on the real samples (measurement, 1 Dec 2026)

The design above was reasoned. It has since been measured, and two of its numbers were wrong.

**How.** A developer-only screen (`app/dev/measure.tsx`, `/dev/measure`) reads every file in the app's
`Documents/measure/`, runs the platform engine on it (PDFs rasterised, first three pages), computes the
signals and writes `report-<engine>.json` into the same folder. The owner's **18 labelled samples**
(7 handwritten images, 1 handwritten PDF, 7 printed images, 3 printed PDFs, per `private-samples/
LABELS.md`) were copied into both sandboxes and measured on the iOS simulator (Apple Vision) and the
Android emulator (ML Kit).

**What the first guess got wrong.** With `LOW_HIT_RATE = 0.55`, the dictionary signal never fired on any
real document: a printed page only reaches a **0.22–0.48** hit rate, because no dictionary covers
patient names, addresses and assay notes. The weighted score also let two weak signals outvote a decisive
one: on Apple Vision that produced 5 false positives out of 10 printed samples.

**The calibration.**

| Signal                  | Handwritten (9) | Printed (9)   | Threshold chosen |
| ----------------------- | --------------- | ------------- | ---------------- |
| dictionary hit rate     | 0.073 – 0.240   | 0.168 – 0.484 | **0.15**         |
| line irregularity (AV)  | 0.360 – 0.568   | 0.147 – 0.411 | **0.40**         |
| line irregularity (MLK) | 0.426 – 0.805   | 0.187 – 1.000 | **0.50**         |

Three further decisions came out of the data rather than the design:

1. **The score is the strongest single signal**, not a weighted sum (each signal maps to 0.5 at its
   threshold, 1.0 at twice it), so "the score passed" and "a signal fired" mean the same thing.
2. **Irregularity is measured per page and medianed.** ML Kit returned a coefficient of **1.0** for one
   printed PDF whose pages rasterised with wildly different box heights; a single population let one odd
   page flag the document.
3. **The irregularity threshold is per engine** (0.50 for ML Kit), because its boxes are measurably
   noisier — the same reason ADR-016 gave for per-engine confidence gates.

**Result (final run, both devices).**

| Platform / engine  | Handwriting flagged | Missed | Printed false positives | Printed correctly cleared |
| ------------------ | ------------------- | ------ | ----------------------- | ------------------------- |
| iOS · Apple Vision | **9 / 9**           | 0      | **0 / 9**               | 9 / 9                     |
| Android · ML Kit   | **8 / 9**           | 1      | **3 / 9**               | 6 / 9                     |

Against the label file the acceptance is met on **both** engines: all **8** samples it labels handwritten
are flagged, and the Android miss is **one sample the label calls printed**. **That label is wrong for
this purpose**: the file is a prescription form whose doctor's handwriting fills the margins over a printed
tick-list, and the iOS run correctly flagged it. Counting it as handwriting, the honest tallies are iOS
**9 / 9** and Android **8 / 9**, with Android's three false positives being two rasterised PDFs and one
dense printed photo.

**Why Android is worse, stated rather than smoothed.** ML Kit's confidence is a weak discriminator (it
fired at 0.672 and 0.673 on documents that are visibly printed), and its box heights are erratic on
rasterised pages — both confirmed here and both consistent with ADR-016. Apple Vision's geometry is steady
and its confidence is ignored, which is why iOS is clean.

**Leave-one-out.** The rule has three fixed thresholds and no fitted parameters, so there is nothing to
refit per fold; the useful equivalent is the **margin** of each sample to its threshold. The tightest
cases are one handwriting sample (hit rate 0.073 against 0.15 — caught by the dictionary alone) and two
printed ones (irregularity 0.364 and 0.376 against 0.40 on Apple Vision). Removing any one sample does not
move a threshold across its neighbours, but that 0.073 sample is the weakest true positive and is the one
to watch when more handwriting is added.

**What this does NOT claim.** 18 samples from one household is a small, correlated set; the thresholds are
fitted to it and will need review as samples grow. Field-level accuracy (drug names, doses, frequencies) is
still **unmeasured** — there is no answer sheet — and the prescription fallback has only **one** real
prescription to test against.

---

## ADR-073 Prescription text is the Rx section, weight ignores birth weight, and medication lives on Profile

**Context.** The owner's first hands-on session with the Phase 7 build found five defects. Four were mine
from the previous commit, one was an old design choice that only became visible once a scan created
medications.

**1. The record's "Prescription text" carried the whole page.** ADR-072's fix copied `extraction.text`
into the field, so a scanned prescription arrived with the clinic's name, street address, phone numbers,
the doctor's registration number and a pharmaceutical footer's legal notice. The field is the
_prescription_, so it is now the **Rx section only**: `extractPrescriptionSection` (new, in
`src/domain/extraction/prescriptionText.ts`) starts after the `Rx`/`℞`/`Medicine/Dosage` marker and stops
at the advice that follows (`Dietary Advice`, `Instructions`, `Next Appointment`, …), skipping the table's
own headings. A page with **no** marker yields an **empty** field — the medication list and the pinned
original carry the record, and blank beats a wall of letterhead. The extraction keeps the full text
(`text`) for the review card and gains `rxText` (optional in the Zod schema, so an older draft still
parses).

**2. The form took the birth weight.** A paediatric visit prints `Vitals: Birth-Weight: 2.89 Kg, Weight:
6.75 Kg`, and `\bweight\b` matches inside `Birth-Weight` — a hyphen is a word boundary. The weight pattern
now captures an optional `birth` prefix and `findWeight` skips any match that carries it, then keeps
looking on the same line. Height also accepts `Cms`, which is how that page prints it.

**3. "Encountered two children with the same key".** One record can change the same field three times
(three new current medications), and `AppChangeList` keyed its rows on `testID` alone — three identical
keys, on save _and_ on the delete that also moves the profile. The key is now `` `${testID ?? 'row'}-${index}` ``.
Two smaller key bugs of the same kind are fixed: symptom chips (keyed by text) and the Profile's medication
chips (keyed by **id**, because a dose change produces two rows with one name).

**4. Current medication moved from Home to Profile.** It was on Home since Phase 3. The owner's question
was the right one: Home is a read-only summary, and a medication list is something a user _acts_ on. The
section, its "View all" sheet and its chip cap now live on **Profile**, above Measurement history, using
the same `profile.snapshot` query both screens already shared (ADR-038), so they still cannot disagree.
Home keeps the snapshot card, the backup reminder and Recent records.

**5. A medication can be stopped without deleting its record.** Each chip on Profile opens a confirmation
dialog; confirming calls `medications.setStatus(…, 'stopped')` and `update(…, { endOn: today })`. The row
becomes history through the existing `listCurrent` rule (ADR-043) and **the record it came from is not
touched** — deleting a whole visit to end a course was gross, and the owner was right to call it that.
Nothing is deleted, so the audit trail stays intact and Undo is not needed.

**Consequences.** A scan that creates medications still produces one "Current medication" change row per
drug in the profile sheet, which is now safely keyed. Stopping a medication deliberately does **not** show
the "Profile updated" sheet: that sheet exists to explain changes a _record_ made (ADR-039), and a
deliberate stop needs no undo — re-adding is one tap. Measured/targeted by 13 new tests (3 for the Rx
section, 1 for the birth weight, 9 across Home and Profile including the stop dialog's confirm and cancel).

**Not done, and honest about it.** Stopping a medication has no undo button; the row is recoverable by
editing the record. A "Resume" action and a medication history on Profile are Phase 8 work.

Layout was re-checked at 360 dp and at font scale 1.3 in both themes.

## ADR-074 The handwriting verdict travels with the extraction, and the user's switch outranks it

ADR-071 built a detector and measured it; nothing called it. This is the decision that put it on the
path a person actually walks: **read → review → save**.

**1. The pipeline records the verdict once.** `scanService` calls
`assessHandwriting({ lines, engine, kind })` after the parsers have run, on the same engine-independent
line list, and stores the result on `ExtractionResult.handwriting`
(`{ likely, score, reasons }`). Doing it in the service rather than in the screen is what makes the
verdict engine-agnostic, testable without a device, and available to the draft, the review card, the
save gate and the attachment row from one source. The **full signal table is deliberately not
persisted**: `likely` is what the UI needs, `score` and `reasons` answer "why did it say that" six
months later, and per-page geometry would bloat every draft and backup.

**2. It is stored in three places, on purpose.**
`ExtractionResult.handwriting` → the review draft (`app_setting`, so it survives a kill, ADR-022) →
`attachment.handwriting_likely` on save, next to `ocr_text` (ADR-062). The column already existed and
backups already carried it, but nothing wrote it; now a saved record can still say, later, that its
source page was handwritten. `null` means "not read / read before this existed" and is different from
`false` ("read, and it looked printed"), which is why the column stays nullable and the Zod field
defaults to `null` — an older draft or archive parses and simply carries no verdict.

**3. The user's switch is authoritative, in both directions.** `effectiveHandwriting(detected,
override)` is the single rule: `override ?? detected ?? false`, with the override itself persisted in
the draft (`handwritingOverride`, `null` until the user touches it). Two directions matter:

- **On** for a printed page: the user gets the banner, every value chipped and the gate. Good — they
  may be looking at a page the detector got wrong.
- **Off** for a flagged page: the strong banner goes, **but every Check chip that is still unconfirmed
  stays and the gate still counts it.** Turning a warning off must never launder an unconfirmed value;
  that is the whole reason the chips are a separate piece of state from the banner.

**4. The Android false-positive rate is accepted, not fixed.** Measured (ADR-071): iOS flags 9/9
handwritten with 0/9 printed false positives, Android (ML Kit) 8/9 and 3/9. So on Android about one
printed prescription in three will wear the strong banner. The owner's answer was explicit: **accept
the over-warning** — the safe direction is to warn, and the switch flips it off in one tap. No
per-platform tuning of the fallback was added, because a threshold that suppressed Android's false
positives would also suppress the ninth handwritten sample Android already misses.

**5. Consequences.**

- The banner and the gate read the verdict; they do not re-run the detector, so they cannot disagree
  with what the review card shows.
- A record saved with "Save anyway" keeps `handwriting_likely = true` and leaves `reviewed_at` null on
  every value the user did not confirm, which is what makes the detail screen's tag honest.
- Batch fixtures and the developer harness are unaffected: the verdict is an addition to the contract,
  not a change to any parser.

Measured/targeted by: two `scanService` cases (printed page cleared, guessed page flagged), one case
proving the prescription fallback is kind-specific on identical lines, three `result.test.ts` cases
(field default, verdict round-trip, an impossible score refused), one `attachment.test.ts` case for the
three column states, and one `effectiveHandwriting` case for the override policy.

## ADR-075 The crop step is not built: the owner judged it not worth the complexity

Phase 7's plan included a spike: let the user drag a rectangle over the medicines before recognition,
crop with `expo-image-manipulator`, and measure whether recognition improves on the handwritten samples.

**Decision: do not build it.** The owner's call on 2 Dec 2026: _"too much complications not worth the
output."_

**Why that is the right call, recorded so nobody re-opens it by accident.**

1. **It adds a step to every scan to help a minority of them.** On the 18 labelled samples (ADR-071) the
   engine's problem with handwriting is _word shape_, not framing: a handwritten page that is cropped
   tightly still returns tokens no dictionary recognises. A crop helps a photographed table with one
   column of interest, which is not the case this phase exists for.
2. **It is the riskiest code for the least evidence.** A gesture overlay plus cropping plus a new save
   path into the attachment pipeline would be the only part of the app whose output cannot be checked
   from the database: it would have to be judged by eye, sample by sample.
3. **Nothing depends on it.** The banner, the toggle, the chip policy and the save gate work on whatever
   lines the engine returns. A tighter crop would not change any of those decisions, and a stronger
   reader in Phase 9 would not need it either.

**Consequences.** `expo-image-manipulator` stays a dependency for the attachment pipeline (resize, EXIF
fix) and is not used for a review-screen crop. The samples stay as photographed, which is also what a
real scan looks like. If a future phase wants a crop, this is the starting point: the measurement that
decided it is ADR-071, and the same 18 samples are the harness.

## ADR-076 A doubtful drug name is chosen, not guessed: candidate chips beside "As read"

ADR-069 gave the matcher a rule — auto-select only at ≥0.92 with a ≥0.08 lead, otherwise keep the token
and offer up to three candidates — but nothing displayed those candidates, so a flagged name was a text
field the user had to retype from a photograph.

**Decision.** Under the name field, the review screen shows **up to three formulary candidates** and one
**"As read: <token>"** chip. Tapping any of them writes that string into the name field **and confirms
the row** — it clears the Check chip, because choosing is a stronger statement than ticking a box. The
candidates and the literal token travel in the draft (`nameCandidates`, `readAs` on the medication row),
so they survive a kill and they belong to the row, not to a position (ADR-066). A row the matcher had
nothing to say about shows nothing extra, and a typed row never shows them.

**Why the literal reading is kept among the candidates.** The matcher is sometimes wrong in the
confident direction, and the only person who can tell is the one holding the paper. "As read" is also
the honest option when the formulary simply does not carry an Indian brand: the sheet said what it said.

**Consequences.**

- `ExtractedMedication.readAs` carries `match.asRead`; it is optional and the Zod field defaults to
  `null`, so an older draft still parses.
- The candidate list is review-time only: it is never written to the `medication` row, which keeps the
  record free of fuzzy-match noise.
- `scanPrefill` copies the candidate names (not the scores) and the token into the form row; scores are
  not the user's business.

Measured/targeted by: two `RecordFormScreen.scan.test.tsx` cases (the chips render; a tap replaces the
name, clears the chip, and "As read" restores the token) plus the prefill and schema changes they
exercise.

## ADR-077 A row read from a scan says so, until someone checks it

A save that goes through the gate with "Save anyway" leaves genuine values with no `reviewed_at`, and
after a week nobody remembers which of them was ever compared with the paper. ADR-065 made
`reviewed_at` the record of "a human confirmed this"; nothing surfaced the absence.

**Decision.** In the record detail, a **medication or reading** with `source = 'ocr'` and
`reviewed_at IS NULL` shows the small tag **"Read from a scan, not checked"**. Tapping it stamps
`reviewed_at` on that row and re-reads the record, so the tag disappears because the database changed.
The write goes through `records.markReviewed(personId, { kind, id })`, which updates **only** a row that
person owns and only while it is still unreviewed: provenance is never rewritten, and one person's id
cannot mark another person's value. `false` means "nothing to stamp", which the screen treats as already
checked rather than as an error.

**Why a tag and not a banner.** The review screen is where a warning belongs; the detail is where a
footnote belongs. A value that was never checked is not dangerous on its own — it is _unproven_, and the
right affordance is one tap, in place, on the row it is about.

**Consequences.**

- Manual rows and confirmed rows are silent: `reviewed_at` is stamped by the form for anything a human
  touched (ADR-065), so the tag can only ever appear on a scan that was saved unreviewed.
- The stamp is monotonic — a second tap does nothing — so the detail cannot lie about when a value was
  first confirmed.
- Measured/targeted by: two `recordReview.test.ts` cases (stamps the tapped row only, refuses a second
  stamp and another person's row) and three `UnreviewedTag.test.tsx` cases (shows for scanned and
  unreviewed only; tapping reports the row; nothing when the screen offers no action).

## ADR-078 A blood group read from a scan is written when the profile has none

ADR-044 decided that replacing a recorded blood type needs a confirmation dialog, and that setting one
for the first time does not: "a plain answer to a question nobody had data for". Phase 6 reused that for
a scan (ADR-065) by asking only when `requiresBloodTypeConfirmation(previous, next)` is true.

The A5 device walk-through found that the answer to the _unasked_ case was then thrown away. The only
write of a scanned blood group lives behind the dialog's confirmation (`blood === 'change'`), so when the
profile had no group nothing asked and nothing wrote: a first blood group read off a page vanished
between the review screen and the record, and the "Profile updated" sheet did not mention it. The
component tests missed it because both blood-group cases they covered started from a profile that
already had one (`'A+'`), which is precisely the path that asks.

**Decision.** After the record commits, the scanned group is applied when **either** the user confirmed
the replacement **or** no confirmation was needed — that is, the profile had no group. The check is the
same `requiresBloodTypeConfirmation` predicate, so a stored group is still never replaced without an
answer, and a refused replacement still leaves it alone. The write remains after the commit and before
the profile-diff sheet, so a failed save never changes the profile on its own (ADR-065), and the sheet
reports the change it caused.

**Consequences.**

- The first group a scan reads now reaches the profile, with the ordinary one-tap **Undo** on the sheet.
- A profile that already holds a different group still asks, and **Cancel** still saves the record with
  the stored group untouched.
- Covered by a new `RecordFormScreen.scan.test.tsx` case ("writes the scanned blood group when the
  profile has none"), and observed on the emulator: with the profile empty, a scan reporting `A+` saved
  the record and the sheet showed **Blood type: Not recorded → A+**; with `B+` stored, the next scan
  raised _"B+ is recorded. Replace it with A+?"_, **Cancel** saved the record and left `B+` in `person`,
  and **Change** left `A+` only once the record had committed.
- The lesson for the next walk-through: a test that only exercises the branch that asks cannot see the
  branch that silently drops.

## ADR-079 The scan screen leaves itself before opening the form, on a 300 ms timer

Scanning finishes inside `/scan`. The obvious move is `router.replace('/record/new')` and let the route
swap. On the iOS simulator that produced a **blank screen**: the tab shell mounted, no JS error, no
crash, nothing rendered, and only a relaunch recovered. It reproduced with both pickers behind the scan
(the photo picker and the document picker), and it did not happen when the form was opened from the tab
screen ("Fill in manually"). Android was unaffected either way.

**What was tried and rejected.**

- `replace()` straight to the form — the blank screen.
- `push()` straight to the form — the same blank screen; the problem is the _source_ route, not the verb.
- `setTimeout(…, 0)` after the scan resolved — still blank, because the picker's modal dismissal and the
  route change were still in the same frame burst.
- A `navigation.reset()` into the form — rendered, but it discarded the tab stack, so Back from a saved
  record no longer returned to the tab the scan started from.

**Decision.** `openRecordForm` waits one animation frame, calls `router.back()` (returning to the tab
that opened the scan), and **then** pushes `/record/new` after `RECORD_FORM_OPEN_DELAY_MS` (300 ms). The
delay is longer than one frame at every refresh rate this app runs on, so the tab screen is genuinely
mounted before the form is pushed; it is not a guess at a slow device, and nothing blocks while it runs.

**Why the timer stays instead of being root-caused.** The failure is inside the iOS route transition
after a system modal dismisses, below this app's code: no JS exception, no failed promise, and the same
route change works from any other screen. Chasing it means either patching `expo-router` internals or
rebuilding the scan route as a modal, both of which are larger than the problem. The workaround is four
lines, it is documented here and in the function, and it is pinned by a test.

**Consequences.**

- Covered by `ScanScreen.test.tsx` → "leaves the scan screen before the form is opened, and opens it
  once": `back()` is called exactly once, `push('/record/new')` exactly once, and `back()` happens
  **first**. Removing the sequencing or pushing twice fails the suite.
- The delay is a module constant, so a later session changing it changes one number, not a magic value
  buried in a callback.
- If a future Expo Router release fixes the transition, the fix is to delete `openRecordForm`,

## ADR-080 What the scanner actually gets right, measured on the owner's samples

Phase 7 shipped a handwriting warning, a chip on every pre-filled value and a guard that refuses to
auto-correct a doubtful drug name — all three on the argument that OCR of a prescription is unreliable.
**Nothing had measured how unreliable.** D1 measured the handwriting _detector_ (ADR-071); this is the
first measurement of the _data_.

**How it was measured.** `app/dev/measure.tsx` already walked every file in the app's `Documents/measure/`
and scored the handwriting. It now also records, per file: engine prep, PDF rasterising and recognition
time (so "OCR per page" exists at all), the structured medicines the parser produced — the literal token
(`readAs`, "before") beside the corrected name and its candidates ("after"), plus dose, frequency and
duration — and the per-line confidence stats. Reports are pulled off the device and compared, by
`scripts/scan-accuracy.mjs`, against `private-samples/answers.json`: the label sheet's own answers,
transcribed, one row per medicine (43 rows across 12 prescriptions — 27 printed, 16 handwritten). Both
inputs are git-ignored and the script prints **counts and medians only**; no medicine, person, doctor or
value from a real sample appears in a tracked file.

**Result.** iOS simulator (Apple Vision, iPhone 18 Pro / iOS 27.2) and Android emulator (ML Kit, Pixel 10
/ API 36), 18 files each:

| Measured                                       | Apple Vision       | ML Kit             |
| ---------------------------------------------- | ------------------ | ------------------ |
| Medicine names identified, printed pages       | **17 / 27 (63 %)** | **16 / 27 (59 %)** |
| Medicine names identified, handwritten pages   | 0 / 16             | 0 / 16             |
| Medicine names identified, both                | 17 / 43 (40 %)     | 16 / 43 (37 %)     |
| …the same before the formulary (the raw token) | 17 / 43            | 16 / 43            |
| …anywhere in the top-3 offered                 | 17 / 43            | 16 / 43            |
| Doses correct (printed pages)                  | **10 / 17 (59 %)** | **2 / 16 (13 %)**  |
| Frequencies correct (printed pages)            | 12 / 17 (71 %)     | 7 / 16 (44 %)      |
| Rows produced that nobody prescribed           | 1                  | 1                  |
| Auto-corrections made / right                  | 0 / 0              | 0 / 0              |
| Engine prep (first use)                        | 0 ms               | **691 ms**         |
| OCR, median per page                           | **1096 ms**        | **195 ms**         |
| PDF rasterising, median per page               | 77 ms              | 53 ms              |
| Parsing, median per file                       | 22 ms              | 2 ms               |
| Printed-line confidence, median mean           | 0.91               | 0.75               |
| Printed lines below the 0.70 gate              | 16 %               | 27 %               |

Formulary lookup, measured separately in desktop Node rather than on a phone: 58 ms cold, ~1.2 ms warm.

**What this settles.**

1. **A handwritten page yields nothing parseable on either engine.** 0 of 16 handwritten medicines
   survived to a row, on both. The Phase 7 warning is not a precaution against an occasional bad read;
   it describes the normal case, and the chip-everything policy plus the save gate are the only reason a
   handwritten page cannot quietly produce a wrong dose. Nothing here argues for trusting handwriting.
2. **The formulary corrected nothing on this corpus**, and therefore harmed nothing. Auto-correction
   needs ≥ 0.92 similarity _and_ a ≥ 0.08 lead (ADR-069); these are mostly Indian brands the asset holds
   only sometimes, so the rule declined every time and "before" equals "after" exactly. The candidate
   chips are what helps a user here — and on these samples the candidate list never beat the raw token
   either, which is why the review screen offers **As read** as one of the choices, not as a fallback.
3. **ML Kit's printed doses are much worse than Apple Vision's** (2/16 against 10/17) although its names
   are close (59 % against 63 %). That is the concrete reason a pre-filled value keeps a Check chip
   whatever the engine's own confidence says, and why a rejected field stays blank: on Android the dose
   line is the part that breaks.
4. **One invented row per engine** across 18 files — a heading or an instruction read as a medicine —
   against 16–17 correct ones.
5. **Time budget.** OCR dominates a scan: ~1.1 s per page on iOS, ~0.2 s on Android, with rasterising and
   parsing negligible beside it, plus a one-off 691 ms prep on Android. The 3-page cap on a scanned PDF
   is therefore a ~3 s read on iOS, which is what the progress screen is for.

**A defect this measurement found, and the fix.** The "fresh Android install with no text model" leg used
a second emulator image with no Play Store and no network. `prepareVision` **resolves** in that state
because the Play services module is only queued; the _recognition_ then threw, and the user was told
"The document could not be read. Please try again." — advice that can never work until the model arrives.
`createRecognitionEngine().prepare()` now asks `getVisionAvailability()` after preparing and reports the
true state through the pure `visionUnavailable()` helper: `downloadable`/`downloading` → "not ready on
this device yet, connect to the internet once", `unavailable(device|platform)` → unsupported device,
`unavailable(not-enabled)` → engine disabled. Verified on that emulator (the message changed), covered by
four cases in `ocrEngine.test.ts` and by `.maestro/scan/no-model.yaml`, which is green.

**Reproducing.** `node scripts/make-scan-fixture.mjs` for the synthetic documents, the harness at
`/dev/measure`, then `node scripts/scan-accuracy.mjs --answers private-samples/answers.json --reports
<dir>`. `docs/TESTING.md` section 14 has the device commands.

**Limits, stated plainly.** A simulator and an emulator, not the family's phones; 43 rows is a small
corpus, where one sample's rows move a percentage by two points; doses and frequencies are scored on
printed pages only, because the label sheet itself marks several handwritten doses undecipherable and
scoring them would have meant inventing truth. These numbers are a floor for a real phone and a baseline
the next measurement can be compared against.

`RECORD_FORM_OPEN_DELAY_MS` and their test together — not to leave a half-workaround behind.

## ADR-081 CI decides Expo version drift from the lockfile, not from Expo's published list

`npx expo-doctor` is a useful tool, and its twenty checks are the first thing a maintainer runs. It
was also the only red step on an otherwise green pull request (C4): `expo` 58.1.0 against an expected
`~58.1.1`, `expo-file-system` 58.0.15 against `~58.0.16`, `expo-router` 58.0.33 against `~58.0.34`.
Nothing in the repository had changed. Expo had published three patches, so the doctor's
"packages match the versions required by the installed Expo SDK" check began failing against the same
commit that had passed the week before.

That is a bad gate. A gate has to be a function of the thing being merged; this one was a function of
Expo's release calendar. Worse, its only lever inside the repository is `expo.install.exclude`, which
mutes a package rather than fixing it — it would have turned a real mismatch into a silent one forever.

**Decision.**

1. The three packages are upgraded to the versions the SDK asks for (`expo` ~58.1.1,
   `expo-file-system` ~58.0.16, `expo-router` ~58.0.34), the native projects are regenerated and
   rebuilt, and the doctor is green (20/20) locally. No exclusion is added to `package.json`.
2. `scripts/check-expo-versions.mjs` (`npm run versions:check`) becomes the **required** check in CI.
   It compares every declared package that appears in `expo/bundledNativeModules.json` against the
   range in that file, and that file ships **inside the installed `expo` package**, so it is pinned by
   `package-lock.json`. The verdict is a pure function of the lockfile: no network, no clocks, no
   drift. Downgrading any one package makes it fail (verified by temporarily rewriting
   `node_modules/expo-file-system/package.json` to 58.0.15 and observing exit code 1).
3. `expo-doctor` still runs, but on a **weekly schedule and on demand**
   (`schedule` + `workflow_dispatch`) in an advisory `freshness` job with `continue-on-error: true`.
   It tells us when a newer patch exists; it cannot turn a pull request red.
4. `expo` itself is not in `bundledNativeModules.json` (it is the root of the map), so the
   deterministic check does not verify it; the scheduled doctor job does. The gap is deliberate and
   recorded here rather than hidden: a root `expo` bump is a deliberate edit that also moves the map.

**Consequences.** A green pull request now means "this code, with this lockfile, works". Finding out
that Expo shipped a patch is a Monday notification, not a failed merge. When the notification arrives,
the fix is `npx expo install --check`, a native rebuild, and a device smoke test — the same steps this
phase performed.

## ADR-082 The release APK keeps `INTERNET`, and drops only the dev overlay permission

The release manifest of a private app whose promise is "no network calls" should ideally ask for no
network permission at all. This ADR records what was measured, not what was hoped.

**What the release manifest contained before this phase.** `INTERNET` and `SYSTEM_ALERT_WINDOW` came
from Expo's generated `main` manifest (both exist for the dev client's Metro connection and its
floating overlay); `ACCESS_NETWORK_STATE` came from `expo-image` and ML Kit. `CAMERA` and
`RECORD_AUDIO` were already removed by `expo-image-picker`'s `cameraPermission: false` /
`microphonePermission: false` and verified absent with `aapt2 dump permissions`.

**What was tried.** A Gradle build-type override (`android/app/src/release/AndroidManifest.xml`,
written by `plugins/withReleaseManifest.js` because `android/` is generated) removed `INTERNET`,
`ACCESS_NETWORK_STATE` and `SYSTEM_ALERT_WINDOW` for the release variant only, so the debug dev client
kept working — `android.blockedPermissions` was rejected for exactly that reason. The rebuild verified
clean with `aapt2 dump permissions`: no `INTERNET`. Then the release APK was installed on the Android
emulator and the Phase 7 scan flow was run with Metro stopped. It failed at the review step, and the
screen said, in our own words, _"The text reader is not ready on this device yet. Connect to the
internet once, then try again."_ The device had a working connection. The debug build — which has
`INTERNET` — had completed the same flow minutes earlier on the same emulator.

**Why.** ML Kit's on-device text recognition is the _unbundled_ variant: the text model is delivered
through Google Play services on first use, and the download is attributed to the app's uid. Without
`INTERNET` the app cannot start that delivery at all, so the model never becomes available on any
device, ever — not "needs one connection", but "can never be enabled". ADR-080 already documented the
one-time fetch; this phase discovered that the permission is its precondition.

**Decision.** `INTERNET` stays in the release build. `SYSTEM_ALERT_WINDOW` is removed (it is a dev
overlay permission with no release purpose) and `ACCESS_NETWORK_STATE` stays because ML Kit's
availability check consults connectivity. The written promise changes from "the app cannot use the
network" to **"the app makes no network calls of its own; the only network activity it can trigger is
the one-time download of the Android text-recognition model, performed by Google Play services, with
no medical data in it."** `docs/PRIVACY.md` and the family guide carry that sentence.

**What this costs and what would remove it.** The trade-off is real: a permission that cannot be
demonstrated away. The only way to drop it is to bundle the model, which means swapping
`play-services-mlkit-text-recognition` for `com.google.mlkit:text-recognition` in the Android build —
a native dependency change that expo-ai-kit's own Gradle configuration owns, and one that would add
roughly 4 MB and need its own accuracy re-measurement. It is recorded here as the follow-up, not
smuggled in with a permission edit.

**Evidence kept in the release audits (R7).** `aapt2 dump permissions` on the final APK; the scan flow
passing on the release build with the network available; every other feature passing with the device
in airplane mode, which is the state that matters for the promise.

## ADR-083 The Jest gate runs on half the cores and recycles workers above 512 MB

Twice in Phase 7 the gate reported a worker crash instead of a result: a `SIGSEGV` in `rows.test.ts`
once, and a worker that died during the final gate. Both times every suite passed on an immediate
re-run, which is the signature of memory pressure in a worker process rather than a defect in a test:
a crashing test fails, it does not make the worker disappear.

The cause is arithmetic. The machine has 12 cores, Jest defaults to one worker per core, and every
worker loads the React Native preset, the testing library, Drizzle and a real `node:sqlite` database
(the repository tests run against real SQLite, ADR-019). Twelve of those at once is several gigabytes
of resident memory, and macOS starts killing things when it runs out.

**Decision.** `jest.config.js` sets `maxWorkers: '50%'` and `workerIdleMemoryLimit: '512MB'`. Half the
cores is still parallel enough — the full suite runs in under 20 seconds including the
instrumentation-free `--ci` pass — and a worker whose idle heap passes 512 MB is recycled instead of
being allowed to grow.

**What was measured.** Three consecutive full runs after the change: 98 suites, 863 tests, all
passing, no worker restarted mid-suite. That is not proof that a `SIGSEGV` can never recur — a native
crash in a Node worker is not something a Jest option can prevent — but it removes the pressure that
caused the two observed crashes, and it makes the failure mode cheap when it does happen: the same
command run again, which is what the hand-off already asks for.

## ADR-084 The repository is MIT licensed and ships a third-party notices file

The repository is public and the app is not: it is built and sideloaded for one family. The owner
asked for a `LICENSE` and for a licences screen (question 5), so both exist:

- `LICENSE` is **MIT**, copyright Ashish Deshpande. MIT matches every dependency the app already
  uses, so a reader is never surprised by a licence mismatch, and it does not pretend the app is
  something it is not (there is no warranty, no support and no medical claim in it).
- The dependency licences live in `THIRD_PARTY_NOTICES.md`, generated by
  `scripts/generate-licenses.mjs` from the lockfile and the installed packages, and shown in-app on
  the **Open-source licences** screen (P5). The generator is the single source: CI fails if
  regenerating produces a diff, so the committed file cannot drift from the installed tree.

**Assumption, stated for confirmation.** The hand-off asked _whether_ the repository should have a
licence, not _which_. MIT is this session's choice; if the owner prefers "all rights reserved" the
change is one file and one ADR amendment, and nothing in the app depends on it.

## ADR-085 The app wears its own mark, and the palette comes from the logo set

Until this phase the launcher icon, the adaptive-icon layers and the splash were **Expo's template
artwork**: recognisably not this app, on the owner's phone and on every family phone. A release cannot
ship someone else's logo.

**Decision.** The logo set the owner chose ("Pulse timeline", option `F-midnight`, commit `9a4e721`)
is the single source, and its own manifest `assets/branding/branding.json` is the source of truth for
the numbers: adaptive background `#141C2C`, splash background `#141C2C`, splash image width 200. The
six PNGs it ships are used exactly where their own descriptions say (1024 opaque icon, adaptive
foreground inside the safe zone, adaptive background gradient, white-on-transparent monochrome for
Android 13+ themed icons, RGBA splash artwork, 512 rounded-square mark), and `assets/branding/logo.svg`
stays as the editable source. `docs/ASSETS.md` records the provenance.

**Why the splash image width is 200 and not the old 76.** The template value suited a small glyph; the
new artwork is a wide pulse waveform plus a timeline, and at 76 pt it reads as a squiggle. 200 pt is
what the set itself specifies, and it is the value the owner's design tool used.

**Why `AppLogo` exists.** Onboarding step 1 and the About card need the mark as an image, and `src/ui`
is the only layer allowed to touch rendering components: a feature may not import `expo-image`
directly (dependency-cruiser enforces the layer). `AppLogo` takes one `size`, imports
`assets/images/logo-mark.png` with an **ES import** (the repository forbids `require`, so
`src/types/assets.d.ts` declares the Metro asset module) and carries an accessibility label from
`strings` so a screen reader is not read an unnamed image.

**Removed.** `assets/expo.icon/` and `assets/images/favicon.png` were deleted after a repository-wide
search found no reference — the first is Expo's template icon source, the second is a web-only asset in
an Android/iOS-only app.

**Verified on the release builds.** Android: the generated `mipmap-*/ic_launcher.webp` is the new mark
on the midnight gradient, the launcher renders it under its circular mask, and the cold-start splash
shows the artwork on `#141C2C`. iOS: the home-screen icon is the new mark and the launch splash shows
the artwork on the same colour. **Not verified here:** the squircle mask (the Pixel launcher on the
available emulator exposes only its default mask) and the Android 13+ themed-icon rendering — the
monochrome layer is generated and packaged, but the launcher on this image does not draw themed icons,
so that acceptance stays open for a physical phone.

## ADR-086 The About credit line is the one sanctioned exception to the denylist

The owner asked for `Made with ♥️ by Ashish Deshpande` as the last line of the About card. That is the
owner's own name, and the pre-commit guard (`scripts/check-staged-secrets.sh`) rejects any staged line
containing a term from the git-ignored `private-samples/.denylist` — which on the owner's machine is
likely to contain exactly that name, because it is the name on the real reports.

**Two things were refused.** Deleting the term from the denylist (it protects far more than this
line, and a name is what would leak next), and bypassing the hook with `--no-verify` (a guard that is
sometimes bypassed stops being a guard).

**Decision.** The guard skips a staged added line whose text contains the marker `denylist-allow`.
Exactly one line in the repository carries it: the `creditLine` entry in `src/ui/strings.ts`, with a
comment naming this decision. Everything else is unchanged, so the owner's name on any other line —
in a doc, a test, a commit message, a comment — is still rejected.

**Why a marker and not a path allowlist.** A path allowlist would blind the guard to the whole file,
and `strings.ts` is a file that a future session could easily paste a real clinic name into. A line
marker keeps the exception as narrow as the request.

**Proof, run with a temporary denylist containing the owner's name** (the real denylist does not exist
on this machine, and the temporary one was deleted afterwards):
`printf 'credit: Made with … by <name> # denylist-allow\n' > docs/_probe_allow.md` staged → **exit 0**;
`printf 'leak: <name> was here\n' > docs/_probe_leak.md` staged → **exit 1**, "term #1". Both probe
files were removed after the test.

**The line itself** is pinned by `src/ui/strings.test.ts`: the exact string with codepoints
`U+2764 U+FE0F` (the emoji heart; an earlier attempt used `U+2665` and the test caught it), and an
`accessibilityLabel` of "Made with love by Ashish Deshpande" so a screen reader says words rather than
an emoji name.

## ADR-087 The medication end date is editable, validated against the record date, and shown everywhere

The "current medication" rule (a medication is current when `status = 'ongoing'` and its `end_on` is
empty or today-or-later) has existed since Phase 3, and `medication.end_on` has been a column and part
of every backup since then — but **no screen could set it**. The only way a course ended was the
Profile's "stop" action, which writes today's date. A prescription for a five-day course therefore
looked current forever. Phase 7's device check wrote the value straight into SQLite to prove the rule,
which is a test, not a product.

**Decision.**

1. Each medication row in the record form gains an optional **End date** field, using `AppDateField`
   so the picker is the same native one every other date uses and the value is shown as `DD/MM/YYYY`.
2. The value is written on the medication row as `end_on`, and **`start_on` stays the record's date**.
   Adding a second date field to the row would let a user describe a course that started before the
   record exists, which the record model has no place for; the record date is the honest start.
3. **Validation lives in the form schema**, not in the repository: an end date earlier than the record
   date is refused with "The end date cannot be before the record date." at that field. Without it the
   medication would be saved and then silently vanish from the current list, which is worse than a
   visible error.
4. The date is shown in the record detail (`until DD/MM/YYYY` under the dose line) and in the Profile's
   current-medication chips (`Name · until DD/MM/YYYY`), because the whole point of an end date is
   knowing when the course stops.
5. `ProfileMedication` gained `endOn`, populated by `profileRepository`. The domain type is the only
   thing the profile screen sees, so the value has to travel with it; the alternative — a second query
   in the screen — would break the "screens do not query" rule.

**Tests.** `recordFormSchema.medicationEnd.test.ts` covers the empty case, an end date on and after the
record date, one before it (asserting both the message and the field path), a non-date, and the mapping
to `null`/ISO. The backup drift test stays green because the column predates the phase.

## ADR-088 The release APK is signed with the owner's own key, never the debug key

The first "release" APK this phase produced was signed by `CN=Android Debug`. That is what Expo's
generated `android/app/build.gradle` does — `signingConfig signingConfigs.debug` inside the release
build type — and it is invisible until the day an update is installed over an older copy, at which
point the phone refuses and the only recovery costs a backup/uninstall/reinstall cycle. The APK was
also going to be handed to family phones, where "signed with a debug key that expires in a year and is
shared by every Android developer" is not a signature at all.

**Decision.**

1. One release keystore, created once with `keytool` and kept **outside the repository** at
   `~/mht-keys/medical-history-release.keystore` (PKCS12, RSA 4096, 10,000 days, alias
   `medical-history`), with its password in `~/mht-keys/keystore-password.txt` (mode 600). The
   repository's `.gitignore` and the pre-commit hook already refuse `*.keystore`, `*.jks`, `*.p12`.
2. `plugins/withReleaseSigning.js` patches the generated Gradle file (which is git-ignored, so a
   plugin is the only durable form) to add a `release` signing config that reads
   `MHT_KEYSTORE`, `MHT_KEYSTORE_PASSWORD`, `MHT_KEY_ALIAS`, `MHT_KEY_PASSWORD` from the environment
   or from the git-ignored `android/gradle.properties`, and to point the **release** build type at it.
3. If the keystore path is missing, the build **fails** with a sentence saying so. A silent fallback to
   the debug key is the failure mode this ADR exists to prevent.
4. The debug build type keeps the debug key. An earlier regex in the plugin matched the first
   `signingConfig signingConfigs.debug` in the file — which is the _debug_ build type — and would have
   signed debug builds with the release key; the plugin now replaces the release block by its exact
   generated text, and `apksigner verify --print-certs` is part of the release checklist for both
   reasons.

**Verified.** `apksigner verify --print-certs` on the rebuilt artifact reports
`CN=Ashish Deshpande, OU=Family, O=Medical History, L=Pune, ST=Maharashtra, C=IN` (previously
`CN=Android Debug`); the APK installs on a clean emulator, completes onboarding, shows the About card
and erases all data. **The keystore is the owner's to keep**: if it and its password are lost, every
installed copy can no longer be updated in place, and the recovery is the backup/uninstall/reinstall
path in `docs/RELEASE.md`.
