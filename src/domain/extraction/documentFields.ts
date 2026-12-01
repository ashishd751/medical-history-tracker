/**
 * The lines a printed document carries besides its readings or drugs (ADR-063).
 *
 * Every value here is best-effort and goes through the same gate as a lab value: a date read from a
 * blurry header is still shown, with a Check chip. Nothing is invented — a document with no doctor
 * line produces no doctor.
 */
import { BLOOD_TYPES, type BloodType } from '../vocabulary';
import { fieldFrom } from './fields';
import type { ExtractedField, OcrEngineId, OcrLine } from './types';

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function makeDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  if (day > daysInMonth(year, month)) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The first date on a line, as `YYYY-MM-DD`.
 *
 * `02/11/2026` is ambiguous. The app is used in India, where `DD/MM/YYYY` is the convention, so a
 * numeric date is read day-first unless the first number cannot be a day (>12) — then month-first is
 * the only reading, which is what a US-format report means. A date the calendar rejects is skipped
 * rather than coerced.
 */
export function readDate(text: string): string | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const numeric = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/.exec(text);
  if (numeric) {
    const [first, second, year] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
    const dayFirst = makeDate(year, second, first);
    const monthFirst = makeDate(year, first, second);
    if (first > 12) return dayFirst ?? monthFirst;
    if (second > 12) return monthFirst ?? dayFirst;
    return dayFirst ?? monthFirst;
  }

  // `02/Nov/2026` and `02-Nov-2026` as well as `2 November 2026`.
  const named = /\b(\d{1,2})[\s/-]([a-z]{3,9})[\s,/-]+(\d{4})\b/i.exec(text);
  const namedMonthFirst = /\b([a-z]{3,9})[\s-](\d{1,2}),?[\s-]+(\d{4})\b/i.exec(text);
  const candidates: [string, string, string][] = [];
  if (named?.[1] && named[2] && named[3]) candidates.push([named[3], named[2], named[1]]);
  if (namedMonthFirst?.[1] && namedMonthFirst[2] && namedMonthFirst[3]) {
    candidates.push([namedMonthFirst[3], namedMonthFirst[1], namedMonthFirst[2]]);
  }
  for (const [year, monthName, day] of candidates) {
    const month = MONTHS.findIndex((name) => name.startsWith(monthName.toLowerCase().slice(0, 3)));
    const date = month >= 0 ? makeDate(Number(year), month + 1, Number(day)) : null;
    if (date) return date;
  }
  return null;
}

/** Lines that name the date are preferred; the first date anywhere is the fallback. */
export function parseDocumentDate(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
): ExtractedField<string> | null {
  const labelled = lines.find((line) => /date|reported|collected|sample/i.test(line.text));
  const ordered = labelled ? [labelled, ...lines] : lines;
  for (const line of ordered) {
    const value = readDate(line.text);
    if (value) return fieldFrom(value, line.confidence, engine);
  }
  return null;
}

/** `Blood Group : O Positive`, `Blood group O +ve`, `BLOOD TYPE AB-`. */
export function readBloodGroup(text: string): BloodType | null {
  const lowered = text.toLowerCase().replace(/\s+/g, ' ');
  if (!/blood\s*(group|type)/i.test(lowered)) return null;
  const match =
    /(?:blood\s*(?:group|type))\s*[:\-]?\s*(ab|a|b|o)\s*(\+|-|positive|negative|pos|neg|\+ve|-ve)?/.exec(
      lowered,
    );
  if (!match?.[1] || !match[2]) return null;
  const sign = match[2];
  const negative = sign === '-' || sign.startsWith('neg') || sign === '-ve';
  const wanted = `${match[1].toUpperCase()}${negative ? '-' : '+'}`;
  return BLOOD_TYPES.find((type) => type === wanted) ?? null;
}

export function parseBloodGroup(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
): ExtractedField<BloodType> | null {
  for (const line of lines) {
    const value = readBloodGroup(line.text);
    if (value) return fieldFrom(value, line.confidence, engine);
  }
  return null;
}

/** `Dr. A. Synthetic, MD` → `Dr. A. Synthetic`. A line with no `Dr` prefix is not a doctor. */
export function readDoctorName(text: string): string | null {
  // `Dr.SELF` and `Dr. A. Synthetic` both occur; the space after the prefix is optional.
  const match = /^\s*(?:dr\.?|doctor)\s*(.{2,60})$/i.exec(text);
  if (!match) return null;
  const name = (match[1] ?? '')
    .split(/,|\||\t|\s{2,}/)[0]
    ?.replace(/\b(md|mbbs|ms|dnb|dm|frcs|mrcp)\b\.?/gi, '')
    .trim();
  if (!name || name.length < 2) return null;
  // A laboratory prints its own reference doctor as "Dr.SELF"; that is a placeholder, not a person.
  if (/^(self|unknown|na|n\/a)$/i.test(name)) return null;
  // Every word of a name starts with a capital (or is an initial). "Doctor advised rest" is a
  // sentence, and capturing it as a doctor would put advice in the doctor field.
  const words = name.split(/\s+/);
  if (!words.every((word) => /^[A-Z]/.test(word))) return null;
  return `Dr. ${name}`;
}

export function parseDoctorName(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
): ExtractedField<string> | null {
  for (const line of lines) {
    const value = readDoctorName(line.text);
    if (value) return fieldFrom(value, line.confidence, engine);
  }
  return null;
}

/** A laboratory or hospital letterhead. The street address after the name is dropped. */
const FACILITY_KEYWORD =
  /hospital|clinic|diagnostic|laborator|pathlab|path lab|medical cent|lab\b/i;
/** A bare "DIAGNOSTICS" is a label, not a name: joining it to the wrong line would be worse. */
const GENERIC_FACILITY =
  /^(?:diagnostics?|laborator(?:y|ies)|lab|pathlab|pathology|hospital|clinic|medical cent(?:re|er)|health cent(?:re|er)|medical|health)$/i;
/** Corporate footer noise that happens to sit next to a keyword. */
const CORPORATE_NOISE =
  /\b(?:reg\.?|corp\.?|limited|ltd|office|offic0|barcode|client|patient)\b|cin\s*:/i;

function cleanFacilityText(text: string): string {
  return text.replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();
}

/** True for a line that is only a facility word — "DIAGNOSTICS®" on its own. */
export function isBareFacilityWord(text: string): boolean {
  return GENERIC_FACILITY.test(cleanFacilityText(text));
}

export function readFacilityName(text: string): string | null {
  const cleaned = cleanFacilityText(text.split(/,|\||\t/)[0] ?? '');
  if (!FACILITY_KEYWORD.test(cleaned)) return null;
  const name = cleaned.replace(/^(name|lab|laboratory)\s*[:\-]\s*/i, '').trim();
  if (!name || name.length < 4 || name.length > 80) return null;
  // A letterhead is a name, not the word "DIAGNOSTICS" and not a corporate registration line.
  if (GENERIC_FACILITY.test(name)) return null;
  if (CORPORATE_NOISE.test(name)) return null;
  // A sentence explaining the test is not a letterhead.
  if (/\b(reference|range|method|specimen|value|result)\b/i.test(name)) return null;
  return name;
}

/**
 * A letterhead the engine split over two lines: "SYNTHETIC" then "DIAGNOSTICS®".
 *
 * Safe to join only because the second line is a bare facility word and the first is a short,
 * capitalised name with no digits — anything else is left alone rather than guessed at.
 */
function joinLetterhead(previous: string | undefined, current: string): string | null {
  if (!previous) return null;
  const prefix = cleanFacilityText(previous);
  if (!/^[A-Z][A-Za-z'&.\- ]{2,40}$/.test(prefix) || /\d/.test(prefix)) return null;
  if (isBareFacilityWord(prefix)) return null;
  return readFacilityName(`${prefix} ${current}`);
}

export function parseFacility(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
): ExtractedField<string> | null {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) continue;
    const value = readFacilityName(line.text);
    if (value) return fieldFrom(value, line.confidence, engine);

    if (!isBareFacilityWord(line.text)) continue;
    const previous = lines[index - 1];
    const joined = joinLetterhead(previous?.text, line.text);
    if (joined) {
      const confidence =
        previous && previous.confidence !== null && line.confidence !== null
          ? Math.min(previous.confidence, line.confidence)
          : (previous?.confidence ?? line.confidence);
      return fieldFrom(joined, confidence, engine);
    }
  }
  return null;
}

/** `: Mr.SYNTHETIC PERSON` on the line under a `Name` label. */
const NAME_VALUE =
  /^:?\s*(?:[Mm]r\.?|[Mm]rs\.?|[Mm]s\.?|[Mm]aster|[Dd]r\.?)?\s*([A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*){0,3})\s*$/;

export function readNameValue(text: string): string | null {
  const match = NAME_VALUE.exec(text.trim());
  if (!match?.[1]) return null;
  const name = match[1].trim();
  if (/\b(male|female|years?|yrs?|age|report|status)\b/i.test(name)) return null;
  return name;
}

/**
 * `Patient Name : Synthetic Person` and `Name` + `: Mr. Synthetic Person`.
 *
 * The label must be exactly `Name` or `Patient Name`: `Client Name` on a lab report is the
 * employer the test was billed to, and `Test Name` is the analyte.
 */
export function readPatientName(text: string): string | null {
  const match = /^(?:patient\s+)?name\s*[:\-]\s*(.{2,60})$/i.exec(text.trim());
  if (!match) return null;
  const name = (match[1] ?? '').split(/,|\||\t|\s{2,}/)[0]?.trim();
  if (!name || /\b(male|female|years?|yrs?|age)\b/i.test(name)) return null;
  return name;
}

const PATIENT_NAME_LABEL = /^(?:patient\s+)?name\s*:?\s*$/i;

export function parsePatientName(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
): ExtractedField<string> | null {
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) continue;
    const value = readPatientName(line.text);
    if (value) return fieldFrom(value, line.confidence, engine);
    if (!PATIENT_NAME_LABEL.test(line.text.trim())) continue;
    const next = lines[index + 1];
    if (!next) continue;
    const fromNextLine = readNameValue(next.text);
    if (fromNextLine) return fieldFrom(fromNextLine, next.confidence, engine);
  }
  return null;
}
