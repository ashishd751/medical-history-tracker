/**
 * @jest-environment node
 */
import { extractPrescriptionSection } from './prescriptionText';
import type { OcrLine } from './types';

const lines = (texts: readonly string[]): OcrLine[] =>
  texts.map((text, index) => ({
    text,
    page: 1,
    confidence: 0.95,
    bounds: { x: 0.1, y: index * 0.05, width: 0.8, height: 0.02 },
  }));

/** The owner's scanned page: letterhead, patient block, the Rx list, then advice and footers. */
const PAGE: readonly string[] = [
  "Children's Clinic",
  'Flat No. 12, Second Floor, Gandharva Apartment',
  'Gulawani Maharaj Road, Erandwana, Pune - 411004',
  'Dr. Rashmi Gapchup',
  'For Appointments: 7350000358',
  'Vitals: Birth-Weight: 2.89 Kg, Weight: 6.75 Kg, Height: 65 Cms',
  'Rx',
  'Medicine/Dosage',
  '1. GLYCERIN SUPPOSITORY',
  '1 - Fingertip - If Required',
  '2. ESSENTA D',
  '10 - Drop - Morning',
  'Duration',
  'Dietary Advice: Mothers milk is the best food',
  'Next Appointment: 04 Jun 2026',
  'Trustee: Childrens Liver Trust',
];

describe('extractPrescriptionSection', () => {
  it('keeps the medicines and leaves the letterhead, the footers and the advice out', () => {
    const section = extractPrescriptionSection(lines(PAGE));
    expect(section).toContain('1. GLYCERIN SUPPOSITORY');
    expect(section).toContain('10 - Drop - Morning');
    expect(section).not.toContain('Clinic');
    expect(section).not.toContain('Pune');
    expect(section).not.toContain('7350000358');
    expect(section).not.toContain('Dietary Advice');
    expect(section).not.toContain('Trustee');
    // The table's own heading is not part of the prescription either.
    expect(section).not.toContain('Medicine/Dosage');
    expect(section).not.toContain('Duration');
  });

  it('returns nothing when the page has no Rx marker', () => {
    expect(extractPrescriptionSection(lines(['Haemoglobin 13.5 g/dL', 'WBC 7.2']))).toBe('');
  });

  it('starts at the marker and keeps going when a page has no advice line', () => {
    const section = extractPrescriptionSection(
      lines(['Rx', '1. CROCIN DROPS', '8 - Drop - Night']),
    );
    expect(section).toBe('1. CROCIN DROPS\n8 - Drop - Night');
  });
});
