/**
 * @jest-environment node
 */
import { parseDrugLine } from './prescriptionParser';

describe('parseDrugLine and the formulary (ADR-069)', () => {
  it('corrects a name the engine mangled, and keeps what was printed in the notes', () => {
    const medication = parseDrugLine(
      'Tab. Hydrochlorothiazid 25 mg once a day',
      'apple-vision',
      0.95,
    );
    expect(medication?.name).toMatchObject({
      value: 'hydrochlorothiazide',
      status: 'confident',
    });
    expect(medication?.notes).toContain('read as Hydrochlorothiazid');
    expect(medication?.nameCandidates[0]?.name).toBe('hydrochlorothiazide');
  });

  it('keeps a doubtful name as read, chips it, and offers the candidates', () => {
    const medication = parseDrugLine('Tab. Metformln 500 mg twice a day', 'apple-vision', 0.95);
    expect(medication?.name.value).toBe('Metformln');
    // It was read confidently, so without the matcher this would have been `confident`.
    expect(medication?.name.status).toBe('check');
    expect(medication?.nameCandidates.map((candidate) => candidate.name)).toContain('metformin');
  });

  it('bridges an international generic name to its US spelling', () => {
    const medication = parseDrugLine('Syp. Paracetamol 250 mg', 'apple-vision', 0.95);
    expect(medication?.name.value).toBe('acetaminophen');
    expect(medication?.notes).toContain('read as Paracetamol');
  });

  it('leaves a drug the US formulary does not carry alone, and does not invent candidates', () => {
    const medication = parseDrugLine('Tab. Nimesulide 100 mg twice a day', 'apple-vision', 0.95);
    expect(medication?.name.value).toBe('Nimesulide');
    expect(medication?.name.status).toBe('confident');
    expect(medication?.nameCandidates).toEqual([]);
  });
});
