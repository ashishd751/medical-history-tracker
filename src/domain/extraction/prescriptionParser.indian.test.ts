/**
 * @jest-environment node
 */
import { parseDrugLine, parsePrescription } from './prescriptionParser';
import type { OcrLine } from './types';

/**
 * The shape a real Indian prescription has, taken from the layout the owner's samples show: a drug on
 * one line (`1. CROCIN DROPS`), its dosage on the next, and headings mixed in.
 */
const INDIAN_PRESCRIPTION: readonly string[] = [
  'Vitals: Weight: 4.645 Kg, Height: 61 Cms',
  'Rx',
  'Medicine/Dosage',
  'Duration',
  '1. CROCIN DROPS',
  '8 - Drop - Morning - 8 - Drop - Afternoon - 8 - Drop - Night',
  '2. CARMICIDE PAED LIQUID',
  '2.5 ml - Liquid - Morning - 2.5 ml - Liquid - Night',
  '3. BONNISAN DROPS',
  '10 - Drop - Morning - 10 - Drop - Night',
  'Dietary Advice: Mothers milk is the best food',
];

const lines = (texts: readonly string[]): OcrLine[] =>
  texts.map((text, index) => ({
    text,
    page: 1,
    confidence: 0.95,
    bounds: { x: 0.1, y: index * 0.05, width: 0.8, height: 0.02 },
  }));

describe('parseDrugLine on the Indian shape', () => {
  it('reads a brand followed by a dose form', () => {
    const medication = parseDrugLine('1. CROCIN DROPS', 'apple-vision', 0.95);
    // The formulary's spelling differs only in case, so the printed spelling is kept (ADR-069).
    expect(medication?.name.value.toUpperCase()).toBe('CROCIN');
    expect(medication?.form).toBe('drops');
  });

  it('reads a branded liquid', () => {
    const medication = parseDrugLine('2. CARMICIDE PAED LIQUID', 'apple-vision', 0.95);
    expect(medication?.name.value.toUpperCase()).toBe('CARMICIDE PAED');
    expect(medication?.form).toBe('liquid');
  });

  it('accepts a drug the formulary knows even with no dose form on the line', () => {
    expect(parseDrugLine('3. Crocin', 'apple-vision', 0.95)?.name.value.toUpperCase()).toBe(
      'CROCIN',
    );
  });

  it('refuses a time of day and a sentence, even as list items', () => {
    expect(parseDrugLine('- Night', 'apple-vision', 0.95)).toBeNull();
    expect(
      parseDrugLine('5. High levels (More than or equal to 150 mg/dL)', 'apple-vision', 0.95),
    ).toBeNull();
  });

  it('still refuses a heading', () => {
    expect(parseDrugLine('Medicine/Dosage', 'apple-vision', 0.95)).toBeNull();
    expect(
      parseDrugLine('Dietary Advice: Mothers milk is the best food', 'apple-vision', 0.95),
    ).toBeNull();
    expect(parseDrugLine('Duration', 'apple-vision', 0.95)).toBeNull();
  });
});

describe('parsePrescription on the Indian shape', () => {
  const result = parsePrescription(lines(INDIAN_PRESCRIPTION), { engine: 'apple-vision' });

  it('puts every drug on the form', () => {
    const names = result.medications.map((medication) => medication.name.value.toUpperCase());
    expect(names).toContain('CROCIN');
    expect(names).toContain('CARMICIDE PAED');
    expect(names).toContain('BONNISAN');
    expect(names).toHaveLength(3);
  });

  it('takes the dose and frequency from the line underneath', () => {
    const crocin = result.medications[0];
    expect(crocin?.dose).toBe('8 drops');
    expect(crocin?.frequency?.value).toBe('three times a day');
  });

  it('reads a twice-a-day liquid', () => {
    const carmicide = result.medications[1];
    expect(carmicide?.dose).toBe('2.5 ml');
    expect(carmicide?.frequency?.value).toBe('twice a day');
  });

  it('leaves the vitals it can read, and keeps the whole text', () => {
    expect(result.vitals?.weightKg?.value).toBe(4.645);
    expect(result.vitals?.heightCm?.value).toBe(61);
    expect(result.text).toContain('CROCIN DROPS');
  });
});
