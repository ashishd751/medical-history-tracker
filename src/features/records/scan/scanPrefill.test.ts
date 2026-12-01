import { prefillFromExtraction, previewRelPathFor } from './scanPrefill';
import { syntheticExtraction } from './testing/scanFixtures';

const scanned = syntheticExtraction();

describe('prefillFromExtraction', () => {
  it('maps a lab report onto the record form', () => {
    const values = prefillFromExtraction(scanned);

    expect(values.kind).toBe('lab_test');
    expect(values.date).toBe('2026-11-02');
    expect(values.doctorName).toBe('Dr. A. Synthetic');
    // The gate rejected the facility; nothing invents one.
    expect(values.facility).toBe('');
    expect(values.readings).toEqual([
      {
        name: 'Hemoglobin',
        value: '13.5',
        unit: 'g/dL',
        refLow: '13',
        refHigh: '17',
        flag: 'normal',
        source: 'ocr',
        scanKey: 'reading.0',
      },
      {
        name: 'Platelets',
        value: '250',
        unit: '10^3/µL',
        refLow: '150',
        refHigh: '410',
        flag: 'normal',
        source: 'ocr',
        scanKey: 'reading.1',
      },
    ]);
    expect(values.medications[0]).toMatchObject({
      name: 'Syntheticmed',
      dose: '1 tablet',
      frequency: 'twice a day',
      duration: '30 days',
      source: 'ocr',
      // The row carries the key its chips are filed under, so a deletion cannot move them (ADR-066).
      scanKey: 'medication.0',
    });
  });

  it('falls back to today and a readable title when the document gave no date', () => {
    const values = prefillFromExtraction(syntheticExtraction({ date: null, kind: 'other' }));
    expect(values.title).toBe('Other');
    expect(values.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('maps the document kind onto a record kind', () => {
    expect(prefillFromExtraction({ ...scanned, kind: 'prescription' }).kind).toBe('doctor_visit');
    expect(prefillFromExtraction({ ...scanned, kind: 'lab_report' }).kind).toBe('lab_test');
    expect(prefillFromExtraction({ ...scanned, kind: 'other' }).kind).toBe('other');
  });
});

describe('previewRelPathFor', () => {
  const staged = {
    id: 'a1',
    draftId: 'd1',
    role: 'other' as const,
    mime: 'image/jpeg' as const,
    sha256: 'a'.repeat(64),
    bytes: 1,
    stagedRelPath: 'staging/d1/a1.jpg',
    stagedThumbRelPath: 'staging/d1/thumbs/a1.jpg',
  };

  it('shows an image at full size', () => {
    expect(previewRelPathFor(staged)).toBe('staging/d1/a1.jpg');
  });

  it('shows a PDF as its already-rendered first page', () => {
    expect(previewRelPathFor({ ...staged, mime: 'application/pdf' })).toBe(
      'staging/d1/thumbs/a1.jpg',
    );
  });

  it('has nothing to show without a staged file', () => {
    expect(previewRelPathFor(undefined)).toBeNull();
  });
});
