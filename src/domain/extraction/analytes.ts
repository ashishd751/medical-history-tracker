/**
 * The analyte dictionary and the small amount of text arithmetic the lab parser needs (ADR-063).
 *
 * The bundled asset carries **names, canonical units and synonyms only**. It deliberately ships no
 * reference ranges: a normal range differs per laboratory, sex and age, so a flag is derived from the
 * range printed on the document; with no range the flag stays `unknown` rather than inventing one.
 */
import analytesJson from '../../../assets/analytes/analytes.json';
import type { ReadingFlag } from '../vocabulary';

export interface Analyte {
  readonly id: string;
  readonly name: string;
  /** Canonical unit for storage; a printed unit is converted when a known factor exists. */
  readonly unit: string;
  readonly aliases: readonly string[];
}

export interface AnalyteDictionary {
  readonly version: number;
  readonly analytes: readonly Analyte[];
}

export const ANALYTE_DICTIONARY: AnalyteDictionary = analytesJson;

/**
 * Lower-cases and flattens a line into the form the matcher and the number parser expect.
 *
 * Decimals and hyphens survive (`13.5`, `non-hdl`, `13.0 - 17.0`); `:` `,` `(` `)` `|` and the
 * various dashes become spaces, so `HbA1c : 5.4 % (4.0-5.6)` and `HBA1C 5.4% 4.0–5.6` agree.
 */
export function normalizeOcrLine(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[–—−]/g, '-')
      // A comma between digits is a thousands separator ("240,000.00") and must survive; any other
      // comma is punctuation (and a space keeps the words apart).
      .replace(/,(?!\d)/g, ' ')
      .replace(/[^a-z0-9µ%^/.,<>\- ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export interface LabelMatch {
  readonly analyte: Analyte;
  readonly alias: string;
  /** Index in the normalised line. */
  readonly index: number;
  readonly length: number;
}

function isBoundary(text: string, index: number): boolean {
  return index < 0 || index >= text.length || text[index] === ' ';
}

/**
 * Every place an analyte label starts in a normalised line, longest alias first.
 *
 * The boundary test is why `alt` does not match inside `salt` and `t3` does not match inside `ft3`:
 * a label only counts when a space (or the line end) sits on both sides.
 */
export function findLabelMatches(
  line: string,
  dictionary: AnalyteDictionary = ANALYTE_DICTIONARY,
): LabelMatch[] {
  const found: LabelMatch[] = [];

  for (const analyte of dictionary.analytes) {
    const aliases = [analyte.name, ...analyte.aliases]
      .map((alias) => normalizeOcrLine(alias))
      .filter((alias) => alias.length > 0)
      .sort((a, b) => b.length - a.length);

    for (const alias of aliases) {
      const index = line.indexOf(alias);
      if (index < 0) continue;
      const end = index + alias.length;
      if (!isBoundary(line, index - 1) || !isBoundary(line, end)) continue;
      // One hit per alias is enough: the same test twice on a line would double a value.
      found.push({ analyte, alias, index, length: alias.length });
    }
  }

  // Longest match wins where two labels overlap (`hba1c` over `hb`), then reading order.
  found.sort((a, b) => b.length - a.length || a.index - b.index);
  const accepted: LabelMatch[] = [];
  for (const match of found) {
    const overlaps = accepted.some(
      (other) =>
        match.index < other.index + other.length && other.index < match.index + match.length,
    );
    if (!overlaps) accepted.push(match);
  }
  return accepted.sort((a, b) => a.index - b.index);
}

/** Units the parser understands, longest first so `mg/dl` wins over `mg/l`. */
const KNOWN_UNITS = [
  '10^6/µl',
  '10^3/µl',
  'ml/min/1.73m2',
  'ml/min',
  'miu/ml',
  'µiu/ml',
  'uiu/ml',
  'mmol/l',
  'µmol/l',
  'umol/l',
  'meq/l',
  'mm/hr',
  'ng/ml',
  'ng/dl',
  'pg/ml',
  'µg/dl',
  'ug/dl',
  'iu/l',
  'miu/l',
  'mg/dl',
  'mg/l',
  'g/dl',
  'g/l',
  'u/l',
  'fl',
  'pg',
  '%',
] as const;

/** The unit printed after a value, or null when it is not one this app knows. */
export function readUnit(remainder: string): string | null {
  const text = remainder.trimStart();
  for (const unit of KNOWN_UNITS) {
    if (text.startsWith(unit)) return unit;
    // `10^3 /µL` tokenises with a space around the slash on some reports.
    if (text.startsWith(unit.replace('/', ' /'))) return unit;
  }
  return null;
}

/**
 * Factors into the canonical unit, keyed by the printed unit.
 *
 * Only pairs whose factor is unambiguous are listed; an analyte-specific factor (triglycerides are
 * not cholesterol) wins over the generic one.
 */
const UNIT_FACTORS: Readonly<Record<string, number>> = {
  'g/l': 0.1, // haemoglobin g/L → g/dL
  'mmol/l': 18.0182, // glucose mmol/L → mg/dL
  'µmol/l': 0.0113, // creatinine µmol/L → mg/dL
  'umol/l': 0.0113,
};

const ANALYTE_FACTORS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  'total-cholesterol': { 'mmol/l': 38.67 },
  ldl: { 'mmol/l': 38.67 },
  hdl: { 'mmol/l': 38.67 },
  'non-hdl': { 'mmol/l': 38.67 },
  vldl: { 'mmol/l': 38.67 },
  triglycerides: { 'mmol/l': 88.57 },
  'total-bilirubin': { 'µmol/l': 0.0585, 'umol/l': 0.0585 },
  'direct-bilirubin': { 'µmol/l': 0.0585, 'umol/l': 0.0585 },
  'uric-acid': { 'µmol/l': 0.0168, 'umol/l': 0.0168 },
  calcium: { 'mmol/l': 4.008 },
  'vitamin-d': { 'nmol/l': 0.4 },
  'vitamin-b12': { 'pmol/l': 0.7378 },
};

export interface ConvertedValue {
  readonly value: number;
  readonly unit: string;
  /** 1 when the printed unit was canonical or unknown. */
  readonly factor: number;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Converts a printed value into the analyte's canonical unit when a known factor exists.
 *
 * An unknown unit is kept as printed — the row needs *a* unit and the printed one is the only
 * evidence there is — and the caller marks the reading Check because the unit could not be verified.
 */
export function convertToCanonical(
  analyte: Analyte,
  value: number,
  printedUnit: string | null,
): ConvertedValue {
  const unit = printedUnit?.toLowerCase() ?? null;
  if (unit === null || unit === analyte.unit.toLowerCase()) {
    return { value, unit: analyte.unit, factor: 1 };
  }
  const factor = ANALYTE_FACTORS[analyte.id]?.[unit] ?? UNIT_FACTORS[unit] ?? null;
  if (factor === null) return { value, unit: printedUnit ?? analyte.unit, factor: 1 };
  return { value: round(value * factor, factor < 1 ? 4 : 2), unit: analyte.unit, factor };
}

export interface ReferenceRange {
  readonly low: number | null;
  readonly high: number | null;
}

/**
 * The flag for a value against the document's own range.
 *
 * A printed H/L marker wins; otherwise the range decides; with neither, `unknown` — never a normal
 * range the app made up.
 */
export function deriveFlag(
  value: number,
  range: ReferenceRange,
  printed: 'high' | 'low' | null,
): ReadingFlag {
  if (printed) return printed;
  if (range.low !== null && value < range.low) return 'low';
  if (range.high !== null && value > range.high) return 'high';
  if (range.low === null && range.high === null) return 'unknown';
  return 'normal';
}
