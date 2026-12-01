/**
 * @jest-environment node
 */
import { normalizeFrequency, readDurationDays } from './frequency';
import { parseDrugLine, parsePrescription } from './prescriptionParser';
import { androidBlocks, iosLines, line, PRESCRIPTION_LINES } from './testing/ocrFixtures';

describe('parsePrescription on a synthetic printed prescription', () => {
  const result = parsePrescription(iosLines(PRESCRIPTION_LINES), { engine: 'apple-vision' });
  const names = result.medications.map((medication) => medication.name.value);

  it('reads every drug line in order', () => {
    expect(result.kind).toBe('prescription');
    expect(names).toEqual(['Metformin', 'Amoxicillin', 'Cough', 'Atorvastatin', 'Vitamin D']);
  });

  it('reads strength, form, frequency and duration', () => {
    expect(result.medications[0]).toMatchObject({
      strength: '500 mg',
      form: 'tablet',
      frequency: { value: 'twice a day' },
      durationDays: 30,
    });
    expect(result.medications[1]).toMatchObject({
      form: 'capsule',
      frequency: { value: 'three times a day' },
      durationDays: 5,
    });
    expect(result.medications[2]).toMatchObject({
      form: 'syrup',
      strength: '5 ml',
      frequency: { value: 'at bedtime' },
      durationDays: 7,
    });
  });

  it('normalises a 0-0-1 pattern and keeps the printed token', () => {
    expect(result.medications[3]).toMatchObject({
      frequency: { value: 'at night' },
      notes: ['printed as 0-0-1'],
      durationDays: 90,
    });
  });

  it('reads a weekly dose and its eight-week course in days', () => {
    expect(result.medications[4]).toMatchObject({
      frequency: { value: 'once a week' },
      durationDays: 56,
    });
  });

  it('reads the doctor and the date', () => {
    expect(result.doctorName?.value).toBe('Dr. B. Synthetic');
    expect(result.date?.value).toBe('2026-11-05');
  });

  it('produces no readings', () => {
    expect(result.readings).toEqual([]);
  });
});

describe('parsePrescription in the Android block shape', () => {
  it('finds the same drugs when the lines arrive inside paragraphs', () => {
    const paragraphs = [
      'Synthetic Family Clinic\nDr. B. Synthetic, MBBS',
      'Date : 05/11/2026\nPatient Name : Synthetic Person',
      'Rx\n1. Tab Metformin 500 mg BD x 30 days\n2. Cap Amoxicillin 250 mg TDS x 5 days',
      '3. Syp Cough 5 ml HS x 7 days\n4. Tab Atorvastatin 10 mg 0-0-1 x 90 days',
      '5. Tab Vitamin D 60000 IU weekly x 8 weeks',
    ];
    const result = parsePrescription(androidBlocks(paragraphs), { engine: 'ml-kit' });
    expect(result.medications.map((medication) => medication.name.value)).toEqual([
      'Metformin',
      'Amoxicillin',
      'Cough',
      'Atorvastatin',
      'Vitamin D',
    ]);
    // 0.8 is below ML Kit's confident gate, so every drug name carries a chip.
    expect(result.medications.every((medication) => medication.name.status === 'check')).toBe(true);
  });
});

describe('the prescription gate', () => {
  it('drops a drug the engine was not sure about', () => {
    const result = parsePrescription([line('Tab Metformin 500 mg BD', 0.2)], {
      engine: 'apple-vision',
    });
    expect(result.medications).toEqual([]);
  });

  it('drops a line with no readable name rather than pre-filling a form word', () => {
    expect(parseDrugLine('Tab 500 mg BD', 'apple-vision', 0.95)).toBeNull();
  });

  it('does not treat a dressing instruction as a drug', () => {
    expect(parseDrugLine('Apply on the area twice daily', 'apple-vision', 0.95)).toBeNull();
  });
});

describe('normalizeFrequency', () => {
  it('maps the common codes to words', () => {
    expect(normalizeFrequency('Tab X 500 mg OD')).toMatchObject({ words: 'once a day', raw: 'OD' });
    expect(normalizeFrequency('Cap Y TDS x 5 days')).toMatchObject({ words: 'three times a day' });
    expect(normalizeFrequency('Tab Z QID')).toMatchObject({ words: 'four times a day' });
    expect(normalizeFrequency('Syp Q SOS')).toMatchObject({ words: 'as needed' });
    expect(normalizeFrequency('Tab R HS')).toMatchObject({ words: 'at bedtime' });
  });

  it('reads the three-slot dose pattern', () => {
    expect(normalizeFrequency('Tab A 1-0-1')).toMatchObject({ words: 'morning and night' });
    expect(normalizeFrequency('Tab B 1-1-1')).toMatchObject({ words: 'three times a day' });
    expect(normalizeFrequency('Tab C 2-0-1')).toMatchObject({
      words: 'twice in the morning and night',
    });
    expect(normalizeFrequency('Tab D 0-0-0')).toBeNull();
  });

  it('ignores an ordinary word that looks like a code', () => {
    expect(normalizeFrequency('Apply on the affected area')).toBeNull();
  });
});

describe('readDurationDays', () => {
  it('reads days, weeks and months', () => {
    expect(readDurationDays('x 5 days')).toBe(5);
    expect(readDurationDays('for 2 weeks')).toBe(14);
    expect(readDurationDays('1 month')).toBe(30);
  });

  it('ignores a strength', () => {
    expect(readDurationDays('500 mg po')).toBeNull();
  });
});
