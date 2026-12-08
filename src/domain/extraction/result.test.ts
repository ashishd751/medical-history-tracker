/**
 * @jest-environment node
 */
import { parseExtractionResult } from './result';
import type { ExtractionResult } from './types';

const result: ExtractionResult = {
  kind: 'prescription',
  engine: 'apple-vision',
  pageCount: 2,
  date: { value: '2026-11-02', confidence: 0.92, status: 'confident' },
  patientName: null,
  doctorName: { value: 'Dr Synthetic', confidence: 0.6, status: 'check' },
  facility: null,
  vitals: null,
  bloodType: null,
  readings: [],
  medications: [
    {
      name: { value: 'Amoxicillin', confidence: 0.95, status: 'confident' },
      nameCandidates: [],
      readAs: null,
      strength: '500 mg',
      form: 'capsule',
      dose: null,
      frequency: { value: 'three times a day', confidence: 0.88, status: 'confident' },
      durationDays: 5,
      notes: ['printed as TDS'],
      raw: 'Cap Amoxicillin 500 mg TDS x 5 days',
    },
  ],
  text: 'Cap Amoxicillin 500 mg TDS x 5 days',
  handwriting: null,
};

describe('the extraction schema', () => {
  it('round-trips what the parsers produce', () => {
    expect(parseExtractionResult(JSON.stringify(result))).toEqual(result);
  });

  it('defaults the handwriting verdict to null for a draft written before it existed (ADR-074)', () => {
    const withoutField: Record<string, unknown> = { ...result };
    delete withoutField.handwriting;
    expect(parseExtractionResult(JSON.stringify(withoutField))?.handwriting).toBeNull();
  });

  it('keeps a recorded handwriting verdict, and refuses one it cannot believe', () => {
    const verdict = { likely: true, score: 0.83, reasons: ['dictionary', 'irregularity'] };
    expect(
      parseExtractionResult(JSON.stringify({ ...result, handwriting: verdict }))?.handwriting,
    ).toEqual(verdict);
    expect(
      parseExtractionResult(JSON.stringify({ ...result, handwriting: { ...verdict, score: 1.4 } })),
    ).toBeNull();
  });

  it('is null for a draft that is not an extraction', () => {
    expect(parseExtractionResult('not json')).toBeNull();
    expect(parseExtractionResult('null')).toBeNull();
    expect(parseExtractionResult(JSON.stringify({ ...result, kind: 'handwriting' }))).toBeNull();
    expect(parseExtractionResult(JSON.stringify({ ...result, pageCount: -1 }))).toBeNull();
  });

  it('refuses a confidence outside 0..1 and a status it does not know', () => {
    const medication = result.medications[0];
    if (!medication) throw new Error('fixture is missing its medication');
    const badConfidence = { ...medication.name, confidence: 1.5 };
    expect(
      parseExtractionResult(
        JSON.stringify({
          ...result,
          medications: [{ ...medication, name: badConfidence }],
        }),
      ),
    ).toBeNull();
    const badStatus = { ...medication.name, status: 'maybe' };
    expect(
      parseExtractionResult(
        JSON.stringify({ ...result, medications: [{ ...medication, name: badStatus }] }),
      ),
    ).toBeNull();
  });
});
