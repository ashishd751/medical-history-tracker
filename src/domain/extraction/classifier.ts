/**
 * Lab report, prescription, or something else (ADR-063).
 *
 * Keyword scoring, not machine learning: the user can always override the guess on the Add sheet,
 * and a wrong guess costs one tap. Strong words (a lab vocabulary, a prescription vocabulary) count
 * three, ordinary ones one, and a printed reference range counts as lab evidence because only lab
 * reports carry them. An ambiguous document classifies as `other` rather than flipping a coin.
 */
import { findLabelMatches } from './analytes';
import type { ExtractionKind, OcrLine } from './types';

const LAB_STRONG = [
  'haemoglobin',
  'hemoglobin',
  'platelet',
  'wbc',
  'rbc',
  'cholesterol',
  'triglyceride',
  'creatinine',
  'bilirubin',
  'hba1c',
  'tsh',
  'sgpt',
  'sgot',
  'reference range',
  'biological reference',
  'ref range',
  'specimen',
  'serum',
  'mmol/l',
  'pathology',
];

const LAB_WEAK = ['laboratory', 'lab', 'biochemistry', 'report', 'fasting', 'value', 'unit'];

const PRESCRIPTION_STRONG = [
  'rx',
  'prescription',
  'tab',
  'cap',
  'syp',
  'inj',
  'oint',
  'tds',
  'qid',
  'sos',
  'sig',
  'advice',
  'dosage',
];

const PRESCRIPTION_WEAK = [
  'doctor',
  'dr.',
  'take',
  'apply',
  'days',
  'before food',
  'after food',
  'once daily',
  'twice daily',
  'tablet',
  'capsule',
];

function countPhrase(haystack: string, phrase: string): number {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = haystack.match(new RegExp(`(?:^|[^a-z])${escaped}(?:[^a-z]|$)`, 'g'));
  return matches?.length ?? 0;
}

export interface Classification {
  readonly kind: ExtractionKind;
  readonly scores: Readonly<Record<ExtractionKind, number>>;
}

export function classifyDocument(lines: readonly OcrLine[]): Classification {
  const text = lines.map((line) => line.text.toLowerCase()).join(' ');

  let lab = 0;
  let prescription = 0;
  for (const phrase of LAB_STRONG) lab += 3 * countPhrase(text, phrase);
  for (const phrase of LAB_WEAK) lab += countPhrase(text, phrase);
  for (const phrase of PRESCRIPTION_STRONG) prescription += 3 * countPhrase(text, phrase);
  for (const phrase of PRESCRIPTION_WEAK) prescription += countPhrase(text, phrase);

  // A dictionary hit is stronger evidence than any keyword: letters with values are lab readings.
  const labelHits = lines.reduce(
    (total, line) => total + Math.min(2, findLabelMatches(line.text.toLowerCase()).length),
    0,
  );
  lab += 2 * labelHits;

  // `13.0 - 17.0` is a reference range, which prescriptions do not print.
  const ranges = text.match(/\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?/g)?.length ?? 0;
  lab += 2 * Math.min(3, ranges);

  const scores = { lab_report: lab, prescription, other: 0 } as const;
  const best = Math.max(lab, prescription);
  if (best === 0) return { kind: 'other', scores };
  if (Math.abs(lab - prescription) <= 1) return { kind: 'other', scores };
  return { kind: lab > prescription ? 'lab_report' : 'prescription', scores };
}
