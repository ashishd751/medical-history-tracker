/**
 * Reading a printed prescription (ADR-063).
 *
 * A prescription is a list, not a table: each drug line is `Form Name Strength Frequency Duration`,
 * in some order and with punctuation the engine may have mangled. The parser finds the form word,
 * takes the name up to the strength, and reads the frequency and duration from what is left. A drug
 * whose name cannot be read confidently is dropped — blank beats wrong — and the line is still in the
 * recognised text, so the user can type it.
 */
import { isKnownDrugName, matchDrugName, normaliseDrugToken } from '../formulary/matcher';
import {
  parseBloodGroup,
  parseDoctorName,
  parseDocumentDate,
  parseFacility,
  parsePatientName,
} from './documentFields';
import { capOcrText, fieldFrom } from './fields';
import { normalizeFrequency, readDurationDays } from './frequency';
import { extractPrescriptionSection } from './prescriptionText';
import { gateConfidence } from './thresholds';
import type {
  ExtractedField,
  ExtractedMedication,
  ExtractionResult,
  OcrEngineId,
  OcrLine,
} from './types';
import { parseVitals } from './vitals';

const FORMS: Readonly<Record<string, string>> = {
  tab: 'tablet',
  tabl: 'tablet',
  tablet: 'tablet',
  tablets: 'tablet',
  cap: 'capsule',
  caps: 'capsule',
  capsule: 'capsule',
  capsules: 'capsule',
  syp: 'syrup',
  syr: 'syrup',
  syrup: 'syrup',
  inj: 'injection',
  injection: 'injection',
  oint: 'ointment',
  ointment: 'ointment',
  cream: 'cream',
  gel: 'gel',
  drops: 'drops',
  susp: 'suspension',
  suspension: 'suspension',
  liquid: 'liquid',
  lotion: 'lotion',
  powder: 'powder',
  emulsion: 'emulsion',
  sol: 'solution',
  solution: 'solution',
  spray: 'spray',
  inhaler: 'inhaler',
};

const FORM_PATTERN = new RegExp(
  `^\\s*(?:\\d{1,2}\\s*[.)]\\s*)?(${Object.keys(FORMS).join('|')})\\b\\.?\\s*`,
  'i',
);

/** The same form words at the **end** of a name: `CROCIN DROPS`, `CARMICIDE PAED LIQUID`. */
const TRAILING_FORM = new RegExp(`\\s+(${Object.keys(FORMS).join('|')})\\b\\.?\\s*$`, 'i');

const STRENGTH_PATTERN = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|ml|iu|units?|%)\b/i;

/** `2 tablets`, `1 tab` — how much at one time. */
const DOSE_PATTERN = /(\d+(?:\.\d+)?)\s*(tab|tabs|tablet|tablets|cap|caps|capsule|capsules)\b/i;

/**
 * Words that are never a drug on a prescription, whatever the formulary says: a diet chart's `Night`
 * and a lab report's sentence are list items too. Indian pharma has brands called almost anything, so
 * these are matched **whole**, not by prefix.
 */
const NOT_A_DRUG = new Set([
  'night',
  'morning',
  'afternoon',
  'evening',
  'lunch',
  'dinner',
  'breakfast',
  'rx',
  'advice',
]);

/** The unchanged text of a name, for the whole-word checks above. */
function bareName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z ]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanName(text: string): string {
  return text
    .replace(/^[\s\-:.,|]+|[\s\-:.,|]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * One drug from one line.
 *
 * Two shapes have to work, because the app is used in India:
 *
 * - `Tab. Metformin 500 mg twice a day` — a **form word in front**, the US/printed shape the parser was
 *   written for;
 * - `1. CROCIN DROPS` — a **brand first, form word at the end**, which is how an Indian prescription is
 *   written and which the parser used to drop silently. The screenshot in the Phase 7 report showed the
 *   recognised text full of drug names and the medication list empty: this was why.
 *
 * A line with no form word at either end only counts as a drug when the **formulary** recognises the
 * word, so headings (`Medicine/Dosage`, `Dietary Advice`, `Duration`) cannot become medications.
 */
export function parseDrugLine(
  text: string,
  engine: OcrEngineId,
  confidence: number | null,
): ExtractedMedication | null {
  const body = text.replace(/^\s*\d{1,2}\s*[.)]\s*/, '').trim();
  if (body.length === 0) return null;

  let rest = body;
  let formWord: string | null = null;
  const leading = FORM_PATTERN.exec(body);
  if (leading?.[1]) {
    formWord = FORMS[leading[1].toLowerCase()] ?? null;
    rest = body.slice(leading[0].length);
  }

  const strengthMatch = STRENGTH_PATTERN.exec(rest);
  // A line that starts with a strength has no name before it: `Tab 500 mg BD` is not a drug.
  if (strengthMatch && strengthMatch.index === 0) return null;

  let namePart =
    strengthMatch && strengthMatch.index > 0
      ? rest.slice(0, strengthMatch.index)
      : // Without a strength, the name is the words before the first frequency/duration token.
        (rest.split(/\s{2,}|\s(?=\d)/)[0] ?? rest);

  // A form word at the end names the same form as one in front: `CROCIN DROPS`.
  const trailing = TRAILING_FORM.exec(namePart);
  if (trailing?.[1]) {
    formWord ??= FORMS[trailing[1].toLowerCase()] ?? null;
    namePart = namePart.slice(0, trailing.index);
  }

  const name = cleanName(namePart);
  if (name.length < 2 || !/[a-z]/i.test(name) || /^\d/.test(name)) return null;

  // A drug line has to *look* like one: a form word, a strength, or a list bullet (`1.`, `-`). Without
  // that, a letterhead (`Ruby Hall`), a diet chart (`Lunch`) or a lab test (`Glucose Random`) becomes a
  // medication the moment its first word happens to be a brand name somewhere in the formulary — which
  // is exactly what the first cut of this fix did on the owner's samples.
  const looksLikeItem =
    formWord !== null ||
    STRENGTH_PATTERN.test(rest) ||
    /^\s*(?:\d{1,2}\s*[.)]|[-•*])\s*/.test(text);
  if (!looksLikeItem) return null;

  // A time of day or a sentence is not a drug, and a name that long is prose from a report.
  if (NOT_A_DRUG.has(bareName(name))) return null;
  if (name.split(/\s+/).length > 6) return null;

  // What the formulary makes of it (ADR-069). A confident match replaces the token — the engine
  // misread a known drug — and an uncertain one keeps the token but *chips* it, because a close
  // formulary name and a misread one look identical to everything downstream of here.
  const match = matchDrugName(name);

  // With no form word to anchor it, only a drug the formulary holds **by name** counts: a fuzzy
  // candidate is not knowledge, and `Duration` scores 0.75 against `Duraclon`. The first word is
  // enough, because `ESSENTA D` is `Essenta` with a suffix.
  if (formWord === null) {
    const firstWord = name.split(/\s+/)[0] ?? '';
    const known = isKnownDrugName(name) || (firstWord.length >= 4 && isKnownDrugName(firstWord));
    if (!known) return null;
  }

  const nameField = fieldFrom(name, confidence, engine);
  if (!nameField) return null;

  const corrected = match.selected;
  const candidates = match.candidates;
  // A hit that differs only in case is the same word the prescription already printed (`Metformin`
  // against the formulary's `metformin`), so the form keeps the printed spelling. Only a real
  // correction — a different word, or a synonym bridge — replaces what the user sees.
  const sameWord = corrected !== null && normaliseDrugToken(corrected) === normaliseDrugToken(name);
  const nameValue: ExtractedField<string> = {
    value: corrected && !sameWord ? corrected : nameField.value,
    confidence: nameField.confidence,
    status: corrected ? nameField.status : candidates.length > 0 ? 'check' : nameField.status,
  };

  const frequency = normalizeFrequency(rest);
  const notes: string[] = [];
  if (frequency) notes.push(`printed as ${frequency.raw}`);
  if (corrected && corrected.toLowerCase() !== name.toLowerCase()) notes.push(`read as ${name}`);

  const durationDays = readDurationDays(rest);
  const dose = DOSE_PATTERN.exec(rest);

  return {
    name: nameValue,
    nameCandidates: candidates,
    readAs: match.asRead,
    strength: strengthMatch ? `${strengthMatch[1]} ${strengthMatch[2]}` : null,
    form: formWord,
    dose: dose?.[1] && dose[2] ? `${dose[1]} ${dose[2].toLowerCase()}` : null,
    frequency: frequency ? fieldFrom(frequency.words, confidence, engine) : null,
    durationDays,
    notes,
    raw: text.trim(),
  };
}

/** `8 - Drop`, `2.5 ml`, `2 tablets` — how much at one time, on a dosage line. */
const DOSAGE_LINE_DOSE =
  /(\d+(?:\.\d+)?)[\s\-–—]*(drops?|ml|liquid|tabs?|tablets?|caps?|capsules?|puffs?|sachets?|spray|units?)\b/i;

const TIMES_OF_DAY = /\b(morning|afternoon|evening|night|bedtime)\b/gi;

/** The plural an Indian prescription means when it writes `8 - Drop`. */
function doseUnit(unit: string): string {
  const lower = unit.toLowerCase();
  if (lower === 'drop') return 'drops';
  if (lower === 'tab') return 'tablets';
  if (lower === 'cap') return 'capsules';
  if (lower === 'puff') return 'puffs';
  return lower;
}

/**
 * What a dosage line says, for the drugs above it.
 *
 * An Indian prescription puts the drug on one line and the dosage on the next:
 *
 * ```
 * 1. CROCIN DROPS
 * 8 - Drop - Morning - 8 - Drop - Afternoon - 8 - Drop - Night
 * ```
 *
 * The count of distinct times of day becomes the frequency, and only a line that names times (or says
 * `as needed`) yields one — a line without them leaves the field empty rather than guessing.
 */
function readDosageLine(
  text: string,
  engine: OcrEngineId,
  confidence: number | null,
): { dose: string | null; frequency: ExtractedField<string> | null } {
  const doseMatch = DOSAGE_LINE_DOSE.exec(text);
  const dose = doseMatch?.[1] && doseMatch[2] ? `${doseMatch[1]} ${doseUnit(doseMatch[2])}` : null;

  const slots = new Set(
    (text.toLowerCase().match(TIMES_OF_DAY) ?? []).map((slot) => slot.toLowerCase()),
  );
  let words: string | null = null;
  if (/\bas\s+needed\b|\bsos\b/i.test(text)) words = 'as needed';
  else if (slots.size >= 3) words = 'three times a day';
  else if (slots.size === 2) words = 'twice a day';
  else if (slots.size === 1) words = 'once a day';

  return {
    dose,
    frequency: words === null ? null : fieldFrom(words, confidence, engine),
  };
}

/** Fills in what the drug line left out, from the line beneath it. */
function withDosageLine(
  medication: ExtractedMedication,
  text: string,
  engine: OcrEngineId,
  confidence: number | null,
): ExtractedMedication {
  if (medication.dose !== null && medication.frequency !== null) return medication;
  const dosage = readDosageLine(text, engine, confidence);
  return {
    ...medication,
    dose: medication.dose ?? dosage.dose,
    frequency: medication.frequency ?? dosage.frequency,
  };
}

/** Two drugs written on one line, e.g. `1. Tab A 5 mg 2. Cap B 250 mg`. */
function splitDrugLines(text: string): string[] {
  const parts = text.split(
    /\s+(?=\d{1,2}\s*[.)]\s*(?:tab|cap|syp|syr|inj|oint|cream|gel|drops|susp)\b)/i,
  );
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

export interface PrescriptionParseOptions {
  readonly engine: OcrEngineId;
  readonly pageCount?: number;
}

export function parsePrescription(
  lines: readonly OcrLine[],
  { engine, pageCount }: PrescriptionParseOptions,
): ExtractionResult {
  const medications: ExtractedMedication[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined) continue;
    const gate = gateConfidence(line.confidence, engine);
    if (gate === 'blank') continue;
    for (const part of splitDrugLines(line.text)) {
      let medication = parseDrugLine(part, engine, line.confidence);
      if (!medication) continue;

      // The dosage usually sits on the line underneath (`1. CROCIN DROPS` then `8 - Drop - Morning …`).
      // The next line is only read when it is itself not a drug, so one drug's dosage can never be
      // attached to the drug above it.
      if (medication.dose === null || medication.frequency === null) {
        const next = lines[index + 1];
        if (next !== undefined && parseDrugLine(next.text, engine, next.confidence) === null) {
          medication = withDosageLine(medication, next.text, engine, next.confidence);
        }
      }
      medications.push(medication);
    }
  }

  return {
    kind: 'prescription',
    engine,
    pageCount: pageCount ?? Math.max(1, new Set(lines.map((line) => line.page)).size),
    date: parseDocumentDate(lines, engine),
    patientName: parsePatientName(lines, engine),
    doctorName: parseDoctorName(lines, engine),
    facility: parseFacility(lines, engine),
    bloodType: parseBloodGroup(lines, engine),
    vitals: parseVitals(lines, engine),
    readings: [],
    medications,
    rxText: extractPrescriptionSection(lines),
    text: capOcrText(lines.map((line) => line.text).join('\n')),
  };
}
