# Maestro end-to-end flows

Flows run against an installed **development build** with Metro already serving the project. Start
Metro first (`npx expo start --dev-client --port 8081`) and leave it running.

## Running a flow

Both devices can be attached, so `--device` is required. The Metro URL is passed in, because the iOS
simulator and the Android emulator reach the host differently:

```bash
# iOS simulator
maestro --device D65428AF-F679-40FB-817B-FCC564B975C6 test \
  --env EXPO_URL='medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081' \
  --env METRO_HOST='localhost:8081' \
  .maestro/records/create-manual.yaml

# Android emulator — 10.0.2.2 is the emulator's alias for the host loopback
maestro --device emulator-5554 test \
  --env EXPO_URL='medicalhistory://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081' \
  --env METRO_HOST='10.0.2.2:8081' \
  .maestro/records/create-manual.yaml
```

## What the flow covers

`records/create-manual.yaml` starts from a cleared app state (`clearState: true`) and proves the
Phase 1 acceptance path:

1. onboarding (name, date of birth, sex, height, weight) writes the person and settings rows;
2. Home shows the derived BMI (24.2 for 70 kg at 170 cm) and the snapshot card;
3. the centre "+" opens the add sheet, "Fill in manually" opens the record form;
4. saving opens the new record's detail screen;
5. detail and timeline both render the date as `DD/MM/YYYY` and **never** as `YYYY-MM-DD`.

The remaining form fields (doctor, facility, condition, repeaters, vitals) are covered by the
repository tests rather than the flow, to keep the end-to-end path stable on both platforms.

## Things that make a flow flaky here

- **The dev client's own screens.** A fresh install shows a launcher, then a one-time "Continue"
  intro, and on Android an in-app dev menu. Each dismissal is wrapped in a `runFlow: when:` block so
  it only runs when that screen is actually present.
- **Cold-start taps.** A tap that lands while the dev client's overlay is still fading out is
  swallowed, which looks exactly like "the text field ignores input". The flow waits for animations
  and taps the field twice.
- **Keyboard dismissal differs by platform.** `hideKeyboard` fails on iOS when the simulator has no
  software keyboard, and on Android it sends BACK — which navigates when no keyboard is up. The flow
  uses `hideKeyboard` on Android only and a tap on a static heading on iOS.
- **The footer moves while the keyboard hides.** Tapping straight after a dismissal uses stale
  coordinates, so the flow waits for the animation before tapping Next/Save.
- **Tapping by testID is not portable.** On Android the id is exposed on the label node, on iOS on the
  button wrapper, so buttons are tapped by their visible label.
- **`adb reverse` does not survive** every device restart; the Android flow avoids it by using
  `10.0.2.2`.

`dev/dismiss-intro.yaml` remains useful for dismissing the dev-client intro by hand.

## Profile and measurements (Phase 3)

`profile/record-updates-profile.yaml` proves the sheet and Undo; `profile/backdated-record.yaml`
proves that a backdated save does not touch the profile. Both start from `clearState: true` and
onboard, so the old → new values are always 70 kg → 72 kg (BMI 24.2 → 24.9) and the assertions can
be exact.

```bash
maestro --device D65428AF-F679-40FB-817B-FCC564B975C6 test \
  --env EXPO_URL='medicalhistory://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081' \
  --env METRO_HOST='localhost:8081' .maestro/profile/record-updates-profile.yaml
maestro --device emulator-5554 test \
  --env EXPO_URL='medicalhistory://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081' \
  --env METRO_HOST='10.0.2.2:8081' .maestro/profile/backdated-record.yaml
```

Traps specific to these flows:

- **A row's label is "value, source, date"** (`AppListRow` sets one accessibility label for the whole
  row), so a row assertion needs wildcards: `text: '.*From record.*'`, not `'From record'`.
- **The date field is one accessible node** whose label is `Date: DD/MM/YYYY`; its inner text is
  hidden, so `text: 'Date: 01/\d{2}/\d{4}'` is the assertion that works.
- **Rows sit below the fold.** Use `scrollUntilVisible` with `centerElement: true`; a row near the
  bottom of the screen is behind the floating tab bar and a centre tap would hit the **+**.
- **Banners are at the top of the screen**, so after acting on the history you must scroll **up**
  to assert on "Measurement added." / "Measurement deleted.".
- **The dev client's floating menu button covers the header's top-right corner** on iOS, which is why
  "Edit profile" lives in the body (ADR-046) and why nothing else should go in that corner.
- **The backdated flow taps day 1 of the current month**, which is "backdated" only when today is not
  the 1st. On the 1st, move the device date forward a day before running it.

## Attachments (Phase 2)

There is deliberately **no committed flow for the pickers yet**. Both system pickers are separate
apps, and on iOS 27 the photo picker presents but the dev client's floating menu button intercepts
Maestro's taps inside it, so a flow would be flaky and misleading. The pipeline underneath is
covered by Jest (`attachmentService.test.ts`, `fileStore.test.ts`, `fileSweeper.test.ts`).

The **document** picker is a different story: the scan flow below drives it on both platforms, and
the rules it learned (anchor the file-name pattern, keep the name short) apply to any flow that has
to hand the app a file.

What does work, and is worth reusing:

- **Android**: `adb shell input tap <x> <y>` on the picker's grid selects a photo; Maestro then
  taps `id: "add-photo-prescription"`. For the document picker, `adb push` alone is not enough —
  `adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/<file>`
  makes the file appear under "Recent files".
- **iOS**: `xcrun simctl addmedia booted <image>` fills the photo library. Files cannot be pushed
  into the Files app headlessly; use Simulator.app drag-and-drop when a GUI is available.
- Buttons are tapped **by visible label on iOS** and **by testID on Android** (see above); a testID
  tap on iOS lands on the wrapper and can appear to succeed without pressing anything.

## Export PDF (Phase 4)

`.maestro/export/export-pdf.yaml` walks Home → Export PDF → Generate and share → share sheet →
banner. It needs the expected count and the expected banner text as env vars:

```bash
maestro --device <id> test \
  --env COUNT_TEXT="120 records will be included" \
  --env DONE_TEXT="PDF ready — 120 records." \
  .maestro/export/export-pdf.yaml
```

Four traps, all found by running it:

- **A reload lands on Records, not Home.** The flow taps `tab-home` first, and taps `Back` first if a
  previous run left the export route on the stack.
- **The Export PDF button sits under the tab bar** until it is scrolled into the middle:
  `scrollUntilVisible` with `centerElement: true`, otherwise the tap lands on the Records tab.
- **Maestro's `text:` matcher is a full-string regex.** `"records will be included"` does not match
  `"120 records will be included"`. Pass the whole sentence, or use `.*`.
- **The share sheet has to settle before it can be dismissed.** Wait for a stable element
  (`Copy` on iOS, `Sharing 1 file` on Android) and for the animation, then tap the dimmed area (iOS)
  or press Back (Android). Tapping too early does nothing and the next assertion fails.

The generated file is in `cache/exports/` on both platforms; section 7c of `docs/TESTING.md` has the
commands to pull and inspect it.

## Backup and restore (Phase 5)

No flow exists yet (T10 is open). What _can_ be automated, once written: Home -> Back up -> the
summary counts -> Create backup -> the share sheet appears for `medical-history-backup-*.zip` ->
cancel it -> "Last backup created" on the screen.

What cannot: the system document picker. On iOS the modal belongs to the Files app and on Android to
DocumentsUI, so no element of the restore wizard is reachable to `tapOn` while it is open. The
restore path is therefore a manual step (docs/TESTING.md section 13).

## The Phase 5 flows

| Flow                                                   | Device  | What it proves                                                                                                                      |
| ------------------------------------------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `create-backup.yaml`                                   | both    | Home → Back up → the real counts → Create → the share sheet shows `medical-history-backup-*.zip` → cancel → "Last backup created …" |
| `create-backup-password.yaml`                          | both    | the same with a password typed into the field                                                                                       |
| `restore-backup-android.yaml`                          | Android | Restore → DocumentsUI/Downloads → preview → Replace → confirm → the summary                                                         |
| `restore-backup-ios.yaml`                              | iOS     | the same route through the Files picker — **blocked**: taps on a document cell do not select it (see below)                         |
| `restore-merge-android.yaml`                           | Android | Merge reports the added/skipped counts and does not duplicate                                                                       |
| `restore-reject.yaml`                                  | Android | a hostile archive is refused with a friendly message and no preview                                                                 |
| `restore-password.yaml` / `restore-password-open.yaml` | Android | an encrypted archive refuses no/wrong passwords and opens with the right one                                                        |
| `new-phone-android.yaml`                               | Android | after `pm clear`: onboarding → "I already have a backup" → restore → summary → Home                                                 |
| `search-after-restore.yaml`                            | both    | a mid-word search still matches after a restore (the FTS index was rebuilt)                                                         |

Run one with `maestro --device <id> test .maestro/backup/<flow>.yaml`, passing the `--env` values in
the header comment.

### The iOS document picker cannot be driven

The Files picker is a separate process. Maestro reads its hierarchy and can tap its chrome (Cancel
works), but tapping a document — by element, double tap, or computed coordinates — never selects it,
so every restore flow stops at that step on iOS. Use a device by hand for the iOS restore checks.

## Scan and handwriting (Phase 6/7)

The two scan flows are different from the ones above: they need a document, and the document has to
be synthetic. `scripts/make-scan-fixture.mjs` writes two single-page PDFs (an invented laboratory and
an invented prescription, both labelled "test fixture") so the flows run from a clean clone:

```bash
node scripts/make-scan-fixture.mjs --out .maestro/fixtures
adb push .maestro/fixtures/lab-fixture.pdf /sdcard/Download/          # Android
# iOS: drag the same file into the simulator and save it to "On My iPhone"
# (the simulator's Files storage is a directory under the device's AppGroup container)
```

| Flow                           | Device                                            | What it proves                                                                                                                                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scan/upload-and-review.yaml`  | both                                              | pick a PDF, review the prefill, the gate appears, "Review" saves nothing, "Save anyway" lands on the record detail                                                                                                                                                                                                  |
| `scan/handwriting-review.yaml` | both                                              | the Handwritten switch raises the strong banner (both actions, it survives View original), the gate appears with its own wording, a scrim tap dismisses it and saves nothing, a removed reading drops its chip, and Back asks before discarding one way and discards the other                                      |
| `scan/no-model.yaml`           | Android on an image with no Play Store or network | a fresh install whose ML Kit text model was never downloaded says **"The text reader is not ready on this device yet. Connect to the internet once, then try again."**, opens no form and saves nothing (T8/A6, ADR-080). Run it on a second AVD: `maestro --device emulator-5556 test .maestro/scan/no-model.yaml` |

`handwriting-review.yaml` uses the **switch** to raise the warning rather than a handwritten photo:
the document stays regenerable, and a real handwritten page never enters the repository. The
detector's own accuracy is measured in `handwriting.test.ts` and ADR-071.

Traps these two cost real time:

- **`text:` matches accessibility labels as well as text, and first match wins.** Android's
  DocumentsUI grid puts a `Preview the file lab-fixture.pdf` badge above the file name, so a pattern
  like `.*lab-fixture.*` taps the **badge** and opens a PDF viewer instead of handing the file back.
  Anchor the pattern to the name (`^${DOC}.*`) — the viewer looks exactly like a slow scan.
- **Keep the file name short.** A long name is truncated with an ellipsis in Android's grid, and the
  ellipsis does not match the pattern.
- **iOS's Files picker shows the name without its extension**, so the pattern has to tolerate both
  forms; the same flow uses the stem.
- **A tap at `50%,6%` never dismisses a dialog on iOS** — that is the status bar, which iOS eats.
  Use a point below it and above the dialog (`50%,20%`).
- **The dev client's floating menu button sits over the top-right corner** and swallows taps there.
