/**
 * @jest-environment node
 */
import { classifyDocument } from './classifier';
import {
  androidBlocks,
  iosLines,
  LAB_REPORT_LINES,
  line,
  PRESCRIPTION_LINES,
} from './testing/ocrFixtures';

describe('classifyDocument', () => {
  it('recognises a printed lab report from its vocabulary, ranges and dictionary hits', () => {
    const result = classifyDocument(iosLines(LAB_REPORT_LINES));
    expect(result.kind).toBe('lab_report');
    expect(result.scores.lab_report).toBeGreaterThan(result.scores.prescription);
  });

  it('recognises a printed prescription from its form words and codes', () => {
    const result = classifyDocument(iosLines(PRESCRIPTION_LINES));
    expect(result.kind).toBe('prescription');
    expect(result.scores.prescription).toBeGreaterThan(result.scores.lab_report);
  });

  it('classifies the same documents identically from paragraph blocks', () => {
    expect(classifyDocument(androidBlocks(['Tab Metformin 500 mg BD x 30 days'])).kind).toBe(
      'prescription',
    );
    expect(classifyDocument(androidBlocks(['Hemoglobin 13.5 g/dL 13.0 - 17.0'])).kind).toBe(
      'lab_report',
    );
  });

  it('says other for a document it cannot place', () => {
    expect(classifyDocument([]).kind).toBe('other');
    expect(classifyDocument([line('A receipt for 250 rupees')]).kind).toBe('other');
  });

  it('says other rather than guessing when the evidence is balanced', () => {
    // One lab word and one prescription word, with no dictionary hit between them.
    const result = classifyDocument([line('Specimen for Rx')]);
    expect(result.kind).toBe('other');
    expect(Math.abs(result.scores.lab_report - result.scores.prescription)).toBeLessThanOrEqual(1);
  });

  it('lets a dictionary hit break a tie towards a lab report', () => {
    // `Hemoglobin` is both a keyword and a dictionary label, which only a report prints.
    const result = classifyDocument([line('Tab Hemoglobin')]);
    expect(result.kind).toBe('lab_report');
  });
});
