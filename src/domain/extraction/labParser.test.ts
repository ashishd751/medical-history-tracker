/**
 * @jest-environment node
 */
import { findLabelMatches, normalizeOcrLine } from './analytes';
import { parseLabReport } from './labParser';
import {
  androidBlocks,
  iosLines,
  LAB_REPORT_LINES,
  LAB_REPORT_PARAGRAPHS,
  line,
} from './testing/ocrFixtures';
import type { ExtractedReading } from './types';

function byAnalyte(readings: readonly ExtractedReading[]): Map<string, ExtractedReading> {
  return new Map(readings.map((reading) => [reading.analyteId, reading]));
}

describe('parseLabReport on a synthetic printed report (iOS shape)', () => {
  const result = parseLabReport(iosLines(LAB_REPORT_LINES), { engine: 'apple-vision' });
  const readings = byAnalyte(result.readings);

  it('reads the header fields', () => {
    expect(result.kind).toBe('lab_report');
    expect(result.date?.value).toBe('2026-11-02');
    expect(result.patientName?.value).toBe('Synthetic Person');
    expect(result.doctorName?.value).toBe('Dr. A. Synthetic');
    expect(result.facility?.value).toBe('Synthetic Diagnostics Laboratory');
    expect(result.bloodType?.value).toBe('O+');
  });

  it('reads both columns of a two-column row and the wrapped name', () => {
    expect([...readings.keys()].sort()).toEqual([
      'creatinine',
      'fasting-glucose',
      'hba1c',
      'hemoglobin',
      'mcv',
      'platelets',
      'total-cholesterol',
      'wbc',
    ]);
    expect(readings.get('platelets')).toMatchObject({ value: 250, referenceLow: 150 });
    expect(readings.get('mcv')).toMatchObject({ value: 88, unit: 'fL' });
  });

  it('keeps values, units and the document’s own ranges', () => {
    expect(readings.get('hemoglobin')).toMatchObject({
      name: 'Hemoglobin',
      value: 13.5,
      unit: 'g/dL',
      referenceLow: 13,
      referenceHigh: 17,
      flag: 'normal',
      status: 'confident',
    });
    expect(readings.get('fasting-glucose')).toMatchObject({
      value: 92,
      referenceLow: 70,
      referenceHigh: 100,
      flag: 'normal',
    });
  });

  it('honours a printed flag over the range', () => {
    expect(readings.get('hba1c')).toMatchObject({ value: 5.4, flag: 'high' });
  });

  it('converts a printed mmol/L value into the canonical unit, range included', () => {
    const cholesterol = readings.get('total-cholesterol');
    expect(cholesterol?.unit).toBe('mg/dL');
    expect(cholesterol?.value).toBeCloseTo(216.55, 1);
    expect(cholesterol?.referenceHigh).toBeCloseTo(201.08, 1);
    expect(cholesterol?.flag).toBe('high');
  });

  it('keeps the raw line for the review screen', () => {
    expect(readings.get('hemoglobin')?.raw).toContain('Hemoglobin 13.5 g/dL');
  });
});

describe('parseLabReport on the same report (Android paragraph shape)', () => {
  const result = parseLabReport(androidBlocks(LAB_REPORT_PARAGRAPHS), { engine: 'ml-kit' });

  it('finds the same readings with the same values', () => {
    const ios = byAnalyte(
      parseLabReport(iosLines(LAB_REPORT_LINES), { engine: 'apple-vision' }).readings,
    );
    const android = byAnalyte(result.readings);
    expect([...android.keys()].sort()).toEqual([...ios.keys()].sort());
    for (const [id, reading] of android) {
      expect({ id, value: reading.value, unit: reading.unit }).toEqual({
        id,
        value: ios.get(id)?.value,
        unit: ios.get(id)?.unit,
      });
    }
  });

  it('chips a whole block at ML Kit confidence, because 0.8 is below the confident gate', () => {
    expect(result.readings.every((reading) => reading.status === 'check')).toBe(true);
  });
});

describe('the confidence gate inside the lab parser', () => {
  it('drops a reading the engine was not sure about — blank beats wrong', () => {
    const result = parseLabReport([line('Creatinine 1.1 mg/dL 0.6 - 1.3', 0.3)], {
      engine: 'apple-vision',
    });
    expect(result.readings).toEqual([]);
  });

  it('chips a reading whose unit was not printed, and assumes the canonical unit', () => {
    const result = parseLabReport([line('Hemoglobin 135', 0.99)], { engine: 'apple-vision' });
    expect(result.readings[0]).toMatchObject({ unit: 'g/dL', value: 135, status: 'check' });
  });

  it('reports an unknown flag when the document prints no range', () => {
    const result = parseLabReport([line('Hemoglobin 13.5 g/dL', 0.99)], {
      engine: 'apple-vision',
    });
    expect(result.readings[0]?.flag).toBe('unknown');
  });

  it('reads a reading once when a header repeats it', () => {
    const result = parseLabReport(
      [
        line('Hemoglobin 13.5 g/dL 13.0 - 17.0', 0.95),
        line('Hemoglobin 13.5 g/dL 13.0 - 17.0', 0.95),
      ],
      { engine: 'apple-vision' },
    );
    expect(result.readings).toHaveLength(1);
  });
});

describe('label matching', () => {
  it('normalises punctuation but keeps decimals and hyphens', () => {
    expect(normalizeOcrLine('HbA1c : 5.4 % (4.0–5.6)')).toBe('hba1c 5.4 % 4.0-5.6');
    expect(normalizeOcrLine('Non-HDL  L')).toBe('non-hdl l');
  });

  it('only matches a label on word boundaries', () => {
    const ids = findLabelMatches('salt 5 g').map((match) => match.analyte.id);
    expect(ids).not.toContain('alt');
    const free = findLabelMatches('ft3 3.1 pg/ml').map((match) => match.analyte.id);
    expect(free).toEqual(['free-t3']);
  });

  it('prefers the longer label where two overlap', () => {
    const ids = findLabelMatches('hba1c 5.4 %').map((match) => match.analyte.id);
    expect(ids).toEqual(['hba1c']);
  });
});
