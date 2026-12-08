/**
 * @jest-environment node
 */
import {
  assessHandwriting,
  dictionaryHitRate,
  effectiveHandwriting,
  lineIrregularity,
} from './handwriting';
import type { OcrBounds, OcrLine } from './types';

interface LineOptions {
  readonly confidence?: number;
  readonly height?: number;
}

/** One line as either engine reports it, with a box whose height the caller controls. */
function line(text: string, { confidence = 0.95, height = 0.02 }: LineOptions = {}): OcrLine {
  const bounds: OcrBounds = { x: 0.1, y: 0.1, width: 0.6, height };
  return { text, page: 1, confidence, bounds };
}

/** A printed page: real words, even line heights. */
const printedLab = (): OcrLine[] => [
  line('Patient Name Synthetic Person'),
  line('Date 07/03/2025'),
  line('Blood Report'),
  line('Hemoglobin 13.5 g/dL'),
  line('Tablet Metformin 500 mg'),
  line('Dose twice daily'),
];

/** A handwritten page as an engine sees it: most tokens are guesses, the baseline wanders. */
const handwritten = (): OcrLine[] => [
  line('Metformln 5oO mg', { confidence: 0.62, height: 0.02 }),
  line('Arnoxcilin', { confidence: 0.58, height: 0.046 }),
  line('Tb Atorvasttin', { confidence: 0.61, height: 0.014 }),
  line('Tak teice dait', { confidence: 0.6, height: 0.05 }),
  line('Patjent Synthtk', { confidence: 0.64, height: 0.028 }),
];

describe('dictionaryHitRate', () => {
  it('is high on a printed page and low on a garbled one', () => {
    const printed = dictionaryHitRate(printedLab());
    const scrawled = dictionaryHitRate(handwritten());
    expect(printed.rate).toBeGreaterThan(0.8);
    expect(scrawled.rate).toBeLessThan(0.55);
    expect(scrawled.examined).toBeGreaterThan(4);
  });

  it('counts a formulary drug name as known', () => {
    expect(dictionaryHitRate([line('metformin')]).rate).toBe(1);
  });

  it('reports nothing measured for a page of punctuation', () => {
    expect(dictionaryHitRate([line('12/34')])).toEqual({ rate: null, examined: 0 });
  });
});

describe('lineIrregularity', () => {
  it('is zero for even lines and high for wandering ones', () => {
    expect(lineIrregularity(printedLab())).toBe(0);
    expect(lineIrregularity(handwritten())).toBeGreaterThan(0.25);
  });

  it('refuses to measure fewer than four boxes', () => {
    expect(lineIrregularity([line('one'), line('two'), line('three')])).toBeNull();
  });
});

describe('assessHandwriting', () => {
  it('clears a printed lab report', () => {
    const result = assessHandwriting({
      lines: printedLab(),
      engine: 'apple-vision',
      kind: 'lab_report',
    });
    expect(result.likely).toBe(false);
    expect(result.reasons).toEqual([]);
  });

  it('flags a garbled page through the dictionary signal', () => {
    const result = assessHandwriting({
      lines: handwritten(),
      engine: 'apple-vision',
      kind: 'lab_report',
    });
    expect(result.likely).toBe(true);
    expect(result.reasons).toContain('dictionary');
    expect(result.reasons).toContain('irregularity');
  });

  it('adds confidence as evidence on Android only', () => {
    const android = assessHandwriting({
      lines: handwritten(),
      engine: 'ml-kit',
      kind: 'lab_report',
    });
    const apple = assessHandwriting({
      lines: handwritten(),
      engine: 'apple-vision',
      kind: 'lab_report',
    });
    expect(android.reasons).toContain('confidence');
    // Apple Vision's confidence is not a classifier, so it is ignored rather than half-trusted.
    expect(apple.reasons).not.toContain('confidence');
  });

  it('treats a prescription as handwriting-likely unless it reads cleanly', () => {
    // Every word known, even lines, a confident read: this one is clearly printed and is cleared.
    const clearlyPrinted = assessHandwriting({
      lines: [line('Tablet Metformin 500 mg'), line('Dose twice daily'), line('Take after food')],
      engine: 'apple-vision',
      kind: 'prescription',
    });
    expect(clearlyPrinted.likely).toBe(false);

    // The same page with words the dictionaries do not know cannot show it is printed, so the
    // fallback warns rather than staying quiet.
    const doubtful = assessHandwriting({
      lines: [
        line('Tablet Metformin 500 mg'),
        line('Dr Synthia Qwerty'),
        line('Asdfgh Zxcvbn Qwerty'),
        line('Plokm Ijuhb'),
      ],
      engine: 'apple-vision',
      kind: 'prescription',
    });
    expect(doubtful.likely).toBe(true);
    expect(doubtful.reasons).toContain('prescription-fallback');
  });

  it('lets the user override decide, in both directions', () => {
    const forcedOn = assessHandwriting({
      lines: printedLab(),
      engine: 'apple-vision',
      kind: 'lab_report',
      userOverride: true,
    });
    expect(forcedOn.likely).toBe(true);
    expect(forcedOn.reasons).toContain('user-override');

    const forcedOff = assessHandwriting({
      lines: handwritten(),
      engine: 'ml-kit',
      kind: 'prescription',
      userOverride: false,
    });
    expect(forcedOff.likely).toBe(false);
    // The signals are still reported, so the UI can say why it would have warned.
    expect(forcedOff.signals.dictionaryHitRate).toBeLessThan(0.55);
  });

  it('does not judge a page with almost no words', () => {
    const result = assessHandwriting({
      lines: [line('Tab A'), line('Cap B')],
      engine: 'apple-vision',
      kind: 'lab_report',
    });
    expect(result.likely).toBe(false);
    expect(result.signals.wordsExamined).toBeLessThan(5);
  });
});

describe('effectiveHandwriting', () => {
  it('lets the user decide, in both directions, and falls back to the detector', () => {
    // The switch is authoritative: the detector's verdict only decides while the user is silent.
    expect(effectiveHandwriting(true, false)).toBe(false);
    expect(effectiveHandwriting(false, true)).toBe(true);
    expect(effectiveHandwriting(true, null)).toBe(true);
    expect(effectiveHandwriting(false, null)).toBe(false);
    // A draft written before the verdict existed, or a file nobody read.
    expect(effectiveHandwriting(null, null)).toBe(false);
    expect(effectiveHandwriting(undefined, null)).toBe(false);
    expect(effectiveHandwriting(undefined, true)).toBe(true);
  });
});
