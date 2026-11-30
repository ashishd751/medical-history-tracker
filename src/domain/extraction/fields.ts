/**
 * Building fields, counting what still needs a human, and capping the stored text (ADR-062).
 */
import { gateConfidence } from './thresholds';
import type { ExtractedField, ExtractionResult, OcrEngineId } from './types';

/**
 * A pre-filled value, or `null` when the gate says it is too weak to show.
 *
 * Returning `null` rather than an empty field is what makes "blank beats wrong" structural: a
 * caller cannot forget to check the status before using the value.
 */
export function fieldFrom<T>(
  value: T,
  confidence: number | null,
  engine: OcrEngineId,
): ExtractedField<T> | null {
  const gate = gateConfidence(confidence, engine);
  if (gate === 'blank') return null;
  return { value, confidence, status: gate === 'confident' ? 'confident' : 'check' };
}

/**
 * Stable keys for every field still marked Check, in form order.
 *
 * The review screen clears a key when the user edits or confirms it, and the save gate asks this
 * function for the remainder; a key that is not here cannot block a save.
 */
export function pendingCheckKeys(result: ExtractionResult): string[] {
  const keys: string[] = [];
  const add = (key: string, field: ExtractedField<unknown> | null): void => {
    if (field?.status === 'check') keys.push(key);
  };

  add('date', result.date);
  add('patientName', result.patientName);
  add('doctorName', result.doctorName);
  add('facility', result.facility);
  add('bloodType', result.bloodType);

  result.medications.forEach((medication, index) => {
    add(`medication.${index}.name`, medication.name);
    add(`medication.${index}.frequency`, medication.frequency);
  });

  result.readings.forEach((reading, index) => {
    if (reading.status === 'check') keys.push(`reading.${index}`);
  });

  return keys;
}

/**
 * How much recognised text is kept.
 *
 * `ocr_text` repeats what the attachment already holds, so it is a convenience for the review screen
 * and a searchable-ish record of what the engine saw — not a document store. 20,000 characters holds
 * a dense two-page report; anything longer is truncated rather than allowed to bloat the row and the
 * backup (ADR-062).
 */
export const MAX_OCR_TEXT_LENGTH = 20_000;

export function capOcrText(text: string): string {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (normalized.length <= MAX_OCR_TEXT_LENGTH) return normalized;
  return `${normalized.slice(0, MAX_OCR_TEXT_LENGTH - 1)}…`;
}
