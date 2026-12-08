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
 * The key a scanned row carries on the form: `reading.0`, `medication.1` (ADR-066).
 *
 * It is minted here, next to `pendingCheckKeys`, so the key the *extraction* produces and the key
 * the *form row* carries cannot drift apart.
 */
export function rowScanKey(kind: 'medication' | 'reading', index: number): string {
  return `${kind}.${index}`;
}

/** `reading.0` or `medication.1` from any key that belongs to that row. */
const ROW_CHECK_KEY = /^(reading|medication)\.(\d+)(?:\.|$)/;

/**
 * The row a check key belongs to, or `null` for a header field.
 *
 * Keys are minted from the extraction's row index, which is **not** an identity: the user can
 * delete a scanned row. The form therefore carries `rowScanKey(kind, index)` on the row itself and
 * asks this function which row a pending key is about.
 */
export function rowScanKeyOf(checkKey: string): string | null {
  const match = ROW_CHECK_KEY.exec(checkKey);
  if (!match) return null;
  const [, kind, index] = match;
  return kind === undefined || index === undefined ? null : `${kind}.${index}`;
}

/**
 * Stable keys for every field still marked Check, in form order.
 *
 * The review screen clears a key when the user edits or confirms it, and the save gate asks
 * `pendingKeysRemaining` for the remainder; a key that is not here cannot block a save.
 *
 * `everyValue` is the handwriting policy (ADR-074): on a page the app believes is handwritten, a
 * value the engine was *sure* of is exactly as suspect as one it was not, so **no pre-filled field is
 * `confident`** and every one of them is listed. Fields below the engine's gate are absent from the
 * extraction altogether and therefore stay blank — that is D4's other half, and it needs no code here.
 */
export function pendingCheckKeys(
  result: ExtractionResult,
  { everyValue = false }: { readonly everyValue?: boolean } = {},
): string[] {
  const keys: string[] = [];
  const add = (key: string, field: ExtractedField<unknown> | null): void => {
    if (field === null) return;
    if (everyValue || field.status === 'check') keys.push(key);
  };

  add('date', result.date);
  add('patientName', result.patientName);
  add('doctorName', result.doctorName);
  add('facility', result.facility);
  add('bloodType', result.bloodType);

  // Vitals live in the record form's own fields, not in a repeater, so their keys are header-like:
  // they belong to no row and always survive (ADR-070).
  const vitals = result.vitals;
  if (vitals) {
    add('vital.weight', vitals.weightKg);
    add('vital.height', vitals.heightCm);
    add('vital.systolic', vitals.systolic);
    add('vital.diastolic', vitals.diastolic);
    add('vital.pulse', vitals.pulse);
  }

  result.medications.forEach((medication, index) => {
    add(`${rowScanKey('medication', index)}.name`, medication.name);
    add(`${rowScanKey('medication', index)}.frequency`, medication.frequency);
    // Strength, form, dose and duration have no field of their own, so under the handwriting policy
    // the row's own key stands for them: one chip covers the whole medicine, which is also how the
    // user reads it (a Check chip at the top of the card).
    if (everyValue) keys.push(rowScanKey('medication', index));
  });

  result.readings.forEach((reading, index) => {
    if (everyValue || reading.status === 'check') keys.push(rowScanKey('reading', index));
  });

  return keys;
}

/**
 * The keys that still need a human: not confirmed, and belonging to a row that is still on screen.
 *
 * A deleted row takes its keys with it. Without this, the gate counts a field whose chip the user
 * has already removed — the behaviour that made seven readings still report eight (ADR-066).
 * Header keys (`date`, `patientName`, …) belong to no row and always survive.
 */
export function pendingKeysRemaining(
  initial: readonly string[],
  confirmed: readonly string[],
  liveRows: ReadonlySet<string>,
): string[] {
  return initial.filter((key) => {
    if (confirmed.includes(key)) return false;
    const row = rowScanKeyOf(key);
    return row === null || liveRows.has(row);
  });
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
