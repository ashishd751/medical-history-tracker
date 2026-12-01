/**
 * Reading a printed prescription (ADR-063).
 *
 * A prescription is a list, not a table: each drug line is `Form Name Strength Frequency Duration`,
 * in some order and with punctuation the engine may have mangled. The parser finds the form word,
 * takes the name up to the strength, and reads the frequency and duration from what is left. A drug
 * whose name cannot be read confidently is dropped — blank beats wrong — and the line is still in the
 * recognised text, so the user can type it.
 */
import { matchDrugName, normaliseDrugToken } from '../formulary/matcher';
import {
  parseBloodGroup,
  parseDoctorName,
  parseDocumentDate,
  parseFacility,
  parsePatientName,
} from './documentFields';
import { capOcrText, fieldFrom } from './fields';
import { normalizeFrequency, readDurationDays } from './frequency';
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
  sol: 'solution',
  solution: 'solution',
  spray: 'spray',
  inhaler: 'inhaler',
};

const FORM_PATTERN = new RegExp(
  `^\\s*(?:\\d{1,2}\\s*[.)]\\s*)?(${Object.keys(FORMS).join('|')})\\b\\.?\\s*`,
  'i',
);

const STRENGTH_PATTERN = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|g|ml|iu|units?|%)\b/i;

/** `2 tablets`, `1 tab` — how much at one time. */
const DOSE_PATTERN = /(\d+(?:\.\d+)?)\s*(tab|tabs|tablet|tablets|cap|caps|capsule|capsules)\b/i;

function cleanName(text: string): string {
  return text
    .replace(/^[\s\-:.,|]+|[\s\-:.,|]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** One drug from one line, or null when the line does not start with a form word. */
export function parseDrugLine(
  text: string,
  engine: OcrEngineId,
  confidence: number | null,
): ExtractedMedication | null {
  const form = FORM_PATTERN.exec(text);
  if (!form?.[1]) return null;
  const formWord = FORMS[form[1].toLowerCase()] ?? null;
  const rest = text.slice(form[0].length);

  const strengthMatch = STRENGTH_PATTERN.exec(rest);
  // A line that starts with a strength has no name before it: `Tab 500 mg BD` is not a drug.
  if (strengthMatch && strengthMatch.index === 0) return null;
  const namePart =
    strengthMatch && strengthMatch.index > 0 ? rest.slice(0, strengthMatch.index) : rest;
  const name = cleanName(
    // Without a strength, the name is the words before the first frequency/duration token.
    strengthMatch ? namePart : (namePart.split(/\s{2,}|\s(?=\d)/)[0] ?? namePart),
  );
  if (name.length < 2 || !/[a-z]/i.test(name) || /^\d/.test(name)) return null;

  const nameField = fieldFrom(name, confidence, engine);
  if (!nameField) return null;

  // What the formulary makes of it (ADR-069). A confident match replaces the token — the engine
  // misread a known drug — and an uncertain one keeps the token but *chips* it, because a close
  // formulary name and a misread one look identical to everything downstream of here.
  const match = matchDrugName(name);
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
    strength: strengthMatch ? `${strengthMatch[1]} ${strengthMatch[2]}` : null,
    form: formWord,
    dose: dose?.[1] && dose[2] ? `${dose[1]} ${dose[2].toLowerCase()}` : null,
    frequency: frequency ? fieldFrom(frequency.words, confidence, engine) : null,
    durationDays,
    notes,
    raw: text.trim(),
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

  for (const line of lines) {
    const gate = gateConfidence(line.confidence, engine);
    if (gate === 'blank') continue;
    for (const part of splitDrugLines(line.text)) {
      const medication = parseDrugLine(part, engine, line.confidence);
      if (medication) medications.push(medication);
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
    text: capOcrText(lines.map((line) => line.text).join('\n')),
  };
}
