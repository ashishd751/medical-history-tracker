# Architecture

## Shape

```
app/                 Expo Router routes (thin: wire a screen to a feature)
src/features/*       UI + hooks + schemas + services per feature
src/domain/          Pure TypeScript rules. No React, no Expo, no I/O.
src/data/            Drizzle schema, migrations, repositories, fileStore
src/platform/        Device capabilities behind interfaces (picker, OCR, print, zip, …)
src/ui/              Design tokens, theme, wrapped Paper components
src/lib/             Result, errors, logging, ids, dates
```

Dependency direction (enforced by `npm run deps:check`):

```
app -> features -> domain <- data
             \-> ui          <- platform -> domain (types only)
```

Rules:

| Layer      | May import                                                                |
| ---------- | ------------------------------------------------------------------------- |
| `domain`   | nothing outside `domain`                                                  |
| `data`     | `domain`, Drizzle, expo-sqlite, expo-file-system                          |
| `platform` | `domain` types only                                                       |
| `features` | `domain`, `data`, `platform`, `ui`, `lib` (not other features' internals) |
| `ui`       | `lib`, `@/ui` internals — never `features`, `data`, `platform`            |
| `app`      | anything, but only for wiring                                             |

## Why these boundaries

- `domain` is where all medical logic lives (BMI, BP categories, profile sync, parsers, formulary
  matching). Keeping it pure means it is unit-testable without a device and cannot accidentally
  depend on a screen.
- `data` is the only place SQL exists. Repositories own transactions; nothing else touches Drizzle.
- `platform` wraps every native capability in an interface so tests can fake it, and so a library
  swap (OCR engine, PDF renderer) is a one-file change.
- `ui` wraps Paper so the design system can be replaced without touching features.

## State

- **TanStack Query** for reads over repositories (caching, invalidation after writes).
- **A module-level store read with `useSyncExternalStore`** for the one transient value the app has:
  the pending "Profile updated" change (ADR-040).
- **Zustand** is installed but still unused; nothing needs it yet.
- **react-hook-form + Zod** for forms; Zod also validates import files, OCR output and settings.

## Data invariants

- Ids are UUIDv7 strings.
- Dates without time are `YYYY-MM-DD` in storage (device-local calendar) and **`DD/MM/YYYY` in every
  user-facing surface** — cards, timelines, detail rows, form summaries, PDF export. Formatting lives
  in `formatDisplayDate()` and is string-based, so it does not vary with device locale.
- Timestamps are UTC epoch milliseconds.
- Measurements are stored in metric; converted only for display.
- BMI is never stored — always computed from the latest height and weight.
- Attachments store **relative** paths; the FileStore resolves them.
- Profile values are derived from `measurement` rows, so editing a record simply recomputes.

## Data core (Phase 1)

```
src/data/schema.ts          Drizzle table definitions + inferred row types
src/data/migrations.ts      ordered, forward-only SQL migration modules
src/data/migrate.ts         applies migrations above PRAGMA user_version
src/data/db.ts              the one app connection: WAL, foreign_keys, migrate
src/data/repositories/*     the only code that touches Drizzle; sync + Result
src/data/testing/*          node:sqlite harness used by tests only
```

- Writes go through `db.transaction((tx) => …)` with a **synchronous** callback (ADR-020).
- Repositories take the database instance as an argument (`createRecordRepository(db)`), so tests build
  one over an in-memory database and production builds one over `expo-sqlite`.
- Every query is person-scoped; `personId` is a required first argument, never inferred from state.
- Deleting a record cascades to its medications, readings and attachments (foreign keys are on for
  every connection, not just the migration connection).
- Search is an FTS5 trigram index (`record_fts`, migration v2) over the record's searchable text,
  external-content over `record` and maintained by triggers. Three or more characters use the index;
  shorter needles fall back to `instr` (ADR-023). `rebuildSearchIndex(db)` rebuilds it. **Never run
  `VACUUM`** — it can renumber `record.rowid` and desynchronise the index.
- The timeline reads through `listPage(personId, filter, limit, offset)` (`limit + 1` for `hasMore`) and
  counts through `count(personId, filter)`; both share one filter predicate (ADR-024).

## Attachments (Phase 2)

```
src/domain/attachments.ts         mime/extension rules, path builders, limit checks (pure)
src/platform/*                    pickers, image processor, PDF thumbnail, share sheet (ports + fakes)
src/data/fileStore.ts             the only door to the file system; relative paths; Result
src/data/fileSweeper.ts           startup reconciliation of files against rows
src/features/records/attachments  import pipeline, staged draft files, sections, gallery, viewer
```

- Files live under the documents directory as `attachments/<personId>/<recordId>/<id>.<ext>` and
  `thumbs/<id>.jpg`; SQLite stores those **relative** strings only (ADR-030).
- A picked file is staged under `staging/<draftId>/` and recorded in the record draft, so an app
  kill does not lose it. Save moves files into place first, then writes the record and its rows in
  one transaction, and moves the files back if that transaction fails (ADR-033).
- Images are re-encoded to JPEG at most 2000 px with the EXIF rotation baked in; PNG/WebP are
  flattened onto white first (ADR-031). Thumbnails are 400 px JPEG.
- The startup sweeper deletes unreferenced files, empty folders and dead staging folders, and keeps
  rows whose file is missing, which the UI shows as "File missing" (ADR-034).
- The viewer zooms with gesture-handler/Reanimated; a PDF shows its first page and opens through the
  share sheet (ADR-035).

## Profile and measurements (Phase 3)

```
src/domain/profile.ts                     ProfileSnapshot, computeProfileDiff, the medication and
                                          blood-type rules (pure; today and the BMI preset injected)
src/data/repositories/profileRepository  snapshot() over the newest rows + undo()
src/features/records/profileSync.ts      capture before, diff after, build the undo plan
src/lib/profileChangeStore.ts            the pending change, read with useSyncExternalStore
src/features/shell/ProfileChangeHost.tsx  one "Profile updated" sheet above the navigator
src/features/profile/*                    screen, history, trend, add-measurement sheet
```

- Nothing about the profile is stored: `snapshot()` derives it from the newest non-excluded
  `measurement` row per kind, the person's blood type and `listCurrent()` (ADR-038).
- Home and Profile read the same `['profile', personId, today, bmiPreset]` query, so the snapshot
  card and the current-medication list cannot disagree (section 4.3 of the phase brief).
- **Current medication lives on Profile, not Home** (ADR-073): Profile lists it above Measurement
  history, and each chip opens a "Stop this medication?" dialog that marks the row `stopped` with
  today's end date — the record the medication came from is never touched (ADR-043's rule then drops
  it out of the list). Home is a read-only summary: snapshot card, backup reminder, recent records.
- Migration v3 adds `profile_excluded` to `measurement` and `medication`; Undo sets it rather than
  deleting a record's own vitals (ADR-039).
- A save publishes one report into the in-memory store; the host shows it, Undo is offered only
  where it is exact, and an edit or a delete explains why there is none (ADR-040, ADR-041).
- "Current medication" is `ongoing` **and** (`end_on IS NULL OR end_on >= today`), with the same
  rule in the domain and in the SQL (ADR-043).

## PDF export (Phase 4)

```
src/domain/export/                 columns, canonical order, A4 sizes, orientation, row budget,
                                   sorting, escaping and buildExportHtml(model) — pure
src/features/export/exportFormat    the cell text and the profile facts (units, labels, dates)
src/features/export/exportService   read → assemble → clear old files → print → rename → share
src/features/export/ExportScreen    /export route: filters, columns, sort, live count, banner
src/features/shell/exportCleanup    deletes earlier PDFs at launch, never throws
src/platform/pdfPrinter             expo-print behind a port (A4 via width/height)
src/platform/exportFiles            cache/exports: adopt under a real name, clearPrevious()
src/data/repositories/exportRepo    six batched reads, chunked at 500 ids, no cap
```

- The **document is paginated in the builder**: one table per page, each with its own header row and
  footer, because iOS's print renderer does not repeat `thead` (ADR-048). The row budget (14
  landscape / 16 portrait) is deliberately below what a page holds, so a page cannot overflow and
  lose its header.
- `expo-print`'s `width`/`height` carry the A4 page size; CSS `@page` repeats it for Android's
  WebView. `numberOfPages` is correct on iOS and **always 1 on Android**, so nothing displays it.
- The bulk read is six queries for any number of records (asserted exactly at 1,000 rows), and the
  screen's count uses the same repository predicate the loader uses (ADR-024's rule, extended).
- An export is a file in `cache/exports/`, renamed `medical-history-<person>-YYYYMMDD.pdf`, cleared at
  launch and before every new one (ADR-049).

## Backup and migration (Phase 5)

One archive per backup: `manifest.json` (format and schema versions, counts, every file's size and
SHA-256), `data.json` (one array per table, rows keyed by **SQL column names**) and the attachment and
thumbnail files at their stored relative paths. `src/domain/backup/tables.ts` is the one descriptor of
what travels, and `backupDrift.test.ts` fails when a migrated column is missing from it (ADR-052).

- **Writing:** `createBackup` reads every row, copies each existing file into `staging/<id>/`, writes
  the two JSON files, zips the staging folder into `cache/backups/`, sets `lastBackupAt` and opens the
  share sheet. A file that has gone missing does not stop the backup: the row travels and the gap is
  recorded in `manifest.missingFiles` (ADR-057).
- **Reading:** `inspectBackup` checks every entry name before extracting anything, refuses a newer
  format or schema, validates both JSON files with Zod, recomputes `dataSha256`, verifies every listed
  file, and only then reports what the archive holds. It extracts **once** into `staging/<id>/` and
  hands that folder to the next step (ADR-055).
- **Writing it into the database:** `applyRestore` swaps `attachments/` and `thumbs/` by renaming
  directories, runs `replaceAll` (one transaction, FTS rebuilt inside it), and restores the old folders
  on any failure. Merge inserts only ids that are new and copies only their files (ADR-054, ADR-056).
- Afterwards: the attachment sweeper, the active person, `onboardedAt`, `lastBackupAt`, and
  `session.refresh()` so Home, Records and Profile re-read.

`src/features/backup/` holds the services and screens; the reminder decision is pure
(`shouldRemindBackup`) and its card lives in `src/ui` so Home does not import another feature.

## Scanning and handwriting (Phase 6/7)

```
src/domain/extraction/                  the parsers and the handwriting scorer — pure, no engine
  handwriting.ts                        assessHandwriting: dictionary hit rate, line irregularity,
                                        ML Kit confidence; per-engine thresholds (ADR-071)
  prescriptionParser.ts, labParser.ts,  document → medicines / readings / vitals / header fields
  vitals.ts, documentFields.ts, rows.ts
  formulary/matcher.ts, synonyms.ts     normalise → trigram shortlist → Damerau-Levenshtein rerank
assets/formulary/formulary.json         36,168 names, generated; never hand-edited (ADR-072)
src/platform/ocr/                       one engine interface, Apple Vision and ML Kit behind it
src/features/records/scan/              scanService (pick → stage → prepare → rasterise → recognise →
                                        flatten → classify → parse → assessHandwriting), ScanScreen,
                                        ScanReviewSection, scanPrefill → the record draft
src/features/records/RecordFormScreen   the review: chips, the handwritten switch and banner, the gate
```

- **One pipeline, one shape.** `scanService.scanDocument` returns an `ExtractionResult` plus the staged
  file; both engines are flattened into the same ordered `OcrLine[]` (text, per-word confidence,
  bounds) _before_ any parser runs, so a parser cannot behave differently per platform, and the
  handwriting scorer sees exactly what the parsers saw.
- **Blank beats wrong.** Every extracted field passes `gateConfidence`; anything the gate rejects is
  absent from the extraction, so the form leaves the field empty and the review card says "Could not
  read this". A doubtful drug name keeps the printed token and forces the row's status to `check`
  (ADR-069). A column-separated duration is not guessed (T6/A3).
- **The formulary is an asset, not a network call.** `scripts/build-formulary.ts` filters RxNorm's
  English prescribable atoms and the MIT-licensed Indian brand dataset down to 36,168 names in 423 KB;
  the matcher auto-corrects only at ≥ 0.92 similarity **and** ≥ 0.08 lead, offers at most three
  candidates, and loads the JSON lazily on first use.
- **Handwriting is a warning, not a gate on the data.** `assessHandwriting` scores dictionary hit rate,
  line irregularity and (ML Kit only) confidence; the thresholds are per engine and calibrated on the
  labelled real samples (ADR-071). The verdict is stored with the extraction, the user's switch is
  authoritative in both directions, and the strong banner can only be cleared by "I've checked
  everything" — a swipe-away would be a warning nobody read (ADR-074). On a flagged page _every_
  pre-filled value is chipped, confident or not (D4).
- **The review is the only door into the database.** The scan writes a draft (`app_setting`), never a
  record; the form owns the save, the chip gate, the handwriting gate and `reviewed_at` (ADR-065 to
  ADR-067, ADR-077).
- **Navigation after a scan is deliberately indirect** on iOS (ADR-079): `openRecordForm` goes back to
  the tab and opens the form 300 ms later, because a direct push left the root view blank.

## UI system

- `src/ui/tokens.ts` owns colour, spacing, radius and the type scale. Features never hard-code a size;
  the bottom tab label uses the `tabLabel` token (ADR-027).
- `AppChoiceGrid` is the control for exclusive and multi-select choices: equal-width pills, colour-only
  selection, keyboard dismissal (ADR-025). `AppChip` is for free-standing tags and inline actions.
- `AppFactGrid` renders label-over-value tiles in one to three columns. Profile uses it for the six
  person facts and, one-column, for long free text.
- `AppScreen` pads the bottom safe area only when a screen passes `safeAreaBottom` (pinned footers on
  routes outside the tabs). Tab screens must not pass it (ADR-026).

## Testing

| Layer               | Tool                                                    |
| ------------------- | ------------------------------------------------------- |
| `domain`, `lib`     | Jest unit tests (~100% target)                          |
| `data` repositories | Jest against a real in-memory SQLite database (ADR-019) |
| Components          | React Native Testing Library                            |
| End-to-end          | Maestro flows in `.maestro/`                            |

React Native Testing Library v14 renders asynchronously: `render`, `fireEvent`, `rerender` and
`renderHook` all return promises, so component tests must `await` them. `npm run bench:search` is a
separate Node script (not a Jest test) because timing assertions would be flaky on CI.
