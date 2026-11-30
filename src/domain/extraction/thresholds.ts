/**
 * The confidence gate, per engine (ADR-062).
 *
 * ADR-016 measured the two engines on the same 13 samples and found their confidences are **not
 * comparable**: Apple Vision averaged 0.92 on printed documents, ML Kit 0.77. A single global
 * threshold therefore either floods iOS with chips it does not need or lets Android pre-fill values
 * it should not. The thresholds are a table so T13 can calibrate one engine without touching the
 * other; the values below are the handoff's starting point (0.85 / 0.5), not a claim of measurement.
 */
import { type OcrEngineId, type OcrLine } from './types';

export interface ConfidenceThresholds {
  /** At or above: pre-fill with no chip. Printed documents only. */
  readonly confident: number;
  /** At or above, but below `confident`: pre-fill **with** a Check chip. Below: leave the field empty. */
  readonly check: number;
}

export const DEFAULT_THRESHOLDS: ConfidenceThresholds = { confident: 0.85, check: 0.5 };

export const ENGINE_THRESHOLDS: Readonly<Record<OcrEngineId, ConfidenceThresholds>> = {
  'apple-vision': DEFAULT_THRESHOLDS,
  'ml-kit': DEFAULT_THRESHOLDS,
  unknown: DEFAULT_THRESHOLDS,
};

export function thresholdsFor(engine: OcrEngineId): ConfidenceThresholds {
  return ENGINE_THRESHOLDS[engine] ?? DEFAULT_THRESHOLDS;
}

export type ConfidenceGate = 'confident' | 'check' | 'blank';

/**
 * Where a value sits relative to its engine's gate.
 *
 * An engine that reports no confidence (or a non-finite one) gets `check`: the value is shown so the
 * user can judge it, never trusted silently. A value below `check` is `blank` — the caller drops it.
 */
export function gateConfidence(
  confidence: number | null,
  engine: OcrEngineId,
  thresholds: ConfidenceThresholds = thresholdsFor(engine),
): ConfidenceGate {
  if (confidence === null || !Number.isFinite(confidence)) return 'check';
  const clamped = Math.min(1, Math.max(0, confidence));
  if (clamped >= thresholds.confident) return 'confident';
  if (clamped >= thresholds.check) return 'check';
  return 'blank';
}

/** The mean confidence of the lines a value was read from, or null when the engine gave none. */
export function meanConfidence(lines: readonly OcrLine[]): number | null {
  const values = lines
    .map((line) => line.confidence)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}
