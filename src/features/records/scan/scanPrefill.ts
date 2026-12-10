/**
 * Turning an extraction into form values (ADR-065).
 *
 * Kept out of the screens so the mapping is reviewable and testable without a renderer: the
 * processing screen writes these values into the record draft, and the form reads them back.
 *
 * Two rules from the domain survive the mapping:
 * - a field the gate rejected is `null` in the extraction and therefore **absent** here — there is
 *   no empty string pretending to be a scanned value;
 * - a row that came from the paper carries `source: 'ocr'` on the row itself, which is what the
 *   save path uses to stamp provenance without guessing at indices (ADR-065);
 * - the same row carries its `scanKey` (`reading.0`), so its Check chip stays with it when a
 *   neighbouring row is deleted (ADR-066).
 */
import {
  cmToIn,
  type ExtractionKind,
  type ExtractionResult,
  kgToLb,
  type RecordKind,
  rowScanKey,
  type UnitSystem,
} from '@/domain';
import { todayIso } from '@/lib/dates';
import { recordKindLabel } from '@/ui';

import type { StagedAttachment } from '../attachments/attachmentDraft';
import { EMPTY_RECORD_FORM, type RecordFormValues } from '../recordFormSchema';

/** Which record type a scanned document becomes. A prescription is normally a doctor visit. */
export function recordKindFor(kind: ExtractionKind): RecordKind {
  if (kind === 'lab_report') return 'lab_test';
  if (kind === 'prescription') return 'doctor_visit';
  return 'other';
}

function text(value: number | null): string {
  return value === null ? '' : String(value);
}

function durationText(days: number | null): string {
  return days === null ? '' : `${days} ${days === 1 ? 'day' : 'days'}`;
}

/**
 * A vitals value as the form shows it: the user's display units, rounded the way `toFormValues` does.
 *
 * A scan reads metric (the storage unit). If the user works in imperial, the form field is labelled
 * `lb` or `in`, so the value has to be converted here — filling `70` into a field labelled `lb` would
 * store 31.8 kg on save.
 */
function vitalText(
  value: number | null | undefined,
  unitSystem: UnitSystem,
  kind: 'height' | 'weight',
): string {
  if (value === null || value === undefined) return '';
  const shown = unitSystem === 'metric' ? value : kind === 'height' ? cmToIn(value) : kgToLb(value);
  return String(Math.round(shown * 10) / 10);
}

/**
 * The form the user reviews.
 *
 * The title is pre-filled from the record type because the schema requires one: leaving it blank
 * would make the very first Save fail validation on a form that looks complete. The user can change
 * it, and the scan banner already says the details need checking.
 */
export function prefillFromExtraction(
  extraction: ExtractionResult,
  unitSystem: UnitSystem = 'metric',
): RecordFormValues {
  const kind = recordKindFor(extraction.kind);
  const vitals = extraction.vitals;

  return {
    ...EMPTY_RECORD_FORM,
    date: extraction.date?.value ?? todayIso(),
    kind,
    title: recordKindLabel(kind),
    doctorName: extraction.doctorName?.value ?? '',
    facility: extraction.facility?.value ?? '',
    // The recognised text becomes the record's own "Prescription text", which is what that field is
    // for: the paper at a glance, editable, and searchable afterwards. Without this the field stayed
    // empty even though the review card showed a page full of text (found by the owner on the
    // simulator). It is already capped by `capOcrText`, so a long PDF cannot bloat the row.
    prescriptionText: extraction.kind === 'prescription' ? (extraction.rxText ?? '') : '',
    height: vitalText(vitals?.heightCm?.value, unitSystem, 'height'),
    weight: vitalText(vitals?.weightKg?.value, unitSystem, 'weight'),
    systolic: vitals?.systolic ? String(vitals.systolic.value) : '',
    diastolic: vitals?.diastolic ? String(vitals.diastolic.value) : '',
    pulse: vitals?.pulse ? String(vitals.pulse.value) : '',
    medications: extraction.medications.map((medication, index) => ({
      name: medication.name.value,
      dose: medication.dose ?? medication.strength ?? '',
      frequency: medication.frequency?.value ?? '',
      duration: durationText(medication.durationDays),
      // The scan never reports an end date; the user sets it in the form (P7).
      endOn: '',
      source: 'ocr',
      // The row keeps the key its chips are filed under, so deleting a neighbour cannot move them
      // onto the wrong row (ADR-066).
      scanKey: rowScanKey('medication', index),
      // What the matcher offered, and what the engine literally read, so the review screen can let
      // the user choose instead of guessing (ADR-076).
      ...(medication.nameCandidates.length > 0
        ? { nameCandidates: medication.nameCandidates.map((candidate) => candidate.name) }
        : {}),
      ...(medication.readAs ? { readAs: medication.readAs } : {}),
    })),
    readings: extraction.readings.map((reading, index) => ({
      name: reading.name,
      value: String(reading.value),
      unit: reading.unit,
      refLow: text(reading.referenceLow),
      refHigh: text(reading.referenceHigh),
      flag: reading.flag,
      source: 'ocr',
      scanKey: rowScanKey('reading', index),
    })),
  };
}

/**
 * The file the review screen pins at the top, as a **relative** path (ADR-065).
 *
 * A scanned image is shown at full size; a PDF is shown as the first page the attachment pipeline
 * already rendered, because the page bitmaps `scanDocument` returned live in the cache and must not
 * be recorded anywhere.
 */
export function previewRelPathFor(staged: StagedAttachment | undefined): string | null {
  if (!staged) return null;
  return staged.mime === 'application/pdf' ? staged.stagedThumbRelPath : staged.stagedRelPath;
}
