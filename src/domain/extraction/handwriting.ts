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

/** Above this, the document is called handwritten. Deliberately low: over-warning is the design. */
export const HANDWRITING_THRESHOLD = 0.5;
/** Below this hit rate the page does not read like language, which is the strongest single signal. */
export const LOW_HIT_RATE = 0.55;
/** Most of the words known is what clears a printed prescription of the fallback. */
export const HIGH_HIT_RATE = 0.75;
/** Irregularity at or above this is handwriting-like line spacing. */
export const IRREGULAR_LINES = 0.25;
/** ML Kit confidence below this is weak extra evidence. */
export const LOW_CONFIDENCE = 0.7;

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
 * How unevenly the lines sit on the page: the coefficient of variation of their heights.
 *
 * Uses the engine's boxes, which both engines provide. A page with fewer than four boxes is not
 * measured — three lines say nothing about a baseline.
 */
export function lineIrregularity(lines: readonly OcrLine[]): number | null {
  const heights = lines.map((line) => line.bounds?.height ?? 0).filter((height) => height > 0);
  if (heights.length < 4) return null;
  const mean = heights.reduce((total, height) => total + height, 0) / heights.length;
  if (mean <= 0) return null;
  const variance =
    heights.reduce((total, height) => total + (height - mean) ** 2, 0) / heights.length;
  return Math.min(1, Math.sqrt(variance) / mean);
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

  // 1. The dictionary signal: how far the page falls short of reading like language.
  let score = 0;
  if (rate !== null && examined >= 5 && rate < LOW_HIT_RATE) {
    score += Math.min(0.7, ((LOW_HIT_RATE - rate) / LOW_HIT_RATE) * 0.7);
    reasons.push('dictionary');
  }

  // 2. Line irregularity.
  if (irregularity !== null && irregularity >= IRREGULAR_LINES) {
    score += 0.25;
    reasons.push('irregularity');
  }

  // 3. Confidence is evidence on Android only (ADR-016).
  if (engine === 'ml-kit' && confidence !== null && confidence < LOW_CONFIDENCE) {
    score += 0.15;
    reasons.push('confidence');
  }

  let likely = score >= HANDWRITING_THRESHOLD;

  // 4. The prescription fallback: a printed prescription has to earn its way out of the warning.
  if (kind === 'prescription') {
    const knownEnough = rate !== null && rate >= HIGH_HIT_RATE;
    const regularEnough = irregularity === null || irregularity < IRREGULAR_LINES;
    const confidentEnough =
      engine !== 'ml-kit' || confidence === null || confidence >= LOW_CONFIDENCE;
    const printed = knownEnough && regularEnough && confidentEnough;
    if (!printed && !likely) {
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
