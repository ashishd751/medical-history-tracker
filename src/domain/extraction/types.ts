/**
 * The engine-independent shape of a scan (ADR-062).
 *
 * Both recognition engines produce different trees — Apple Vision reports one block per line, ML Kit
 * reports paragraph-like blocks with several lines — and their confidences are not comparable
 * (ADR-016). Everything downstream consumes this one list of lines, so the parsers, the classifier
 * and the review UI are written (and tested) once.
 *
 * A **field** carries its own confidence and status: `confident` pre-fills silently, `check`
 * pre-fills with the amber chip, and a field below the gate is simply **absent** — blank beats
 * wrong.
 */
import type { DrugCandidate as DrugNameCandidate } from '../formulary/matcher';
import type { BloodType, ReadingFlag } from '../vocabulary';

export const OCR_ENGINE_IDS = ['apple-vision', 'ml-kit', 'unknown'] as const;
export type OcrEngineId = (typeof OCR_ENGINE_IDS)[number];

/** Normalised box, origin top-left, each value 0..1 of the page. */
export interface OcrBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One recognised line on one page. `page` is 1-based and pages arrive in reading order. */
export interface OcrLine {
  readonly text: string;
  readonly page: number;
  /** Mean word confidence 0..1, or null when the engine reported none for this line. */
  readonly confidence: number | null;
  readonly bounds: OcrBounds | null;
}

export const EXTRACTION_KINDS = ['lab_report', 'prescription', 'other'] as const;
export type ExtractionKind = (typeof EXTRACTION_KINDS)[number];

/** Whether a pre-filled value needs the user to look at it. A blank field has no status. */
export const FIELD_STATUSES = ['confident', 'check'] as const;
export type FieldStatus = (typeof FIELD_STATUSES)[number];

export interface ExtractedField<T> {
  readonly value: T;
  /** Null when the engine gave no signal; the value is then always `check` (see `gateConfidence`). */
  readonly confidence: number | null;
  readonly status: FieldStatus;
}

/** One lab reading recovered from a report. `analyteId` is the dictionary id, e.g. `hemoglobin`. */
export interface ExtractedReading {
  readonly analyteId: string;
  /** Canonical display name from the dictionary, never the raw token. */
  readonly name: string;
  readonly value: number;
  /** Canonical unit; the parser converts when the document used another one it knows. */
  readonly unit: string;
  readonly referenceLow: number | null;
  readonly referenceHigh: number | null;
  /** Read from an H/L/asterisk marker, or derived from the range when the document has none. */
  readonly flag: ReadingFlag;
  readonly confidence: number | null;
  readonly status: FieldStatus;
  /** The line the reading came from, kept for the review screen. */
  readonly raw: string;
}

/** One prescribed drug. Partial by design: a missing piece stays null rather than guessed. */
export interface ExtractedMedication {
  readonly name: ExtractedField<string>;
  /**
   * Up to three formulary names the matcher would accept for what was read (ADR-069).
   *
   * Present even when the name was auto-corrected, so the review screen can offer "As read: …" and
   * the other candidates; empty when the formulary has nothing close, which is not an error.
   */
  readonly nameCandidates: readonly DrugNameCandidate[];
  /**
   * The token exactly as the engine read it, for the "As read: …" chip (ADR-076).
   *
   * Present whenever the matcher saw the name at all — including when it auto-corrected it — so the
   * review screen can always offer the literal reading back. `null` for a row the matcher never saw.
   */
  readonly readAs?: string | null;
  /** `500 mg`, as printed. */
  readonly strength: string | null;
  /** `tablet`, `capsule`, `syrup`, … in words. */
  readonly form: string | null;
  /** How much to take each time, when the document says. */
  readonly dose: string | null;
  /** Normalised to words (`twice a day`), with the printed token kept in `notes`. */
  readonly frequency: ExtractedField<string> | null;
  readonly durationDays: number | null;
  readonly notes: readonly string[];
  readonly raw: string;
}

/** Vitals a document states in its header (ADR-070). Every value is optional by nature. */
export interface ExtractedVitals {
  readonly weightKg: ExtractedField<number> | null;
  readonly heightCm: ExtractedField<number> | null;
  readonly systolic: ExtractedField<number> | null;
  readonly diastolic: ExtractedField<number> | null;
  readonly pulse: ExtractedField<number> | null;
}

/** The whole extraction: what the form is seeded with, and what the save gate counts. */
export interface ExtractionResult {
  readonly kind: ExtractionKind;
  readonly engine: OcrEngineId;
  readonly pageCount: number;
  readonly date: ExtractedField<string> | null;
  readonly patientName: ExtractedField<string> | null;
  readonly doctorName: ExtractedField<string> | null;
  readonly facility: ExtractedField<string> | null;
  readonly bloodType: ExtractedField<BloodType> | null;
  /** Height, weight, blood pressure and pulse printed on the document, or `null` when it has none. */
  readonly vitals: ExtractedVitals | null;
  readonly readings: readonly ExtractedReading[];
  readonly medications: readonly ExtractedMedication[];
  /** The prescription section only (from the Rx marker to the advice), for the record field (ADR-073). */
  readonly rxText?: string | null;
  /**
   * The handwriting verdict the scan pipeline recorded (ADR-074).
   *
   * Optional so an extraction written before Phase 7's UI half — a draft, a backup — still parses and
   * simply carries no verdict; `null` and "absent" mean the same thing to the review screen, which
   * then trusts the user's toggle alone. The full signal table is deliberately not stored: what the
   * banner and the gate need is `likely`, and the rest is kept for the support question "why?".
   */
  readonly handwriting?: ExtractionHandwriting | null;
  /** The raw recognised text, capped by `capOcrText`. Shown in the collapsible section. */
  readonly text: string;
}

/** What the pipeline stores about the handwriting verdict (ADR-074). */
export interface ExtractionHandwriting {
  readonly likely: boolean;
  /** 0..1, the detector's strongest-single-signal score. */
  readonly score: number;
  /** Which rules fired: `dictionary`, `irregularity`, `confidence`, `prescription-fallback`. */
  readonly reasons: readonly string[];
}
