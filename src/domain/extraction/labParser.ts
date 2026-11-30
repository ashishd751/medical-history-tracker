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
import { gateConfidence } from './thresholds';
import type { ExtractedReading, ExtractionResult, OcrEngineId, OcrLine } from './types';

/** H/L markers as reports print them, including the arrows some labs use. */
const FLAG_TOKEN = /(?:^|\s)(h|high|hh|l|low|ll|abn|abnormal)(?:\s|$)|\*|↑|↓/i;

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
  const rest = segment.slice(match.length).trim();
  const valueMatch = /^[<>]?\s*(\d+(?:\.\d+)?)/.exec(rest);
  if (!valueMatch?.[1]) return null;
  const value = Number(valueMatch[1]);
  if (!Number.isFinite(value)) return null;

  const afterValue = rest.slice(valueMatch[0].length).trimStart();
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
  const readings: ExtractedReading[] = [];
  const seen = new Set<string>();
  let pendingLabel = '';

  for (const line of lines) {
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

      readings.push({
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

  return {
    kind: 'lab_report',
    engine,
    pageCount: pageCount ?? Math.max(1, new Set(lines.map((line) => line.page)).size),
    date: parseDocumentDate(lines, engine),
    patientName: parsePatientName(lines, engine),
    doctorName: parseDoctorName(lines, engine),
    facility: parseFacility(lines, engine),
    bloodType: parseBloodGroup(lines, engine),
    readings,
    medications: [],
    text: capOcrText(lines.map((line) => line.text).join('\n')),
  };
}
