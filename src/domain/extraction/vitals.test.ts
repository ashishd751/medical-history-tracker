/**
 * @jest-environment node
 */
import type { OcrLine } from './types';
import { parseVitals } from './vitals';

/** One line as Apple Vision reports it: one block per line, with a mean confidence. */
function line(text: string, confidence = 0.95, page = 1): OcrLine {
  return { text, page, confidence, bounds: null };
}

describe('parseVitals', () => {
  it('reads a labelled blood pressure', () => {
    const vitals = parseVitals([line('BP : 130/80 mmHg')], 'apple-vision');
    expect(vitals?.systolic).toMatchObject({ value: 130, status: 'confident' });
    expect(vitals?.diastolic).toMatchObject({ value: 80, status: 'confident' });
  });

  it('reads an unlabelled pair only when the document says mmHg', () => {
    expect(parseVitals([line('130/80 mmHg')], 'apple-vision')?.systolic?.value).toBe(130);
    // A date is not a blood pressure.
    expect(parseVitals([line('Follow up 13/5')], 'apple-vision')).toBeNull();
  });

  it('reads weight in kg, and converts pounds', () => {
    expect(parseVitals([line('Wt 70 kg')], 'apple-vision')?.weightKg?.value).toBe(70);
    // 154 lb is 69.9 kg.
    expect(parseVitals([line('Weight: 154 lbs')], 'apple-vision')?.weightKg?.value).toBe(69.9);
  });

  it('reads height in cm, and converts metres', () => {
    expect(parseVitals([line('Ht 170 cm')], 'apple-vision')?.heightCm?.value).toBe(170);
    expect(parseVitals([line('Height 1.72 m')], 'apple-vision')?.heightCm?.value).toBe(172);
  });

  it('reads a pulse written several ways', () => {
    expect(parseVitals([line('Pulse 72/min')], 'apple-vision')?.pulse?.value).toBe(72);
    expect(parseVitals([line('PR: 88 bpm')], 'apple-vision')?.pulse?.value).toBe(88);
    expect(parseVitals([line('Heart rate 64')], 'apple-vision')?.pulse?.value).toBe(64);
  });

  it('takes the current weight, not the birth weight beside it', () => {
    // A paediatric visit prints both, and `\bweight\b` matches inside `Birth-Weight` (the hyphen is a
    // word boundary) — which is how the birth weight reached the form (owner's scan, 1 Dec).
    const vitals = parseVitals(
      [line('Vitals: Birth-Weight: 2.89 Kg, Weight: 6.75 Kg, Height: 65 Cms, HC: 40 Cms,')],
      'apple-vision',
    );
    expect(vitals?.weightKg?.value).toBe(6.75);
    expect(vitals?.heightCm?.value).toBe(65);
  });

  it('refuses an implausible value instead of reporting it', () => {
    expect(parseVitals([line('BP 480/20')], 'apple-vision')).toBeNull();
    expect(parseVitals([line('Wt 900 kg')], 'apple-vision')).toBeNull();
  });

  it('drops a value below the engine gate, and keeps one above the check threshold', () => {
    // 0.3 is below ML Kit's check threshold: the value is absent, never guessed.
    expect(parseVitals([line('Wt 70 kg', 0.3)], 'ml-kit')).toBeNull();
    // 0.7 pre-fills with the Check chip.
    const doubtful = parseVitals([line('BP 150/95', 0.7)], 'ml-kit');
    expect(doubtful?.systolic).toMatchObject({ value: 150, status: 'check' });
  });

  it('returns null for a document that states no vitals', () => {
    expect(
      parseVitals([line('Complete blood count'), line('Hemoglobin 13.5 g/dL')], 'ml-kit'),
    ).toBeNull();
  });

  it('reads several vitals from one document', () => {
    const vitals = parseVitals(
      [line('BP 118/76'), line('Pulse 70'), line('Wt 68.5 kg'), line('Ht 168 cm')],
      'apple-vision',
    );
    expect(vitals).toMatchObject({
      systolic: { value: 118 },
      diastolic: { value: 76 },
      pulse: { value: 70 },
      weightKg: { value: 68.5 },
      heightCm: { value: 168 },
    });
  });
});
