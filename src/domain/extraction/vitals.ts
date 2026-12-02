/**
 * Vitals printed on a prescription or a report header (ADR-070).
 *
 * Phase 6 recorded these as unbuildable because the contract had no vitals field, so a blood pressure
 * written at the top of a prescription never reached the profile. A prescription is exactly where a
 * doctor writes `BP 130/80` and `Wt 70 kg`, and the record form already has fields for both, so the
 * scan should fill them.
 *
 * Only values the document states plainly are read, and each one goes through the same confidence gate
 * as every other field: below the engine's gate the value is absent, never guessed. Temperature and
 * SpO2 are deliberately **not** read — the record form has no field for them, and a value that is
 * parsed but cannot be shown is worse than one that is not parsed.
 */
import { fieldFrom } from './fields';
import { meanConfidence } from './thresholds';
import type { ExtractedVitals, OcrEngineId, OcrLine } from './types';

/** Plausible adult/child ranges; anything outside is a misread rather than a vital sign. */
const RANGES = {
  weightKg: [1, 400] as const,
  heightCm: [30, 250] as const,
  systolic: [50, 300] as const,
  diastolic: [20, 200] as const,
  pulse: [20, 250] as const,
};

const BP_LABEL = /\b(?:bp|blood\s*pressure)\b/i;
const BP_VALUES = /(\d{2,3})\s*\/\s*(\d{2,3})/;
/** An unlabelled `130/80` is only a blood pressure when the document says mmHg. */
const BP_BARE = /(\d{2,3})\s*\/\s*(\d{2,3})\s*(?:mm\s*hg)\b/i;
/**
 * A weight, but **not** the birth weight.
 *
 * `Vitals: Birth-Weight: 2.89 Kg, Weight: 6.75 Kg` is what a paediatric visit prints, and `\bweight\b`
 * matches inside `Birth-Weight` (a hyphen is a word boundary). The owner's scan filled the form with the
 * birth weight while the current weight sat on the same line. The optional prefix is captured so the
 * whole match — number and unit — can be skipped, not just its label.
 */
const WEIGHT =
  /\b(birth[\s-]*)?(?:wt|weight)\b\.?\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*(kg|kgs|lb|lbs)\b/i;
const HEIGHT = /\b(?:ht|height)\b\.?\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\s*(cms?|m)\b/i;
const PULSE = /\b(?:pulse|pr|hr|heart\s*rate)\b\.?\s*[:=]?\s*(\d{2,3})\s*(?:\/\s*min|bpm)?/i;

/**
 * The first weight on a line that is **not** a birth weight.
 *
 * A paediatric vitals line prints both (`Birth-Weight: 2.89 Kg, Weight: 6.75 Kg`), so a match carrying
 * the `birth` prefix is skipped whole and the search continues after it.
 */
function findWeight(text: string): RegExpExecArray | null {
  let from = 0;
  for (;;) {
    const match = WEIGHT.exec(text.slice(from));
    if (!match) return null;
    if (!match[1]) return match;
    from += match.index + match[0].length;
  }
}

const KG_PER_LB = 0.45359237;

function inRange(value: number, [low, high]: readonly [number, number]): boolean {
  return value >= low && value <= high;
}

function numberFrom(match: RegExpExecArray | null, group = 1): number | null {
  const raw = match?.[group];
  if (raw === undefined) return null;
  const value = Number(raw.replace(',', '.'));
  return Number.isFinite(value) ? value : null;
}

/**
 * The vitals a document states, or `null` when it states none.
 *
 * Each field carries the confidence of the line it was read from, so a doubtful `BP 130/80` arrives
 * with a Check chip and a doubtful value below the gate arrives not at all.
 */
export function parseVitals(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
): ExtractedVitals | null {
  const vitals: {
    weightKg: ExtractedVitals['weightKg'];
    heightCm: ExtractedVitals['heightCm'];
    systolic: ExtractedVitals['systolic'];
    diastolic: ExtractedVitals['diastolic'];
    pulse: ExtractedVitals['pulse'];
  } = { weightKg: null, heightCm: null, systolic: null, diastolic: null, pulse: null };

  for (const line of lines) {
    const confidence = line.confidence;

    if (vitals.systolic === null || vitals.diastolic === null) {
      const labelled = BP_LABEL.test(line.text) ? BP_VALUES.exec(line.text) : null;
      const bp = labelled ?? BP_BARE.exec(line.text);
      if (bp) {
        const systolic = numberFrom(bp, 1);
        const diastolic = numberFrom(bp, 2);
        if (
          systolic !== null &&
          diastolic !== null &&
          inRange(systolic, RANGES.systolic) &&
          inRange(diastolic, RANGES.diastolic)
        ) {
          const measured = meanConfidence([line]) ?? confidence;
          vitals.systolic ??= fieldFrom(systolic, measured, engine);
          vitals.diastolic ??= fieldFrom(diastolic, measured, engine);
        }
      }
    }

    if (vitals.weightKg === null) {
      const weight = findWeight(line.text);
      const value = numberFrom(weight, 2);
      const unit = weight?.[3]?.toLowerCase();
      if (value !== null && unit) {
        const kg = unit.startsWith('l') ? Math.round(value * KG_PER_LB * 10) / 10 : value;
        const rounded = kg;
        if (inRange(rounded, RANGES.weightKg)) {
          vitals.weightKg = fieldFrom(rounded, meanConfidence([line]) ?? confidence, engine);
        }
      }
    }

    if (vitals.heightCm === null) {
      const height = HEIGHT.exec(line.text);
      const value = numberFrom(height);
      const unit = height?.[2]?.toLowerCase();
      if (value !== null && unit) {
        const cm = unit === 'm' ? value * 100 : value;
        const rounded = Math.round(cm * 10) / 10;
        if (inRange(rounded, RANGES.heightCm)) {
          vitals.heightCm = fieldFrom(rounded, meanConfidence([line]) ?? confidence, engine);
        }
      }
    }

    if (vitals.pulse === null) {
      const pulse = numberFrom(PULSE.exec(line.text));
      if (pulse !== null && inRange(pulse, RANGES.pulse)) {
        vitals.pulse = fieldFrom(pulse, meanConfidence([line]) ?? confidence, engine);
      }
    }
  }

  const found =
    vitals.weightKg !== null ||
    vitals.heightCm !== null ||
    vitals.systolic !== null ||
    vitals.diastolic !== null ||
    vitals.pulse !== null;
  return found ? vitals : null;
}
