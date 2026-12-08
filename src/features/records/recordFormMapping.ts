/**
 * Translation between the form's string values and the repository's typed input.
 *
 * Keeping this out of the screen means the conversions (imperial → metric, blank → null) are
 * in one reviewable place.
 */
import type { RecordDetail, RecordFormInput, VitalInput } from '@/data';
import {
  cmToIn,
  type ExtractionResult,
  extractionResultSchema,
  inToCm,
  isRelativeStoredPath,
  kgToLb,
  lbToKg,
  rowScanKey,
  type UnitSystem,
} from '@/domain';
import { todayIso } from '@/lib/dates';

import { parseStagedAttachments, type StagedAttachment } from './attachments/attachmentDraft';
import { EMPTY_RECORD_FORM, type RecordFormValues } from './recordFormSchema';

/**
 * The scan the user is reviewing, as it is kept in the draft (ADR-062, ADR-065).
 *
 * `previewRelPath` is relative on purpose: an absolute URI is invalid after a reinstall or a
 * container move, and the draft can outlive both. `stagedId` names the one attachment that gets
 * `ocr_text` on save.
 */
export interface DraftScan {
  readonly extraction: ExtractionResult;
  readonly previewRelPath: string | null;
  readonly stagedId: string;
  /**
   * The user's **Handwritten** switch, or `null` while they have not touched it (ADR-074).
   *
   * It is in the draft, not in component state, because the handoff's rule is that the toggle is
   * authoritative *and* survives a kill: a restored draft must come back with the banner in exactly
   * the state the user left it.
   */
  readonly handwritingOverride: boolean | null;
  /** True once the user tapped "I've checked everything"; the strong banner never returns after it. */
  readonly handwritingAcknowledged: boolean;
}

export interface DraftPayload {
  readonly recordId: string | null;
  /** Identifies the staging folder the draft's files live in. */
  readonly draftId: string | null;
  readonly values: RecordFormValues;
  readonly attachments: readonly StagedAttachment[];
  /** Present only while a scan is being reviewed; absent for a draft typed by hand. */
  readonly scan?: DraftScan | null;
  /** When this draft was last written, so a fresh one is not announced as "restored". */
  readonly writtenAt?: number | null;
}

function toNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function num(value: string, unitSystem: UnitSystem, kind: 'height' | 'weight'): number | null {
  const parsed = toNumber(value);
  if (parsed === null) return null;
  if (unitSystem === 'metric') return parsed;
  return kind === 'height' ? inToCm(parsed) : lbToKg(parsed);
}

/** Builds the repository input, dropping rows the user left blank. */
export interface RecordProvenance {
  /**
   * `reviewed_at` for a scanned row, keyed by the row's own `scanKey` (`reading.0`,
   * `medication.1`) rather than its position: deleting a row must not move provenance onto its
   * neighbour (ADR-066).
   *
   * Absent entirely for a form nobody scanned — the repository then stamps "now", which is what a
   * manually typed row means (ADR-065).
   */
  readonly reviewedAtFor?: (scanKey: string) => number | null;
}

function reviewedAt(
  provenance: RecordProvenance | undefined,
  scanKey: string | undefined,
): number | null | undefined {
  if (!provenance?.reviewedAtFor) return undefined;
  // A scanned row that lost its key cannot prove it was reviewed, so it stays unreviewed.
  if (!scanKey) return null;
  return provenance.reviewedAtFor(scanKey);
}

export function toRecordInput(
  values: RecordFormValues,
  unitSystem: UnitSystem,
  provenance?: RecordProvenance,
): RecordFormInput {
  const vitals: VitalInput[] = [];
  const height = num(values.height, unitSystem, 'height');
  if (height !== null) vitals.push({ kind: 'height', v1: height });
  const weight = num(values.weight, unitSystem, 'weight');
  if (weight !== null) vitals.push({ kind: 'weight', v1: weight });
  const systolic = toNumber(values.systolic);
  const diastolic = toNumber(values.diastolic);
  if (systolic !== null && diastolic !== null)
    vitals.push({ kind: 'bp', v1: systolic, v2: diastolic });
  const pulse = toNumber(values.pulse);
  if (pulse !== null) vitals.push({ kind: 'pulse', v1: pulse });

  return {
    date: values.date,
    kind: values.kind,
    title: values.title.trim(),
    symptoms: values.symptoms,
    condition: values.condition.trim(),
    facility: values.facility.trim(),
    prescriptionText: values.prescriptionText.trim(),
    comments: values.comments.trim(),
    followUpOn: values.followUpOn.trim() || null,
    medications: values.medications
      .map((medication) => ({ medication }))
      .filter(({ medication }) => medication.name.trim().length > 0)
      .map(({ medication }) => ({
        name: medication.name,
        dose: medication.dose,
        frequency: medication.frequency,
        duration: medication.duration,
        startOn: values.date,
        endOn: medication.endOn.trim() || null,
        ...(medication.source ? { source: medication.source } : {}),
        // Only a scanned row can be "unreviewed"; a typed row is its own review.
        ...(provenance && medication.source === 'ocr'
          ? { reviewedAt: reviewedAt(provenance, medication.scanKey) }
          : {}),
      })),
    readings: values.readings
      .map((reading) => ({ reading }))
      .filter(({ reading }) => reading.name.trim().length > 0 && reading.value.trim().length > 0)
      .map(({ reading }) => ({
        name: reading.name,
        value: reading.value,
        unit: reading.unit,
        refLow: toNumber(reading.refLow),
        refHigh: toNumber(reading.refHigh),
        flag: reading.flag,
        ...(reading.source ? { source: reading.source } : {}),
        ...(provenance && reading.source === 'ocr'
          ? { reviewedAt: reviewedAt(provenance, reading.scanKey) }
          : {}),
      })),
    vitals,
  };
}

function displayValue(
  value: number | null | undefined,
  unitSystem: UnitSystem,
  kind: 'height' | 'weight',
): string {
  if (value === null || value === undefined) return '';
  const shown = unitSystem === 'metric' ? value : kind === 'height' ? cmToIn(value) : kgToLb(value);
  return String(Math.round(shown * 10) / 10);
}

/** Maps a stored record back into form strings for editing. */
export function toFormValues(
  detail: RecordDetail,
  unitSystem: UnitSystem,
  doctorName: string,
): RecordFormValues {
  const find = (kind: string) => detail.measurements.find((row) => row.kind === kind);
  const height = find('height');
  const weight = find('weight');
  const bp = find('bp');

  return {
    ...EMPTY_RECORD_FORM,
    date: detail.record.date,
    kind: detail.record.kind,
    title: detail.record.title,
    symptoms: [...detail.record.symptoms],
    condition: detail.record.condition,
    doctorName,
    facility: detail.record.facility,
    prescriptionText: detail.record.prescriptionText,
    comments: detail.record.comments,
    followUpOn: detail.record.followUpOn ?? '',
    medications: detail.medications.map((medication) => ({
      name: medication.name,
      dose: medication.dose,
      frequency: medication.frequency,
      duration: medication.duration,
      endOn: medication.endOn ?? '',
      source: medication.source,
    })),
    readings: detail.readings.map((reading) => ({
      name: reading.name,
      value: reading.value,
      unit: reading.unit,
      refLow: reading.refLow === null ? '' : String(reading.refLow),
      refHigh: reading.refHigh === null ? '' : String(reading.refHigh),
      flag: reading.flag,
      source: reading.source,
    })),
    height: displayValue(height?.v1, unitSystem, 'height'),
    weight: displayValue(weight?.v1, unitSystem, 'weight'),
    systolic: bp ? String(bp.v1) : '',
    diastolic: bp?.v2 !== null && bp?.v2 !== undefined ? String(bp.v2) : '',
    pulse: find('pulse')?.v1 !== undefined ? String(find('pulse')?.v1) : '',
  };
}

/** A fresh form for today. */
export function emptyForm(): RecordFormValues {
  return { ...EMPTY_RECORD_FORM, date: todayIso() };
}

/**
 * A stored scan, or `null` when it is not one.
 *
 * The extraction is validated by the domain schema and must still own a staged file in this draft:
 * a scan whose file the sweeper removed would render a form full of values with nothing to check
 * them against, which is exactly what the review screen exists to prevent.
 */
function parseScan(value: unknown, attachments: readonly StagedAttachment[]): DraftScan | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as {
    extraction?: unknown;
    previewRelPath?: unknown;
    stagedId?: unknown;
    handwritingOverride?: unknown;
    handwritingAcknowledged?: unknown;
  };
  const extraction = extractionResultSchema.safeParse(candidate.extraction);
  if (!extraction.success) return null;
  const stagedId = typeof candidate.stagedId === 'string' ? candidate.stagedId : '';
  if (!stagedId || !attachments.some((attachment) => attachment.id === stagedId)) return null;
  const previewRelPath =
    typeof candidate.previewRelPath === 'string' && isRelativeStoredPath(candidate.previewRelPath)
      ? candidate.previewRelPath
      : null;
  // A draft written before the toggle existed has neither field: an untouched override and an
  // unacknowledged banner, which is the conservative reading and the one the detector alone implies.
  const handwritingOverride =
    typeof candidate.handwritingOverride === 'boolean' ? candidate.handwritingOverride : null;
  const handwritingAcknowledged = candidate.handwritingAcknowledged === true;
  return {
    extraction: extraction.data,
    previewRelPath,
    stagedId,
    handwritingOverride,
    handwritingAcknowledged,
  };
}

/**
 * Gives a draft written before ADR-066 the scan key its position used to imply.
 *
 * Until that change, chips were keyed by index and the row carried no key at all. Restoring such a
 * draft with no keys would silently empty the save gate, so each scanned row is given the key its
 * index had — exactly what the previous build assumed, no better and no worse. The information
 * needed to do better (which row was which) is not in the old draft.
 */
function withScanKeys(values: RecordFormValues): RecordFormValues {
  const medications = Array.isArray(values.medications) ? values.medications : [];
  const readings = Array.isArray(values.readings) ? values.readings : [];
  return {
    ...values,
    medications: medications.map((row, index) =>
      row.scanKey === undefined ? { ...row, scanKey: rowScanKey('medication', index) } : row,
    ),
    readings: readings.map((row, index) =>
      row.scanKey === undefined ? { ...row, scanKey: rowScanKey('reading', index) } : row,
    ),
  };
}

/** Parses a stored draft defensively: a corrupt draft is ignored, never fatal. */
export function parseDraft(raw: string | null): DraftPayload | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const candidate = parsed as Partial<DraftPayload>;
    if (typeof candidate.values !== 'object' || candidate.values === null) return null;
    const draftId = typeof candidate.draftId === 'string' ? candidate.draftId : null;
    // Staged files are only usable inside their own draft's folder.
    const attachments = parseStagedAttachments(candidate.attachments).filter(
      (attachment) => draftId !== null && attachment.draftId === draftId,
    );
    const scan = candidate.scan === undefined ? null : parseScan(candidate.scan, attachments);
    const values = { ...EMPTY_RECORD_FORM, ...candidate.values };
    return {
      recordId: typeof candidate.recordId === 'string' ? candidate.recordId : null,
      draftId,
      values: scan ? withScanKeys(values) : values,
      attachments,
      scan,
      writtenAt: typeof candidate.writtenAt === 'number' ? candidate.writtenAt : null,
    };
  } catch {
    return null;
  }
}
