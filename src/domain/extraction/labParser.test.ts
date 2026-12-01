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
    expect(result.date?.value).toBe('2025-03-07');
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

describe('parseLabReport on a table the engine read column by column', () => {
  /**
   * Apple Vision reports a printed table as blocks: labels, then values, then ranges. This is the
   * shape a real report produced — the recognised text was perfect and the parser found
   * nothing, because no value ever shared a line with its label.
   */
  const BLOCK_TABLE = [
    'Synthetic Diagnostics Laboratory',
    'Camp CBC, EDTA K2 Whole Blood',
    'Haemoglobin (Hb)',
    'Red Blood Cell (RBC) Count',
    'Packed Cell Volume (PCV) / Haematocrit',
    '10.5',
    '5.9H',
    '41.0',
    '11.0-15.0',
    '4.2-5.4',
    '38-46',
    'Unit',
    'Good health starts here',
  ];

  const result = parseLabReport(iosLines(BLOCK_TABLE), { engine: 'apple-vision' });
  const readings = byAnalyte(result.readings);

  it('pairs each label with the value in its own row', () => {
    expect([...readings.keys()].sort()).toEqual(['hematocrit', 'hemoglobin', 'rbc']);
    expect(readings.get('hemoglobin')).toMatchObject({
      value: 10.5,
      referenceLow: 11,
      referenceHigh: 15,
      flag: 'low',
    });
    expect(readings.get('rbc')).toMatchObject({ value: 5.9, flag: 'high' });
    expect(readings.get('hematocrit')).toMatchObject({
      value: 41,
      referenceLow: 38,
      referenceHigh: 46,
      flag: 'normal',
    });
  });

  it('chips a reading whose unit was not printed, because the scale is then unknown', () => {
    expect(readings.get('hemoglobin')?.status).toBe('check');
    expect(readings.get('hemoglobin')?.unit).toBe('g/dL');
  });

  it('leaves a row unpaired rather than inventing a value for it', () => {
    // Three labels, two values: the third label must produce no reading at all.
    const short = parseLabReport(
      iosLines([
        'Haemoglobin (Hb)',
        'Red Blood Cell (RBC) Count',
        'Packed Cell Volume (PCV) / Haematocrit',
        '12.3',
        '4.8',
      ]),
      { engine: 'apple-vision' },
    );
    expect(short.readings.map((reading) => reading.analyteId).sort()).toEqual([
      'hemoglobin',
      'rbc',
    ]);
  });

  it('drops a value the engine merged from two columns instead of guessing', () => {
    const merged = parseLabReport(
      iosLines([
        'Haemoglobin (Hb)',
        'Red Blood Cell (RBC) Count',
        '12.3',
        '4.8.9',
        '11.0-15.0',
        '4.2-5.4',
      ]),
      { engine: 'apple-vision' },
    );
    expect(merged.readings.map((reading) => reading.analyteId)).toEqual(['hemoglobin']);
  });

  it('never reads a phone number as a result, even under a test name', () => {
    // ML Kit interleaves columns: a mobile number can land under "Calcium". A lone label with no
    // range is not a table row, so nothing is paired (a wrong value is worse than none).
    const interleaved = parseLabReport(
      iosLines(['MobileNo', 'Calcium', ':7276463883', 'This test has be', 'UHID']),
      { engine: 'ml-kit' },
    );
    expect(interleaved.readings).toEqual([]);
  });

  it('pairs a lone label when a printed range proves the row', () => {
    const single = parseLabReport(iosLines(['Platelet Count', '240,000.00', '150000-410000']), {
      engine: 'apple-vision',
    });
    expect(single.readings[0]).toMatchObject({
      analyteId: 'platelets',
      value: 240000,
      referenceLow: 150000,
      referenceHigh: 410000,
    });
  });

  it('falls back to the boxes when the engine interleaved the columns', () => {
    // ML Kit's reading order puts a label, then a value from another column, then the next label.
    // Nothing in that order pairs up, but the boxes show which cells share a row.
    const boxed = (text: string, x: number, y: number, width = 0.1) => ({
      text,
      page: 1,
      confidence: 0.9,
      bounds: { x, y, width, height: 0.02 },
    });
    const interleaved = [
      boxed('Haemoglobin (Hb)', 0.05, 0.2, 0.3),
      boxed(': Mr. Synthetic Person', 0.05, 0.15, 0.4),
      boxed('12.3', 0.6, 0.2),
      boxed('Red Blood Cell (RBC) Count', 0.05, 0.25, 0.3),
      boxed('4.8', 0.6, 0.25),
    ];

    const result = parseLabReport(interleaved, { engine: 'ml-kit' });

    expect(result.readings.map((reading) => [reading.analyteId, reading.value])).toEqual([
      ['hemoglobin', 12.3],
      ['rbc', 4.8],
    ]);
  });

  it('still reads the header fields beside the table', () => {
    const withHeader = parseLabReport(
      iosLines([
        'Name',
        ': Mr. Synthetic Person',
        'Collected : 14/Mar/2025 10:15',
        'Dr. A. Synthetic',
        'SYNTHETIC',
        'DIAGNOSTICS®',
        ...BLOCK_TABLE,
      ]),
      { engine: 'apple-vision' },
    );
    expect(withHeader.patientName?.value).toBe('Synthetic Person');
    expect(withHeader.date?.value).toBe('2025-03-14');
    expect(withHeader.doctorName?.value).toBe('Dr. A. Synthetic');
    expect(withHeader.facility?.value).toBe('SYNTHETIC DIAGNOSTICS');
  });
});
