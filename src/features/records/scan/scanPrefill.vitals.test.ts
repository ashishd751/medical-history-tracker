/**
 * @jest-environment node
 */
import type { ExtractionResult } from '@/domain';

import { prefillFromExtraction } from './scanPrefill';
import { syntheticExtraction } from './testing/scanFixtures';

describe('prefillFromExtraction and vitals (ADR-070)', () => {
  const withVitals = (vitals: ExtractionResult['vitals']): ExtractionResult => ({
    ...syntheticExtraction(),
    vitals,
  });

  it('fills the vitals section in metric', () => {
    const values = prefillFromExtraction(
      withVitals({
        systolic: { value: 130, confidence: 0.9, status: 'confident' },
        diastolic: { value: 80, confidence: 0.9, status: 'confident' },
        pulse: { value: 72, confidence: 0.9, status: 'confident' },
        weightKg: { value: 70, confidence: 0.9, status: 'confident' },
        heightCm: { value: 170, confidence: 0.9, status: 'check' },
      }),
    );
    expect(values).toMatchObject({
      systolic: '130',
      diastolic: '80',
      pulse: '72',
      weight: '70',
      height: '170',
    });
  });

  it('converts to the user’s display units, so the labelled field is not off by a factor', () => {
    const values = prefillFromExtraction(
      withVitals({
        systolic: null,
        diastolic: null,
        pulse: null,
        weightKg: { value: 70, confidence: 0.9, status: 'confident' },
        heightCm: { value: 170, confidence: 0.9, status: 'confident' },
      }),
      'imperial',
    );
    // 70 kg is 154.3 lb; 170 cm is 66.9 in.
    expect(values.weight).toBe('154.3');
    expect(values.height).toBe('66.9');
    expect(values.systolic).toBe('');
  });

  it('leaves the section empty when the document states no vitals', () => {
    const values = prefillFromExtraction(withVitals(null));
    expect(values).toMatchObject({
      systolic: '',
      diastolic: '',
      pulse: '',
      weight: '',
      height: '',
    });
  });
});
