/**
 * Synthetic scan fixtures for the review-screen tests.
 *
 * Invented lab, person, doctor and values only — the repository is public and no real medical
 * document, value or name may appear here (AGENTS.md). The same shape covers a `check` field, a
 * confident field and a field the gate rejected (`facility: null`).
 */
import type { ExtractionResult } from '@/domain';

import { prefillFromExtraction } from '../scanPrefill';

export function syntheticExtraction(overrides: Partial<ExtractionResult> = {}): ExtractionResult {
  return {
    kind: 'lab_report',
    engine: 'apple-vision',
    pageCount: 1,
    date: { value: '2026-11-02', confidence: 0.97, status: 'confident' },
    patientName: { value: 'Synthetic Person', confidence: 0.72, status: 'check' },
    doctorName: { value: 'Dr. A. Synthetic', confidence: 0.93, status: 'confident' },
    // The gate rejected the facility: it is absent, never an empty field.
    facility: null,
    bloodType: { value: 'O+', confidence: 0.94, status: 'confident' },
    vitals: null,
    readings: [
      {
        analyteId: 'hemoglobin',
        name: 'Hemoglobin',
        value: 13.5,
        unit: 'g/dL',
        referenceLow: 13,
        referenceHigh: 17,
        flag: 'normal',
        confidence: 0.94,
        status: 'confident',
        raw: 'Hemoglobin 13.5 g/dL 13.0 - 17.0',
      },
      {
        analyteId: 'platelets',
        name: 'Platelets',
        value: 250,
        unit: '10^3/µL',
        referenceLow: 150,
        referenceHigh: 410,
        flag: 'normal',
        confidence: 0.7,
        status: 'check',
        raw: 'Platelets 250 10^3/µL 150 - 410',
      },
    ],
    medications: [
      {
        name: { value: 'Syntheticmed', confidence: 0.7, status: 'check' },
        // What the formulary offered, and the literal token, so the review screen can show chips
        // (ADR-076). Invented names only.
        nameCandidates: [
          { name: 'Syntheticmed A', score: 0.81 },
          { name: 'Syntheticmed B', score: 0.74 },
        ],
        readAs: 'Syntheticrned',
        strength: '500 mg',
        form: 'tablet',
        dose: '1 tablet',
        frequency: { value: 'twice a day', confidence: 0.7, status: 'check' },
        durationDays: 30,
        notes: [],
        raw: 'Tab Syntheticmed 500 mg BD x 30 days',
      },
    ],
    text: 'Synthetic Diagnostics Laboratory\nHemoglobin 13.5 g/dL 13.0 - 17.0',
    ...overrides,
  };
}

export const SYNTHETIC_DRAFT_ID = 'd1';
export const SYNTHETIC_STAGED_ID = 'a1';

/**
 * One invented reading per confidence value, chipped or not by that number.
 *
 * The gate's worst case is several uncertain rows, and its arithmetic is what a row deletion used
 * to break, so the tests need to choose exactly which rows are chipped (ADR-066).
 */
export function syntheticReadings(...confidences: number[]): ExtractionResult['readings'] {
  return confidences.map((confidence, index) => ({
    analyteId: `synthetic-analyte-${index + 1}`,
    name: `Synthetic analyte ${index + 1}`,
    value: 10 + index,
    unit: 'g/dL',
    referenceLow: 5,
    referenceHigh: 20,
    flag: 'normal',
    confidence,
    status: confidence >= 0.85 ? 'confident' : 'check',
    raw: `Synthetic analyte ${index + 1} ${10 + index} g/dL 5 - 20`,
  }));
}

/** A record draft as `/scan` writes it, ready for `parseDraft`. */
export function syntheticScanDraft(
  extraction: ExtractionResult = syntheticExtraction(),
  handwriting: { readonly override?: boolean | null; readonly acknowledged?: boolean } = {},
): string {
  const draftId = SYNTHETIC_DRAFT_ID;
  return JSON.stringify({
    recordId: null,
    draftId,
    values: prefillFromExtraction(extraction),
    attachments: [
      {
        id: SYNTHETIC_STAGED_ID,
        draftId,
        role: 'other',
        mime: 'image/jpeg',
        sha256: 'a'.repeat(64),
        bytes: 100,
        stagedRelPath: `staging/${draftId}/${SYNTHETIC_STAGED_ID}.jpg`,
        stagedThumbRelPath: `staging/${draftId}/thumbs/${SYNTHETIC_STAGED_ID}.jpg`,
      },
    ],
    scan: {
      extraction,
      previewRelPath: `staging/${draftId}/${SYNTHETIC_STAGED_ID}.jpg`,
      stagedId: SYNTHETIC_STAGED_ID,
      // The user's own verdict, absent from a draft written before it existed (ADR-074).
      handwritingOverride: handwriting.override ?? null,
      handwritingAcknowledged: handwriting.acknowledged ?? false,
    },
  });
}
