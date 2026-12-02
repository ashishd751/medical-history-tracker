/**
 * @jest-environment node
 */
import {
  capOcrText,
  fieldFrom,
  MAX_OCR_TEXT_LENGTH,
  pendingCheckKeys,
  pendingKeysRemaining,
  rowScanKey,
  rowScanKeyOf,
} from './fields';
import {
  DEFAULT_THRESHOLDS,
  ENGINE_THRESHOLDS,
  gateConfidence,
  meanConfidence,
} from './thresholds';
import type { ExtractionResult } from './types';
import { OCR_ENGINE_IDS } from './types';

describe('the confidence gate', () => {
  it('pre-fills without a chip at or above the confident threshold', () => {
    expect(gateConfidence(0.85, 'apple-vision')).toBe('confident');
    expect(gateConfidence(1, 'ml-kit')).toBe('confident');
  });

  it('pre-fills with a chip between the two thresholds', () => {
    expect(gateConfidence(0.84, 'apple-vision')).toBe('check');
    expect(gateConfidence(0.5, 'ml-kit')).toBe('check');
  });

  it('leaves the field blank below the check threshold — blank beats wrong', () => {
    expect(gateConfidence(0.49, 'apple-vision')).toBe('blank');
    expect(gateConfidence(0, 'ml-kit')).toBe('blank');
  });

  it('chips a value the engine gave no confidence for', () => {
    expect(gateConfidence(null, 'apple-vision')).toBe('check');
    expect(gateConfidence(Number.NaN, 'ml-kit')).toBe('check');
  });

  it('clamps a confidence outside 0..1 instead of trusting it', () => {
    expect(gateConfidence(1.4, 'ml-kit')).toBe('confident');
    expect(gateConfidence(-1, 'ml-kit')).toBe('blank');
  });

  it('uses separate tables per engine, so one can be calibrated alone', () => {
    for (const engine of OCR_ENGINE_IDS) {
      expect(ENGINE_THRESHOLDS[engine]).toBeDefined();
      expect(ENGINE_THRESHOLDS[engine].check).toBeLessThan(ENGINE_THRESHOLDS[engine].confident);
    }
    // 0.6 is a chip under the default gate and a confident value under a calibrated one.
    expect(gateConfidence(0.6, 'ml-kit')).toBe('check');
    expect(gateConfidence(0.6, 'ml-kit', { confident: 0.55, check: 0.4 })).toBe('confident');
  });

  it('has the handoff’s starting values', () => {
    expect(DEFAULT_THRESHOLDS).toEqual({ confident: 0.85, check: 0.5 });
  });
});

describe('meanConfidence', () => {
  it('averages the lines that carry a confidence', () => {
    expect(
      meanConfidence([
        { text: 'a', page: 1, confidence: 0.9, bounds: null },
        { text: 'b', page: 1, confidence: null, bounds: null },
        { text: 'c', page: 1, confidence: 0.7, bounds: null },
      ]),
    ).toBeCloseTo(0.8);
  });

  it('is null when the engine gave none', () => {
    expect(meanConfidence([{ text: 'a', page: 1, confidence: null, bounds: null }])).toBeNull();
    expect(meanConfidence([])).toBeNull();
  });
});

describe('fieldFrom', () => {
  it('drops a value below the gate rather than returning an empty field', () => {
    expect(fieldFrom('13.5', 0.2, 'apple-vision')).toBeNull();
  });

  it('tags a mid-confidence value as check and a strong one as confident', () => {
    expect(fieldFrom('13.5', 0.7, 'apple-vision')).toMatchObject({ status: 'check' });
    expect(fieldFrom('13.5', 0.95, 'apple-vision')).toMatchObject({ status: 'confident' });
  });
});

describe('pendingCheckKeys', () => {
  const result: ExtractionResult = {
    kind: 'lab_report',
    engine: 'ml-kit',
    pageCount: 1,
    date: { value: '2026-11-02', confidence: 0.95, status: 'confident' },
    patientName: { value: 'Synthetic Person', confidence: 0.6, status: 'check' },
    doctorName: null,
    facility: null,
    bloodType: null,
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
        confidence: 0.7,
        status: 'check',
        raw: 'Hemoglobin 13.5 g/dL 13.0 - 17.0',
      },
    ],
    medications: [
      {
        name: { value: 'Metformin', confidence: 0.6, status: 'check' },
        nameCandidates: [],
        strength: '500 mg',
        form: 'tablet',
        dose: null,
        frequency: { value: 'twice a day', confidence: 0.9, status: 'confident' },
        durationDays: 30,
        notes: [],
        raw: 'Tab Metformin 500 mg BD x 30 days',
      },
    ],
    text: 'Hemoglobin 13.5 g/dL 13.0 - 17.0',
  };

  it('names every field still needing a look, in form order', () => {
    expect(pendingCheckKeys(result)).toEqual(['patientName', 'medication.0.name', 'reading.0']);
  });

  it('leaves out confirmed and absent fields', () => {
    expect(
      pendingCheckKeys({ ...result, patientName: null, readings: [], medications: [] }),
    ).toEqual([]);
  });

  it('names every pre-filled value when the page is handwriting (D4, ADR-074)', () => {
    const keys = pendingCheckKeys(result, { everyValue: true });

    // The confident date and the confident frequency are chipped too, and the medicine's own row
    // key stands for the strength, form, dose and duration that have no field of their own.
    expect(keys).toEqual([
      'date',
      'patientName',
      'medication.0.name',
      'medication.0.frequency',
      'medication.0',
      'reading.0',
    ]);
    // A field the gate rejected stays absent — and stays blank on the form, which is D4's other half.
    expect(keys).not.toContain('facility');
    expect(keys).not.toContain('doctorName');
  });

  it('counts a doubtful vital, and ignores a confident one (ADR-070)', () => {
    const keys = pendingCheckKeys({
      ...result,
      vitals: {
        weightKg: { value: 70, confidence: 0.7, status: 'check' },
        heightCm: { value: 170, confidence: 0.95, status: 'confident' },
        systolic: null,
        diastolic: null,
        pulse: null,
      },
    });
    expect(keys).toContain('vital.weight');
    expect(keys).not.toContain('vital.height');
  });

  it('mints row keys from the same helper the form row carries', () => {
    expect(rowScanKey('reading', 2)).toBe('reading.2');
    expect(rowScanKey('medication', 11)).toBe('medication.11');
    // Both halves of a medication row belong to the one key on the form row.
    expect(rowScanKeyOf('medication.0.name')).toBe('medication.0');
    expect(rowScanKeyOf('medication.0.frequency')).toBe('medication.0');
    expect(rowScanKeyOf('reading.7')).toBe('reading.7');
    // Header keys belong to no row.
    expect(rowScanKeyOf('date')).toBeNull();
    expect(rowScanKeyOf('bloodType')).toBeNull();
  });
});

describe('pendingKeysRemaining', () => {
  const initial = ['patientName', 'medication.0.name', 'medication.0.frequency', 'reading.1'];

  it('drops a key the user confirmed', () => {
    expect(
      pendingKeysRemaining(initial, ['reading.1'], new Set(['medication.0', 'reading.1'])),
    ).toEqual(['patientName', 'medication.0.name', 'medication.0.frequency']);
  });

  it('drops the keys of a row the user deleted, and keeps the rest', () => {
    // Reading 1 was removed: its chip must not survive as a field nobody can see.
    expect(pendingKeysRemaining(initial, [], new Set(['medication.0']))).toEqual([
      'patientName',
      'medication.0.name',
      'medication.0.frequency',
    ]);
  });

  it('keeps a header key, which belongs to no row', () => {
    expect(pendingKeysRemaining(['date', 'doctorName'], [], new Set())).toEqual([
      'date',
      'doctorName',
    ]);
  });
});

describe('capOcrText', () => {
  it('keeps a report that fits', () => {
    expect(capOcrText('line one\r\nline two  ')).toBe('line one\nline two');
  });

  it('truncates a pathological page and says so', () => {
    const capped = capOcrText('x'.repeat(MAX_OCR_TEXT_LENGTH + 500));
    expect(capped).toHaveLength(MAX_OCR_TEXT_LENGTH);
    expect(capped.endsWith('…')).toBe(true);
  });
});
