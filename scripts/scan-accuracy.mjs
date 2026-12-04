#!/usr/bin/env node
/**
 * Turns `/dev/measure` reports into the accuracy and timing numbers Phase 7 asks for (T8, A6).
 *
 *   node scripts/scan-accuracy.mjs \
 *     --answers private-samples/answers.json \
 *     --reports /tmp/measure
 *
 * `--reports` is a directory of `report-<engine>.json` files pulled off the devices; `--answers` is
 * the ground truth transcribed from the samples' own label sheet, which lives in the git-ignored
 * `private-samples/`. Neither input is committed, and nothing this script prints names a medicine,
 * a patient, a doctor or a value: the output is **counts and medians only**, because this output is
 * what gets pasted into `docs/DECISIONS.md`.
 *
 * What it scores, and why each pair exists:
 *
 * - **names, read as vs after correction** — the literal token the engine produced (`readAs`) against
 *   the formulary-corrected name (`name`). That is the "before/after D4–D6" comparison: the same OCR,
 *   with and without the matcher.
 * - **names, top 3** — is the right drug anywhere in what the review screen offers (the corrected name
 *   or one of its candidates)? That is the number that matters for the "choose the right name" chips.
 * - **doses and frequencies** on printed pages only. Several handwritten doses are marked
 *   undecipherable in the label sheet itself, so scoring them would be inventing truth.
 * - **timings** — OCR per page, PDF rasterising per page, parsing per file, engine prep, as medians (a
 *   mean is dragged by one slow page).
 * - **line confidence on printed pages** — the evidence behind the confidence gate: how many printed
 *   lines fall below the 0.70 the gate trusts.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Form words and strengths are noise when comparing a drug name to the label sheet. */
const NOISE =
  /\b(?:tab|tabs|t|cap|caps|capsule|syp|syrup|susp|suspension|drops?|inj|injection|oint|ointment|gel|lotion|sachet|spray|nasal|liq|liquid|sol|solution|syr|elixir|tablet|tablets|respules?|powder|suppositor(?:y|ies)|cream)\b/gi;

/**
 * `CROCIN DROPS`, `TAB. Augmentin`, `ONDEM 2MG/5ML SYRUP` and `Calshine - P Drops` all have to collapse
 * to a stem that compares equal to the label sheet's own wording.
 */
function stem(name) {
  return String(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(NOISE, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:mg|mcg|ml|gm|g|iu|%)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameDrug(left, right) {
  if (!left || !right) return false;
  if (left === right) return true;
  // A stem that is a prefix of the other still names the same drug (`pan` / `pan d`).
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  return short.length >= 3 && long.startsWith(short);
}

/** The first number a dose string carries, or null. */
function doseNumber(text) {
  const match = String(text ?? '').match(/\d+(?:[.,]\d+)?/);
  if (!match) return null;
  return Number(match[0].replace(',', '.'));
}

/** A normalised frequency, as administrations per day; `null` means "as required". */
function perDay(text) {
  if (!text) return null;
  const lowered = String(text).toLowerCase();
  if (/as needed|as required|if required|sos|prn/.test(lowered)) return null;
  if (/four times|4 times|qid|qds/.test(lowered)) return 4;
  if (/three times|3 times|tds|tid/.test(lowered)) return 3;
  if (/every 6 hours|q6h/.test(lowered)) return 4;
  if (/every 8 hours|q8h/.test(lowered)) return 3;
  if (/every 12 hours|q12h|twice/.test(lowered)) return 2;
  const slots = ['morning', 'afternoon', 'evening', 'night'].filter((slot) =>
    lowered.includes(slot),
  ).length;
  if (slots > 1) return slots;
  if (slots === 1) return 1;
  if (/once/.test(lowered)) return 1;
  return null;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function pct(part, whole) {
  if (whole === 0) return 'n/a';
  return `${part}/${whole} (${Math.round((part / whole) * 100)}%)`;
}

const args = process.argv.slice(2);
const argOf = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index === -1 ? fallback : args[index + 1];
};

const answers = JSON.parse(
  readFileSync(argOf('--answers', 'private-samples/answers.json'), 'utf8'),
);
const reportsDir = argOf('--reports', '.');
const reportFiles = readdirSync(reportsDir).filter((name) => /^report-.*\.json$/.test(name));

if (reportFiles.length === 0) {
  process.stderr.write(`No report-*.json in ${reportsDir}\n`);
  process.exit(1);
}

for (const reportFile of reportFiles) {
  const report = JSON.parse(readFileSync(join(reportsDir, reportFile), 'utf8'));
  const rows = report.rows ?? [];

  let expectedTotal = 0;
  let readAsExact = 0;
  let nameExact = 0;
  let topThree = 0;
  let doseScored = 0;
  let doseCorrect = 0;
  let freqScored = 0;
  let freqCorrect = 0;
  let extras = 0;
  let corrected = 0;
  let correctedRight = 0;
  /** The printed-page table on its own, because a handwritten page is a different problem. */
  const printed = { expected: 0, readAs: 0, name: 0, topThree: 0, doses: 0, dosesRight: 0 };
  const handwritten = { expected: 0, readAs: 0, name: 0, topThree: 0 };
  const ocrPerPage = [];
  const rasterPerPage = [];
  const parseTimes = [];
  const printedConfidence = [];
  let printedBelowGate = 0;
  let printedLines = 0;
  let prepareMs = null;

  for (const row of rows) {
    prepareMs ??= row.prepareMs ?? null;
    const truth = answers.files?.[row.file];
    if (!truth) continue;
    if (row.pages > 0) ocrPerPage.push(row.recognizeMs / row.pages);
    if (row.pages > 0 && row.rasterizeMs) rasterPerPage.push(row.rasterizeMs / row.pages);
    parseTimes.push(row.parseMs);
    if (truth.label === 'printed' && row.lineConfidenceMean !== null) {
      printedConfidence.push(row.lineConfidenceMean);
      printedBelowGate += row.linesBelowGate ?? 0;
      printedLines += row.lines ?? 0;
    }

    const used = new Set();
    for (const medication of row.medications ?? []) {
      // Every row the matcher actually changed, right or wrong: that is the 0.92/0.08 rule's
      // real-world precision, which no unit test can tell you.
      if (stem(medication.name ?? '') !== stem(medication.readAs ?? '')) {
        corrected += 1;
        const expectedHere = truth.medicines.map((item) => stem(item.name));
        if (expectedHere.some((candidate) => sameDrug(stem(medication.name ?? ''), candidate))) {
          correctedRight += 1;
        }
      }
    }
    for (const expected of truth.medicines) {
      expectedTotal += 1;
      const bucket = truth.label === 'printed' ? printed : handwritten;
      bucket.expected += 1;
      const expectedStem = stem(expected.name);
      const index = (row.medications ?? []).findIndex(
        (parsed, position) =>
          !used.has(position) &&
          (sameDrug(stem(parsed.name ?? ''), expectedStem) ||
            sameDrug(stem(parsed.readAs ?? ''), expectedStem)),
      );
      if (index === -1) continue;
      used.add(index);
      const parsed = row.medications[index];
      if (sameDrug(stem(parsed.readAs ?? ''), expectedStem)) {
        readAsExact += 1;
        bucket.readAs += 1;
      }
      if (sameDrug(stem(parsed.name ?? ''), expectedStem)) {
        nameExact += 1;
        bucket.name += 1;
      }
      const offered = [parsed.name ?? '', ...(parsed.candidates ?? [])].map(stem);
      if (offered.some((candidate) => sameDrug(candidate, expectedStem))) {
        topThree += 1;
        bucket.topThree += 1;
      }

      if (expected.dose !== null) {
        doseScored += 1;
        const got = doseNumber(parsed.dose);
        const right = got !== null && Math.abs(got - expected.dose) < 0.001;
        if (right) doseCorrect += 1;
        if (truth.label === 'printed') {
          printed.doses += 1;
          if (right) printed.dosesRight += 1;
        }
      }
      if (truth.label === 'printed') {
        freqScored += 1;
        if (perDay(parsed.frequency) === expected.perDay) freqCorrect += 1;
      }
    }
    extras += (row.medications ?? []).length - used.size;
  }

  const ms = (value) => (value === null ? 'n/a' : Math.round(value));
  process.stdout.write(
    [
      `engine: ${report.engine}  (${rows.length} files)`,
      `medicine rows in the label sheet: ${expectedTotal}`,
      `names, as read (before the formulary): ${pct(readAsExact, expectedTotal)}`,
      `names, after correction (after):       ${pct(nameExact, expectedTotal)}`,
      `names, anywhere in the top 3 offered:  ${pct(topThree, expectedTotal)}`,
      `doses (printed pages only):            ${pct(doseCorrect, doseScored)}`,
      `frequencies (printed pages only):      ${pct(freqCorrect, freqScored)}`,
      `rows the parser produced that nobody prescribed: ${extras}`,
      `names the matcher changed, and how many it got right: ${corrected} → ${correctedRight}`,
      `printed pages only: names as read ${pct(printed.readAs, printed.expected)} · after ` +
        `correction ${pct(printed.name, printed.expected)} · top 3 ${pct(printed.topThree, printed.expected)}` +
        ` · doses ${pct(printed.dosesRight, printed.doses)}`,
      `handwritten pages only: names as read ${pct(handwritten.readAs, handwritten.expected)} · after ` +
        `correction ${pct(handwritten.name, handwritten.expected)} · top 3 ` +
        `${pct(handwritten.topThree, handwritten.expected)}`,
      `timing (medians): prep ${prepareMs ?? 'n/a'} ms · OCR ${ms(median(ocrPerPage))} ms/page · ` +
        `PDF rasterising ${ms(median(rasterPerPage))} ms/page · parse ${ms(median(parseTimes))} ms/file`,
      `printed pages: median mean-line-confidence ${median(printedConfidence) ?? 'n/a'} · ` +
        `lines below the 0.70 gate ${pct(printedBelowGate, printedLines)}`,
      '',
    ].join('\n'),
  );
}
