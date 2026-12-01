/**
 * @jest-environment node
 */
import {
  AUTO_SELECT_MARGIN,
  AUTO_SELECT_SCORE,
  damerauLevenshtein,
  formularyRelease,
  formularySize,
  matchDrugName,
  normaliseDrugToken,
  resetFormularyCache,
  selectIfConfident,
} from './matcher';

describe('normaliseDrugToken', () => {
  it('drops the dose form, the strength and the punctuation', () => {
    expect(normaliseDrugToken('Tab. Metformin 500 mg')).toBe('metformin');
    expect(normaliseDrugToken('SYP AMOXYCILLIN 250MG/5ML')).toBe('amoxycillin');
    expect(normaliseDrugToken('Cap.  Omeprazole 20 mg. SR')).toBe('omeprazole');
  });

  it('keeps a hyphen inside a name and collapses the rest', () => {
    expect(normaliseDrugToken('Co-amoxiclav  625mg')).toBe('co-amoxiclav');
  });

  it('returns nothing usable for a token that is not a name', () => {
    expect(normaliseDrugToken('500 mg')).toBe('');
    expect(normaliseDrugToken('1234')).toBe('1234');
  });
});

describe('damerauLevenshtein', () => {
  it('counts a transposition as one edit, not two', () => {
    expect(damerauLevenshtein('metformin', 'metfromin')).toBe(1);
    expect(damerauLevenshtein('metformin', 'metformin')).toBe(0);
  });

  it('handles the empty side and a plain substitution', () => {
    expect(damerauLevenshtein('', 'abc')).toBe(3);
    expect(damerauLevenshtein('abc', '')).toBe(3);
    expect(damerauLevenshtein('abc', 'abd')).toBe(1);
  });
});

describe('matchDrugName', () => {
  beforeAll(() => resetFormularyCache());

  it('bundles the prescribable subset', () => {
    expect(formularySize()).toBeGreaterThan(10_000);
    expect(formularyRelease()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('takes an exact name as read', () => {
    const match = matchDrugName('Metformin');
    expect(match.selected).toBe('metformin');
    expect(match.candidates[0]).toEqual({ name: 'metformin', score: 1 });
  });

  it('bridges an international generic name to the US spelling', () => {
    expect(matchDrugName('Paracetamol').selected).toBe('acetaminophen');
    expect(matchDrugName('Salbutamol 100 mcg').selected).toBe('albuterol');
    expect(matchDrugName('Frusemide').selected).toBe('furosemide');
  });

  it('offers the top three for a name the engine mangled, and does not auto-select a short one', () => {
    const match = matchDrugName('Metformln');
    expect(match.candidates.length).toBeLessThanOrEqual(3);
    expect(match.candidates[0]?.name).toBe('metformin');
    // 8 of 9 characters agree, so the score is below the auto-select gate: the user decides.
    expect(match.selected).toBeNull();
  });

  it('auto-selects when one long name is unmistakably the measured one', () => {
    const match = matchDrugName('Hydrochlorothiazid');
    expect(match.candidates[0]?.name).toBe('hydrochlorothiazide');
    expect(match.selected).toBe('hydrochlorothiazide');
  });

  it('survives a transposition', () => {
    const match = matchDrugName('Amoxciillin');
    expect(match.candidates.map((candidate) => candidate.name)).toContain('amoxicillin');
  });

  it('offers nothing for a token too short to be a name', () => {
    expect(matchDrugName('ab').candidates).toHaveLength(0);
    expect(matchDrugName('5').candidates).toHaveLength(0);
  });

  it('offers nothing for a word that shares no trigram with any drug', () => {
    expect(matchDrugName('Qwxzvbnm').candidates).toHaveLength(0);
  });
});

describe('selectIfConfident', () => {
  it('needs the best score to clear the gate', () => {
    expect(selectIfConfident([{ name: 'a', score: AUTO_SELECT_SCORE - 0.01 }])).toBeNull();
    expect(selectIfConfident([{ name: 'a', score: AUTO_SELECT_SCORE }])).toBe('a');
  });

  it('needs the best to lead the runner-up by the margin', () => {
    const close = [
      { name: 'first', score: 0.97 },
      { name: 'second', score: 0.97 - AUTO_SELECT_MARGIN + 0.01 },
    ];
    expect(selectIfConfident(close)).toBeNull();
    const clear = [
      { name: 'first', score: 0.97 },
      { name: 'second', score: 0.97 - AUTO_SELECT_MARGIN },
    ];
    expect(selectIfConfident(clear)).toBe('first');
  });

  it('has nothing to select from an empty list', () => {
    expect(selectIfConfident([])).toBeNull();
  });
});
