/**
 * Synthetic recognised text in the two shapes the engines produce (ADR-016, ADR-062).
 *
 * These are invented documents — no real scan, person or value is involved. Apple Vision reports one
 * block per line, so its shape is simply a list of lines at line-level confidence. ML Kit reports
 * paragraph blocks that contain several lines and carries the confidence at block level, so every
 * line of a block shares one value. The normaliser flattens both to `OcrLine[]`, and the parsers must
 * not be able to tell which engine produced a document except through `engine`.
 */
import type { OcrLine } from '../types';

export function line(text: string, confidence: number | null = 0.95, page = 1): OcrLine {
  return { text, page, confidence, bounds: { x: 0.05, y: 0.1, width: 0.9, height: 0.02 } };
}

/** iOS: every line is its own block, each with its own confidence. */
export function iosLines(texts: readonly string[], confidence = 0.95, page = 1): OcrLine[] {
  return texts.map((text, index) => ({
    text,
    page,
    confidence,
    bounds: { x: 0.05, y: Math.min(0.95, 0.05 + index * 0.04), width: 0.9, height: 0.03 },
  }));
}

/** Android: each string is one paragraph block; its lines share the block's confidence. */
export function androidBlocks(
  paragraphs: readonly string[],
  confidence = 0.8,
  page = 1,
): OcrLine[] {
  const lines: OcrLine[] = [];
  paragraphs.forEach((paragraph, blockIndex) => {
    for (const text of paragraph.split('\n')) {
      lines.push({
        text: text.trim(),
        page,
        confidence,
        bounds: { x: 0.05, y: Math.min(0.95, 0.05 + blockIndex * 0.1), width: 0.9, height: 0.08 },
      });
    }
  });
  return lines.filter((entry) => entry.text.length > 0);
}

/** A synthetic printed lab report: letterhead, header fields, two columns, a wrapped name. */
export const LAB_REPORT_LINES: readonly string[] = [
  'Synthetic Diagnostics Laboratory',
  'Patient Name : Synthetic Person        Age/Sex : 42/F',
  'Date : 02/11/2026',
  'Dr. A. Synthetic',
  'Blood Group : O Positive',
  'COMPLETE BLOOD COUNT',
  'Hemoglobin 13.5 g/dL 13.0 - 17.0        WBC 7.2 10^3/µL 4.0 - 11.0',
  'Platelets 250 10^3/µL 150 - 410         MCV 88 fL 83 - 101',
  'DIABETES SCREEN',
  'Fasting Blood',
  'Sugar 92 mg/dL 70 - 100',
  'HbA1c 5.4 % 4.0 - 5.6 H',
  'LIPID PROFILE',
  'Total Cholesterol 5.6 mmol/L < 5.2',
  'Creatinine 1.1 mg/dL 0.6 - 1.3',
];

/** The same document as an ML Kit paragraph stream. */
export const LAB_REPORT_PARAGRAPHS: readonly string[] = [
  'Synthetic Diagnostics Laboratory',
  'Patient Name : Synthetic Person        Age/Sex : 42/F\nDate : 02/11/2026\nDr. A. Synthetic',
  'Blood Group : O Positive',
  'COMPLETE BLOOD COUNT\nHemoglobin 13.5 g/dL 13.0 - 17.0        WBC 7.2 10^3/µL 4.0 - 11.0\nPlatelets 250 10^3/µL 150 - 410         MCV 88 fL 83 - 101',
  'DIABETES SCREEN\nFasting Blood\nSugar 92 mg/dL 70 - 100\nHbA1c 5.4 % 4.0 - 5.6 H',
  'LIPID PROFILE\nTotal Cholesterol 5.6 mmol/L < 5.2\nCreatinine 1.1 mg/dL 0.6 - 1.3',
];

/** A synthetic printed prescription. */
export const PRESCRIPTION_LINES: readonly string[] = [
  'Synthetic Family Clinic',
  'Dr. B. Synthetic, MBBS',
  'Date : 05/11/2026',
  'Patient Name : Synthetic Person',
  'Rx',
  '1. Tab Metformin 500 mg BD x 30 days',
  '2. Cap Amoxicillin 250 mg TDS x 5 days',
  '3. Syp Cough 5 ml HS x 7 days',
  '4. Tab Atorvastatin 10 mg 0-0-1 x 90 days',
  '5. Tab Vitamin D 60000 IU weekly x 8 weeks',
];
