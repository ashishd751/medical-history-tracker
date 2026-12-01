/**
 * Reading a printed lab report (ADR-063).
 *
 * The parser walks the engine-independent lines and, for each one, finds every analyte label on it.
 * Two labels on one line are two columns; a label alone on a line is a wrapped name, remembered for
 * the next line. A value is accepted only when the gate allows it, and a reading whose unit was not
 * printed is shown with a Check chip rather than trusted, because the number's scale is then unknown.
 */
import {
  ANALYTE_DICTIONARY,
  type AnalyteDictionary,
  convertToCanonical,
  deriveFlag,
  findLabelMatches,
  type LabelMatch,
  normalizeOcrLine,
  readUnit,
  type ReferenceRange,
} from './analytes';
import {
  parseBloodGroup,
  parseDoctorName,
  parseDocumentDate,
  parseFacility,
  parsePatientName,
} from './documentFields';
import { capOcrText } from './fields';
import { rebuildRowsFromBounds } from './rows';
import { gateConfidence } from './thresholds';
import type { ExtractedReading, ExtractionResult, OcrEngineId, OcrLine } from './types';
import { parseVitals } from './vitals';

/** H/L markers as reports print them, including the arrows some labs use. */
const FLAG_TOKEN = /(?:^|\s)(h|high|hh|l|low|ll|abn|abnormal)(?:\s|$)|\*|↑|↓/i;

/**
 * One number on a line, optionally flagged — `16.30`, `5.60H`, `1,926.40`, `0.2`.
 *
 * A token with more than one dot (`2.865.52`) is the engine running two columns together. It is
 * still classified as a value so the row after it stays aligned; parsing it later yields NaN and the
 * reading is dropped, which is the honest outcome (blank beats wrong).
 */
const SINGLE_VALUE = /^[<>]?\s*\d[\d,.]*\s*(?:h|l|hh|ll|high|low|abn|abnormal|\*|↑|↓)?$/i;

/** A printed range on a line of its own: `13-17`, `<100`, `> 30`. */
const SINGLE_RANGE = /^(?:[<>]\s*)?\d[\d,.]*\s*-\s*\d[\d,.]*$|^[<>]\s*\d[\d,.]*$/;

/** Nine or more digits and no decimal point: a phone number, a UHID, a barcode. Never a result. */
const IDENTIFIER_LIKE = /^\+?\d{9,}$/;

type BlockLineKind = 'label' | 'value' | 'range' | 'other';

function classifyBlockLine(text: string, dictionary: AnalyteDictionary): BlockLineKind {
  // "(MCHC)" is the tail of a label the engine wrapped, not a row of its own. Counting it as a
  // label would shift every value in the block by one. Tested on the raw text because
  // normalisation strips the parentheses.
  if (/^\s*\(.*\)\s*$/.test(text)) return 'other';

  // Numbers are classified on the raw text: normalisation turns "240,000.00" into "240 000.00",
  // which no longer looks like one number.
  const raw = text.trim();
  if (SINGLE_RANGE.test(raw)) return 'range';
  // A phone number must not be read as a result just because it sits under a label.
  if (IDENTIFIER_LIKE.test(raw.replace(/[\s,+-]/g, ''))) return 'other';
  if (SINGLE_VALUE.test(raw)) return 'value';

  const normalized = normalizeOcrLine(text);
  if (!/\d/.test(normalized) && findLabelMatches(normalized, dictionary).length > 0) return 'label';
  return 'other';
}

function lowerConfidence(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/**
 * Re-pairs a table that the engine read column by column (ADR-063).
 *
 * Apple Vision reports a printed table as blocks: every label, then every value, then every range,
 * then every unit. A line-by-line parser sees labels with no numbers and numbers with no labels, so
 * it returns nothing — which is exactly what a real report did on an iPhone while the
 * recognised text was perfect. This pass finds a run of label lines followed directly by a run of
 * value lines (and, when present, a run of range lines), pairs them in order, and emits one
 * `label value range` line per row for the normal parser to read.
 *
 * It deliberately does **not** guess: if the runs do not line up, the lines are left alone and the
 * parser reports nothing rather than a number against the wrong test.
 */
export function alignColumnBlocks(
  lines: readonly OcrLine[],
  dictionary: AnalyteDictionary = ANALYTE_DICTIONARY,
): OcrLine[] {
  const kinds = lines.map((line) => classifyBlockLine(line.text, dictionary));
  const rows: OcrLine[] = [];
  const consumed = new Set<number>();
  let index = 0;

  while (index < lines.length) {
    if (kinds[index] !== 'label') {
      index += 1;
      continue;
    }

    let labelEnd = index;
    while (labelEnd < lines.length && kinds[labelEnd] === 'label') labelEnd += 1;

    let valueEnd = labelEnd;
    while (valueEnd < lines.length && kinds[valueEnd] === 'value') valueEnd += 1;
    if (valueEnd === labelEnd) {
      index = labelEnd;
      continue;
    }

    let rangeEnd = valueEnd;
    while (rangeEnd < lines.length && kinds[rangeEnd] === 'range') rangeEnd += 1;

    const labelCount = labelEnd - index;
    // A lone label with no printed range is not enough evidence that the number under it is its
    // value: ML Kit interleaves columns, so a phone number can sit right below a test name. One
    // label plus a range (a platelet count) or a block of labels is a table; anything less is left
    // alone, because a wrong value is worse than none.
    if (labelCount < 2 && rangeEnd === valueEnd) {
      index = labelEnd;
      continue;
    }

    const pairs = Math.min(labelCount, valueEnd - labelEnd);
    for (let offset = 0; offset < pairs; offset += 1) {
      const label = lines[index + offset];
      const value = lines[labelEnd + offset];
      const range = valueEnd + offset < rangeEnd ? lines[valueEnd + offset] : null;
      if (!label || !value) continue;

      const normalizedLabel = normalizeOcrLine(label.text);
      const anchor = findLabelMatches(normalizedLabel, dictionary)[0];
      if (!anchor) continue;

      // Cut the label back to the matched name, so "hemoglobin (hb)" becomes "hemoglobin".
      const text = [
        normalizedLabel.slice(0, anchor.index + anchor.length),
        value.text.trim(),
        range?.text.trim() ?? '',
      ]
        .filter((part) => part.length > 0)
        .join(' ');

      rows.push({
        text,
        page: label.page,
        confidence: lowerConfidence(label.confidence, value.confidence),
        bounds: null,
      });
      consumed.add(index + offset);
      consumed.add(labelEnd + offset);
      if (range) consumed.add(valueEnd + offset);
    }

    index = rangeEnd;
  }

  // Aligned rows first, so a reading that appears twice is taken from the pairing, not the block.
  return [...rows, ...lines.filter((_, lineIndex) => !consumed.has(lineIndex))];
}

function readFlagToken(text: string): 'high' | 'low' | null {
  if (/↑/.test(text)) return 'high';
  if (/↓/.test(text)) return 'low';
  const match = FLAG_TOKEN.exec(text);
  if (!match) return null;
  const token = (match[1] ?? '').toLowerCase();
  if (token === 'l' || token === 'low' || token === 'll') return 'low';
  return 'high';
}

function readRange(text: string): ReferenceRange {
  const twoSided = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(text);
  if (twoSided) return { low: Number(twoSided[1]), high: Number(twoSided[2]) };
  const upper = /<\s*(\d+(?:\.\d+)?)/.exec(text);
  if (upper) return { low: null, high: Number(upper[1]) };
  const lower = />\s*(\d+(?:\.\d+)?)/.exec(text);
  if (lower) return { low: Number(lower[1]), high: null };
  return { low: null, high: null };
}

/** The number at the start of a segment, or null when the token is not one number. */
function readNumberToken(text: string): { value: number; rest: string } | null {
  const match = /^[<>]?\s*(\d[\d,]*(?:\.\d+)?)/.exec(text);
  if (!match?.[1]) return null;
  const rest = text.slice(match[0].length);
  // "4.8.9" is the engine running two columns together, not the number 4.8. Treating it as a
  // value would put a wrong number against a test, so it is refused (blank beats wrong).
  if (/^[.,]\d/.test(rest)) return null;
  const value = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(value) ? { value, rest } : null;
}

/** The value, unit, flag and range of one label's segment, or null when the segment has no number. */
function readSegment(
  segment: string,
  match: LabelMatch,
): {
  value: number;
  unit: string | null;
  range: ReferenceRange;
  printedFlag: 'high' | 'low' | null;
} | null {
  const token = readNumberToken(segment.slice(match.length).trim());
  if (!token) return null;
  const { value } = token;

  const afterValue = token.rest.trimStart();
  const unit = readUnit(afterValue);
  let tail = afterValue;
  if (unit) {
    const spaced = unit.replace('/', ' /');
    tail = afterValue.startsWith(unit)
      ? afterValue.slice(unit.length)
      : afterValue.slice(spaced.length);
  }

  return {
    value,
    unit,
    range: readRange(tail),
    printedFlag: readFlagToken(tail),
  };
}

export interface LabParseOptions {
  readonly engine: OcrEngineId;
  readonly dictionary?: AnalyteDictionary;
  readonly pageCount?: number;
}

export function parseLabReport(
  lines: readonly OcrLine[],
  { engine, dictionary = ANALYTE_DICTIONARY, pageCount }: LabParseOptions,
): ExtractionResult {
  /** One pass over a list of lines, in whatever order that list is in. */
  const readRows = (input: readonly OcrLine[]): ExtractedReading[] => {
    const found: ExtractedReading[] = [];
    const seen = new Set<string>();
    let pendingLabel = '';

    for (const line of input) {
      const combined = pendingLabel ? `${pendingLabel} ${line.text}` : line.text;
      const normalized = normalizeOcrLine(combined);
      if (normalized.length === 0) continue;

      const matches = findLabelMatches(normalized, dictionary);
      if (matches.length === 0) {
        // A bare name waiting for its value on the next line; anything else resets the context.
        pendingLabel = !/\d/.test(normalized) && normalized.length >= 3 ? line.text.trim() : '';
        continue;
      }
      pendingLabel = '';

      matches.forEach((match, index) => {
        const end = matches[index + 1]?.index ?? normalized.length;
        const parsed = readSegment(normalized.slice(match.index, end), match);
        if (!parsed) return;
        if (seen.has(match.analyte.id)) return; // One reading per analyte: a repeated header row is noise.
        seen.add(match.analyte.id);

        const gate = gateConfidence(line.confidence, engine);
        if (gate === 'blank') return;

        const converted = convertToCanonical(match.analyte, parsed.value, parsed.unit);
        const factor = converted.factor;
        const range: ReferenceRange = {
          low: parsed.range.low === null ? null : parsed.range.low * factor,
          high: parsed.range.high === null ? null : parsed.range.high * factor,
        };

        found.push({
          analyteId: match.analyte.id,
          name: match.analyte.name,
          value: converted.value,
          unit: converted.unit,
          referenceLow: range.low,
          referenceHigh: range.high,
          flag: deriveFlag(converted.value, range, parsed.printedFlag),
          confidence: line.confidence,
          // No printed unit means the scale is a guess: the value is shown, always with a chip.
          status: gate === 'confident' && parsed.unit !== null ? 'confident' : 'check',
          raw: combined.trim(),
        });
      });
    }

    return found;
  };

  // 1. A table read column by column (Apple Vision) is re-paired using the order of the blocks.
  const aligned = alignColumnBlocks(lines, dictionary);
  let readings = readRows(aligned);

  // 2. When the engine interleaved the columns instead (ML Kit), the boxes still describe the
  //    rows: rebuild them from geometry and try once more. Nothing here guesses — if the geometry
  //    is missing, the engine's own order is all there is.
  if (readings.length === 0) {
    const rows = rebuildRowsFromBounds(lines);
    if (rows) readings = readRows(rows);
  }

  return {
    kind: 'lab_report',
    engine,
    pageCount: pageCount ?? Math.max(1, new Set(lines.map((line) => line.page)).size),
    // Header fields are read from the aligned list too: it keeps every line that is not a table
    // row, so a letterhead or a "Collected" line is still there.
    date: parseDocumentDate(aligned, engine),
    patientName: parsePatientName(aligned, engine),
    doctorName: parseDoctorName(aligned, engine),
    facility: parseFacility(aligned, engine),
    bloodType: parseBloodGroup(aligned, engine),
    vitals: parseVitals(lines, engine),
    readings,
    medications: [],
    // The text the user reviews is the engine's own output, untouched by the alignment.
    text: capOcrText(lines.map((line) => line.text).join('\n')),
  };
}
