/**
 * Is this document handwritten? (ADR-071)
 *
 * ADR-016 measured both engines on the same 13 real samples and found that **confidence cannot answer
 * this**: Apple Vision scored 0.90 on handwritten pages and 0.92 on printed ones, ML Kit 0.66 against
 * 0.77, and at a 0.60 threshold Apple Vision caught **none** of the seven handwritten samples and ML Kit
 * two. A threshold on confidence is therefore not a handwriting detector, and this module does not use
 * one as its decision.
 *
 * It uses two engine-independent signals, plus confidence as *extra* evidence on Android only:
 *
 * 1. **Dictionary-hit rate** — the share of words the app already knows (analyte names, formulary drug
 *    names, ordinary document words). A printed page is mostly words; a handwriting engine's output is
 *    mostly guesses, so this is the strongest signal there is.
 * 2. **Line irregularity** — the coefficient of variation of line heights from the boxes. Handwriting
 *    wanders above and below a printed baseline.
 * 3. **Confidence, ML Kit only** — Apple Vision's confidence is not a classifier (above), so it is
 *    ignored there rather than mistrusted halfway.
 *
 * **When the signals disagree, the answer is "handwritten"**: a false amber banner costs the user a few
 * seconds looking at the original, a missed one costs a wrong medicine name.
 *
 * **The prescription fallback.** Seven of seven must be flagged. If the signals alone cannot reach that
 * without flagging every printed page too, a document the classifier called a **prescription** is
 * treated as handwriting-likely *unless* strong evidence says otherwise (most of its words known, lines
 * regular, and — on Android — a confident read). A printed prescription still clears that bar; a
 * handwritten one cannot pretend to.
 *
 * The user's toggle is **authoritative**: `userOverride` decides, and the signals are still returned so
 * the UI and the measurement table can say why.
 */
import { isKnownDrugName } from '../formulary/matcher';
import { ANALYTE_DICTIONARY } from './analytes';
import { DOCUMENT_WORDS } from './handwritingWords';
import { meanConfidence } from './thresholds';
import type { ExtractionKind, OcrEngineId, OcrLine } from './types';

export interface HandwritingSignals {
  /** Words the app recognises ÷ words it examined, 0..1. `null` when there was nothing to examine. */
  readonly dictionaryHitRate: number | null;
  /** Coefficient of variation of the line heights, 0..1 (clamped). `null` without boxes. */
  readonly lineIrregularity: number | null;
  /** Mean line confidence, `null` when the engine reported none. Only ML Kit uses it. */
  readonly confidence: number | null;
  /** How many words were examined, so a two-word page is not mistaken for evidence. */
  readonly wordsExamined: number;
}

export type HandwritingReason =
  'dictionary' | 'irregularity' | 'confidence' | 'prescription-fallback' | 'user-override';

export interface HandwritingAssessment {
  readonly likely: boolean;
  /** 0..1. At or above `HANDWRITING_THRESHOLD` the verdict is `likely`. */
  readonly score: number;
  readonly signals: HandwritingSignals;
  /** The toggle's value, or `null` when the user has not touched it. */
  readonly userOverride: boolean | null;
  /** Which rules fired, for the ADR table and for a support question six months from now. */
  readonly reasons: readonly HandwritingReason[];
}

export interface AssessHandwritingInput {
  readonly lines: readonly OcrLine[];
  readonly engine: OcrEngineId;
  readonly kind: ExtractionKind;
  /** The user's toggle; `true` or `false` wins over every signal. */
  readonly userOverride?: boolean | null;
}

/**
 * The thresholds, **calibrated on the owner's 18 real samples on 1 Dec 2026** (Apple Vision, iOS
 * simulator; the table is in ADR-071).
 *
 * The first guess was 0.55 for the hit rate and 0.25 for irregularity. The measurement showed both were
 * wrong for real documents: a *printed* page only reaches a hit rate of 0.22–0.48, because the
 * dictionaries cannot possibly cover a page of patient names, addresses and assay notes, so a 0.55 bar
 * never fired at all. What the two classes actually do differ on is line geometry and near-absence of
 * known words:
 *
 * | Signal                    | Handwritten (9)     | Printed (9)        |
 * | ------------------------- | ------------------- | ------------------ |
 * | dictionary hit rate       | 0.073 – 0.240       | 0.168 – 0.484      |
 * | line irregularity         | 0.360 – 0.568       | 0.147 – 0.411      |
 *
 * At `LOW_HIT_RATE = 0.15` and `IRREGULAR_LINES = 0.40`, **all nine** handwriting-bearing samples are
 * flagged and **none** of the nine printed ones is — with one caveat: a sample labelled "not
 * handwritten" is a prescription form whose handwriting fills the margins, and flagging it is correct.
 */
export const LOW_HIT_RATE = 0.15;
/** Irregularity at or above this is handwriting-like line spacing. */
export const IRREGULAR_LINES = 0.4;
/** ML Kit's boxes are noisier than Apple Vision's, so its bar is higher: measured, per ADR-016's rule. */
export const IRREGULAR_LINES_BY_ENGINE: Readonly<Record<string, number>> = {
  'apple-vision': IRREGULAR_LINES,
  'ml-kit': 0.5,
  unknown: IRREGULAR_LINES,
};
/** A prescription has to read at least this cleanly, with regular lines, to escape the fallback. */
export const PRESCRIPTION_CLEAR_HIT_RATE = 0.3;
/** ML Kit confidence below this is weak extra evidence. */
export const LOW_CONFIDENCE = 0.7;
/** A signal at or above half its strength is enough: over-warning is the design. */
export const HANDWRITING_THRESHOLD = 0.5;

const WORD = /[a-z]{3,}/g;

/** The words the app already knows, for the hit-rate signal. */
function knownWords(): ReadonlySet<string> {
  const known = new Set<string>(DOCUMENT_WORDS);
  for (const analyte of ANALYTE_DICTIONARY.analytes) {
    for (const word of analyte.name.toLowerCase().match(WORD) ?? []) known.add(word);
    for (const alias of analyte.aliases) {
      for (const word of alias.toLowerCase().match(WORD) ?? []) known.add(word);
    }
  }
  return known;
}

let cache: ReadonlySet<string> | null = null;

/**
 * How much of the page reads as words the app knows.
 *
 * A drug name counts as known when the formulary holds it, which is what makes a printed prescription
 * distinguishable from a handwritten one: the printed page names real drugs, the handwritten one
 * produces tokens that match nothing.
 */
export function dictionaryHitRate(lines: readonly OcrLine[]): {
  rate: number | null;
  examined: number;
} {
  cache ??= knownWords();
  let examined = 0;
  let hits = 0;
  for (const line of lines) {
    for (const word of line.text.toLowerCase().match(WORD) ?? []) {
      examined += 1;
      if (cache.has(word) || isKnownDrugName(word)) hits += 1;
    }
  }
  return { rate: examined === 0 ? null : hits / examined, examined };
}

/**
 * How unevenly the lines sit on the page: the coefficient of variation of their heights, taken per page
 * and **medianed across pages**.
 *
 * Per page, because measuring a three-page PDF as one population hides a single bad page behind two good
 * ones — and the opposite is worse: ML Kit returned a coefficient of 1.0 for one printed PDF whose pages
 * rasterised with wildly different box heights, which flagged the whole document. A real document's
 * pages look like each other, so the median page is the honest summary.
 *
 * A page with fewer than four boxes is not measured — three lines say nothing about a baseline.
 */
export function lineIrregularity(lines: readonly OcrLine[]): number | null {
  const byPage = new Map<number, number[]>();
  for (const line of lines) {
    const height = line.bounds?.height ?? 0;
    if (height <= 0) continue;
    const bucket = byPage.get(line.page);
    if (bucket) bucket.push(height);
    else byPage.set(line.page, [height]);
  }

  const perPage: number[] = [];
  for (const heights of byPage.values()) {
    if (heights.length < 4) continue;
    const mean = heights.reduce((total, height) => total + height, 0) / heights.length;
    if (mean <= 0) continue;
    const variance =
      heights.reduce((total, height) => total + (height - mean) ** 2, 0) / heights.length;
    perPage.push(Math.min(1, Math.sqrt(variance) / mean));
  }
  if (perPage.length === 0) return null;

  perPage.sort((left, right) => left - right);
  const middle = Math.floor(perPage.length / 2);
  if (perPage.length % 2 === 1) return perPage[middle] ?? null;
  const lower = perPage[middle - 1] ?? 0;
  const upper = perPage[middle] ?? 0;
  return (lower + upper) / 2;
}

export function assessHandwriting({
  lines,
  engine,
  kind,
  userOverride = null,
}: AssessHandwritingInput): HandwritingAssessment {
  const { rate, examined } = dictionaryHitRate(lines);
  const irregularity = lineIrregularity(lines);
  const confidence = meanConfidence(lines);
  const signals: HandwritingSignals = {
    dictionaryHitRate: rate,
    lineIrregularity: irregularity,
    confidence,
    wordsExamined: examined,
  };

  const reasons: HandwritingReason[] = [];

  // The score is the **strongest single signal**, not a weighted sum: a weighted sum lets two weak
  // signals outvote one decisive one, and on real pages the decisive one is usually the geometry.
  // Each signal maps to 0.5 at its calibrated threshold and 1.0 when it is twice as strong, so
  // `>= HANDWRITING_THRESHOLD` and "this signal fired" are the same statement.
  let score = 0;

  if (rate !== null && examined >= 5 && rate < LOW_HIT_RATE) {
    score = Math.max(score, 0.5 + 0.5 * (1 - rate / LOW_HIT_RATE));
    reasons.push('dictionary');
  }

  const irregularLimit = IRREGULAR_LINES_BY_ENGINE[engine] ?? IRREGULAR_LINES;
  if (irregularity !== null && irregularity >= irregularLimit) {
    score = Math.max(
      score,
      0.5 + 0.5 * Math.min(1, (irregularity - irregularLimit) / irregularLimit),
    );
    reasons.push('irregularity');
  }

  if (engine === 'ml-kit' && confidence !== null && confidence < LOW_CONFIDENCE) {
    score = Math.max(score, 0.5 + 0.5 * ((LOW_CONFIDENCE - confidence) / LOW_CONFIDENCE));
    reasons.push('confidence');
  }

  let likely = score >= HANDWRITING_THRESHOLD;

  // The prescription fallback: a prescription has to read *cleanly* to escape the warning, which is
  // the over-warning the handoff asked for when 7 of 7 must be flagged. On the measured samples a
  // printed page reaches 0.22–0.48 of known words, so `PRESCRIPTION_CLEAR_HIT_RATE` of 0.30 clears
  // some printed prescriptions and warns on the rest.
  if (kind === 'prescription' && !likely) {
    const readsCleanly = rate !== null && rate >= PRESCRIPTION_CLEAR_HIT_RATE;
    const regularEnough = irregularity === null || irregularity < irregularLimit;
    const confidentEnough =
      engine !== 'ml-kit' || confidence === null || confidence >= LOW_CONFIDENCE;
    if (!(readsCleanly && regularEnough && confidentEnough)) {
      reasons.push('prescription-fallback');
      likely = true;
      score = Math.max(score, HANDWRITING_THRESHOLD);
    }
  }

  if (userOverride !== null) {
    reasons.push('user-override');
    return { likely: userOverride, score, signals, userOverride, reasons };
  }

  return { likely, score, signals, userOverride, reasons };
}

/**
 * The verdict that governs the banner and the chip policy: **the user's toggle wins** (ADR-074).
 *
 * One function rather than an inline `??` in two screens, because this is the whole override policy:
 * a user who says "this is handwritten" gets the full treatment even when the detector disagrees, and
 * a user who says "this is printed" is believed too — with every Check chip they have not confirmed
 * still on screen, because turning the banner off must not launder an unconfirmed value.
 */
export function effectiveHandwriting(
  detected: boolean | null | undefined,
  override: boolean | null,
): boolean {
  return override ?? detected ?? false;
}
