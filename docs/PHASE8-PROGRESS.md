# Phase 8 — Polish and release: progress and evidence

Branch `feat/phase-8-release` (from `main` at `9a4e721`). One task, one commit.
A task is ticked only when every acceptance in the hand-off has been observed; anything else is
unticked with a note under it. This file is updated **in the same commit as the task**.

## 0. Baseline (T0, before any change)

| Check                  | Result                           |
| ---------------------- | -------------------------------- |
| `npm run typecheck`    | pass                             |
| `npm run lint`         | pass (`--max-warnings=0`)        |
| `npm run deps:check`   | pass, 298 modules                |
| `npm run format:check` | pass                             |
| `npm test -- --ci`     | **98 suites, 863 tests passing** |
| `npx expo-doctor`      | **FAILS** (see T1)               |

## 1. Task checklist

- [x] **T0** Branch + this file + baseline gate + commit
- [x] **T1** CI green: three Expo patch upgrades, native rebuild, `expo-doctor` 20/20, CI-stability decision
- [x] **T2** Release pipeline early: Android APK + iOS Release-simulator build, clean install, smoke, fix release-only defects
- [x] **T3** Hygiene: C5, C6, C7
- [ ] **T4** P6 branding (icon, splash, AppLogo, docs/ASSETS.md, ADR)
- [ ] **T5** P1 Records table view
- [ ] **T6** P7 medication end date; P10 erase all data; P4 + P11 empty/error states, error boundary, startup failure screen
- [ ] **T7** P2 accessibility audit and fixes
- [ ] **T8** P3 dark-mode sweep + hex-literal test
- [ ] **T9** P5 About and licences; P12 credit line; P8 copy review
- [ ] **T10** P9 performance and scale pass
- [ ] **T11** C1, C2, C3
- [ ] **T12** R1, R2, R3, R4, R5 versioning, signing, documents
- [ ] **T13** R6 release-mode smoke suite; R7 final audits
- [ ] **T14** Documentation and ADRs (ADR-081 onward); un-tick Phase 8 in `docs/PHASES.md` once done
- [ ] **T15** Release candidate sign-off, final gate, report

## 2. Deliverables restated (what the user can do, how it is proved)

Each line is the acceptance I am building against. "Release builds" means the signed APK and the
iOS Release build, not the dev client.

| ID  | User can…                                                                                                                                                        | Proof                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| P1  | switch Records between List and Table, with a sticky Date column, filters, search and tap-through                                                                | both release builds: swipe, tap, filter, relaunch, 5,000-record scroll             |
| P2  | use every screen with VoiceOver/TalkBack, at the largest text sizes, with 44/48 pt targets and 4.5:1 contrast                                                    | audit table per screen + `scripts/a11y-audit.mjs` output + contrast Jest test      |
| P3  | use every screen in dark and light, following the system theme live                                                                                              | screen-by-screen table on both release builds                                      |
| P4  | see a friendly sentence and a next action wherever there is no data, an error boundary on a crash, and a startup-failure screen that can share the database copy | device walk-through + Jest (fault injection)                                       |
| P5  | open About and read the version, disclaimer, privacy line, credits, and a full open-source licence list                                                          | device walk-through + regeneration check                                           |
| P6  | see the new icon on the launcher and the new splash on launch                                                                                                    | release builds on both platforms, three Android masks                              |
| P7  | set an optional end date on a medication and have it leave the "current" list afterwards                                                                         | both release builds + backup round trip                                            |
| P8  | read copy that is honest about printed-vs-handwriting scanning and tells them what to do on error                                                                | string review table in this file                                                   |
| P9  | use the app at 5,000 records without a crash or a blank frame                                                                                                    | measured table on release builds                                                   |
| P10 | erase all data on the phone from Settings, with two confirmations, and land back on onboarding                                                                   | both release builds + repository/service tests                                     |
| P11 | never lose data to a failed migration                                                                                                                            | Jest migration-failure tests                                                       |
| P12 | see `Made with ♥️ by Ashish Deshpande` as the last line of the About card                                                                                        | both release builds, both themes, largest text + exact-text Jest test + hook proof |
| R1  | see version 1.0.0 (build 1 / versionCode 1) in About, and know the bump rule                                                                                     | About on release builds + `docs/RELEASE.md`                                        |
| R2  | install a signed APK on an Android phone                                                                                                                         | `apksigner`/`aapt2` output in this file                                            |
| R3  | install the iOS build on an iPhone with a free Apple ID                                                                                                          | Release-simulator build verified here; device install **AWAITING ASHU**            |
| R4  | repeat the whole release from `docs/RELEASE.md`                                                                                                                  | document reviewed against the commands actually run                                |
| R5  | hand a relative `docs/FAMILY_GUIDE.md` and have them succeed                                                                                                     | document; real-phone install **AWAITING ASHU**                                     |
| R6  | (me) run a release-mode smoke suite on both platforms                                                                                                            | `.maestro/release/` results table                                                  |
| R7  | trust that the release has no camera permission, no network call, no secret, no logged record content                                                            | audit evidence per bullet                                                          |
| R8  | (me) see green CI on the pull request                                                                                                                            | local equivalent run shown; real run **AWAITING ASHU** (cannot push)               |
| C1  | scan a blood group on iOS and be asked before it replaces the stored one                                                                                         | iOS walk-through, Phase 7 record corrected                                         |
| C2  | export a 15–20-reading record and get a page with a header                                                                                                       | measurement on both platforms                                                      |
| C3  | see a column-separated medication duration rather than a blank                                                                                                   | parser test + walk-through, or recorded reason                                     |
| C4  | (me) not have CI red because of an Expo patch release                                                                                                            | T1                                                                                 |
| C5  | (me) not read stale or ambiguous docs, and not ship Expo template art                                                                                            | diff                                                                               |
| C6  | (me) trust a green test gate                                                                                                                                     | diagnosis of the worker crash                                                      |
| C7  | (me) see a `LICENSE` and a third-party notices file                                                                                                              | files + ADR                                                                        |

## 3. Evidence log

| Task | Commit        | What was run                                                                                                                                                                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T0   | `2af2cf4`     | `typecheck`, `lint`, `deps:check`, `format:check`, `npm test -- --ci`                                                                                                                                                                                  | pass; 98 suites, 863 tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| T1   | _this commit_ | `npx expo install --check`; `npx expo prebuild --no-install`; `pod install` (129 pods); `./gradlew :app:assembleDebug`; `xcodebuild -configuration Debug -sdk iphonesimulator`; both installed; `npx expo-doctor`; `npm run versions:check`; full gate | `expo` 58.1.1, `expo-file-system` 58.0.16, `expo-router` 58.0.34. **Doctor 20/20 checks passed.** `versions:check`: 28 packages match, exit 1 with `expo-file-system` temporarily rewritten to 58.0.15 (negative test, restored). Android debug BUILD SUCCESSFUL 3m31s; iOS Debug BUILD SUCCEEDED. Smoke on the rebuilt binaries: `records/create-manual` passed on both, `backup/create-backup` passed on both, `scan/handwriting-review` passed on Android. Gate re-run recorded in the report. |

**T1 notes.** CI no longer runs `expo-doctor` on pull requests; it runs `npm run versions:check`
(deterministic, offline) instead, and `expo-doctor` moved to a weekly `schedule`/`workflow_dispatch`
advisory job (ADR-081). The real CI run happens when the owner pushes — nothing here was observed on
GitHub Actions. Stale flow found during the scan smoke: `.maestro/scan/upload-and-review.yaml` taps
`lab-3page.pdf`, which `scripts/make-scan-fixture.mjs` no longer produces, so the flow fails at the
system file picker rather than in the app. Queued for T3.

| T2 | _this commit_ | `./gradlew :app:assembleRelease` (4 ABIs); `xcodebuild -configuration Release -sdk iphonesimulator`; `adb install -r`; `xcrun simctl install`; `aapt2 dump permissions` / `badging`; `apksigner verify --print-certs`; Maestro scan + backup flows on the release APK with Metro stopped; iOS onboarding/Home screenshots | Both release builds succeed and start with **no Metro and no dev UI**. **Two release-only defects found and fixed.** (1) R8 (`android.enableMinifyInReleaseBuilds=true` in the generated `gradle.properties`) stripped ML Kit's reflective registrars — logcat: `NoSuchMethodException: com.google.mlkit.vision.text.internal.TextRegistrar.<init>` — so **every scan on a release build reported "The text reader is not ready on this device yet"** while the debug build worked. Fixed with keep rules from `plugins/withMlKitKeepRules.js`; the Phase 7 scan flow then passed on the release APK with Metro killed. (2) The release manifest carried `SYSTEM_ALERT_WINDOW` (dev overlay); removed for the release variant only by `plugins/withReleaseManifest.js`. `INTERNET` was also removed and that **broke ML Kit model delivery** (same "not ready" screen with a working connection), so it stays — see ADR-082. `CAMERA`/`RECORD_AUDIO` absent from the APK (verified). Dev route `medicalhistory://dev/measure` on the release build shows "Measure handwriting / Not available in this build" (the `__DEV__` gate holds). |

**T2 notes (other findings).**

- The release app is **not debuggable**, so `adb run-as` no longer reads its database; evidence on
  release builds has to come from the app's own backup/export. Recorded in `docs/TESTING.md` (T14).
- The release APK is ~190 MB (four ABIs, `armeabi-v7a,arm64-v8a,x86,x86_64`); a single-ABI or AAB
  build would be far smaller. To be revisited in R2 with the size measured, not assumed.
- `.maestro/records/create-manual.yaml` starts with `openLink: ${EXPO_URL}`, so the dev flows cannot
  run against a release build; R6 needs `.maestro/release/` flows that only launch by app id.
- Installing the release APK over the dev build with the same debug key kept the emulator's data
  (Home still showed the existing person), which is the expected same-signature behaviour.
- The iOS simulator's app data was cleared by a dev flow's `clearState` before this was noticed; the
  pre-phase database was copied to `/tmp/mht-safety/` first and the device is restored at the end
  (recorded in the final report).
  | T3 | _this commit_ | rewrote the Phase 7 "where the session stopped" paragraph; renamed the ambiguous ADR-071 continuation heading; deleted `assets/expo.icon/` and `assets/images/favicon.png` after grepping for references (none); fixed the stale `lab-3page.pdf` tap in `.maestro/scan/upload-and-review.yaml`; ran `npm test -- --ci` four times | **C5** done: the Phase 7 file now states the truth (T0–T9 done, T10 the only unticked box, carried to Phase 8 as C2), the continuation heading reads `ADR-071 continuation — calibration on the real samples`, the Expo template art is gone and nothing referenced it, the stale flow step names a file the generator actually writes. **C6** done: cause is arithmetic (12 cores → 12 workers × RN preset + real SQLite), fix is `maxWorkers: '50%'` + `workerIdleMemoryLimit: '512MB'` (ADR-083); four consecutive runs: 98 suites / 863 tests passing, no worker restart. **C7**: MIT `LICENSE` added, decision and the open confirmation recorded (ADR-084); `THIRD_PARTY_NOTICES.md` belongs to P5 and is generated there. |

## 4. Traceability status

One row per deliverable. `TODO` means no evidence yet. Never `DONE` without the observation in
section 2 having actually been made.

| ID             | Status                                               | Evidence                                                                                                                       |
| -------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| P1             | TODO                                                 |                                                                                                                                |
| P2             | TODO                                                 |                                                                                                                                |
| P3             | TODO                                                 |                                                                                                                                |
| P4             | TODO                                                 |                                                                                                                                |
| P5             | TODO                                                 |                                                                                                                                |
| P6             | TODO                                                 |                                                                                                                                |
| P7             | TODO                                                 |                                                                                                                                |
| P8             | TODO                                                 |                                                                                                                                |
| P9             | TODO                                                 |                                                                                                                                |
| P10            | TODO                                                 |                                                                                                                                |
| P11            | TODO                                                 |                                                                                                                                |
| P12            | TODO                                                 |                                                                                                                                |
| R1             | TODO                                                 |                                                                                                                                |
| R2             | TODO                                                 |                                                                                                                                |
| R3             | TODO                                                 |                                                                                                                                |
| R4             | TODO                                                 |                                                                                                                                |
| R5             | TODO                                                 |                                                                                                                                |
| R6             | TODO                                                 |                                                                                                                                |
| R7             | TODO                                                 |                                                                                                                                |
| R8             | TODO                                                 |                                                                                                                                |
| C1             | TODO                                                 |                                                                                                                                |
| C2             | TODO                                                 |                                                                                                                                |
| C3             | TODO                                                 |                                                                                                                                |
| C4 (CI)        | DONE locally; real CI run AWAITING ASHU              | three patches upgraded, doctor 20/20, deterministic `versions:check` in CI, doctor moved to a scheduled advisory job (ADR-081) |
| C5             | DONE                                                 | stale paragraph rewritten, ADR-071 heading disambiguated, template art deleted, stale flow step fixed                          |
| C6             | DONE                                                 | 12-core arithmetic; `maxWorkers: '50%'` + 512 MB worker recycle (ADR-083); four clean runs                                     |
| C7             | PARTLY (LICENSE + decision done; notices file is P5) | MIT `LICENSE` added, ADR-084; `THIRD_PARTY_NOTICES.md` generated in T9                                                         |
| Sign-off (4.3) | TODO                                                 |                                                                                                                                |
