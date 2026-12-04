/**
 * The extraction's persisted shape (ADR-062).
 *
 * The review form survives a restart (a kill during review must not lose the prefill), so the
 * extraction goes into the record draft as JSON like everything else there. That makes it input:
 * a draft can be edited or corrupted between launches, so it is parsed by Zod and a draft that
 * fails is discarded rather than half-applied.
 */
import { z } from 'zod';

import { BLOOD_TYPES, READING_FLAGS } from '../vocabulary';
import { EXTRACTION_KINDS, type ExtractionResult, FIELD_STATUSES, OCR_ENGINE_IDS } from './types';

const confidenceSchema = z.number().min(0).max(1).nullable();
const statusSchema = z.enum(FIELD_STATUSES);
const fieldSchema = z.object({
  value: z.string().min(1),
  confidence: confidenceSchema,
  status: statusSchema,
});
/** A numeric field, for the vitals the document states (ADR-070). */
const fieldNumberSchema = z.object({
  value: z.number().finite(),
  confidence: confidenceSchema,
  status: statusSchema,
});

export const extractionResultSchema = z.object({
  kind: z.enum(EXTRACTION_KINDS),
  engine: z.enum(OCR_ENGINE_IDS),
  pageCount: z.number().int().min(0).max(50),
  date: fieldSchema.nullable(),
  patientName: fieldSchema.nullable(),
  doctorName: fieldSchema.nullable(),
  facility: fieldSchema.nullable(),
  bloodType: z
    .object({ value: z.enum(BLOOD_TYPES), confidence: confidenceSchema, status: statusSchema })
    .nullable(),
  // `.default(null)` keeps a draft written before vitals existed parseable: an older archive or a
  // draft restored after an upgrade simply has none.
  vitals: z
    .object({
      weightKg: fieldNumberSchema.nullable(),
      heightCm: fieldNumberSchema.nullable(),
      systolic: fieldNumberSchema.nullable(),
      diastolic: fieldNumberSchema.nullable(),
      pulse: fieldNumberSchema.nullable(),
    })
    .nullable()
    .default(null),
  readings: z.array(
    z.object({
      analyteId: z.string().min(1),
      name: z.string().min(1),
      value: z.number().finite(),
      unit: z.string().min(1),
      referenceLow: z.number().finite().nullable(),
      referenceHigh: z.number().finite().nullable(),
      flag: z.enum(READING_FLAGS),
      confidence: confidenceSchema,
      status: statusSchema,
      raw: z.string(),
    }),
  ),
  medications: z.array(
    z.object({
      name: fieldSchema,
      nameCandidates: z
        .array(z.object({ name: z.string().min(1), score: z.number().min(0).max(1) }))
        .default([]),
      // The literal reading, for the "As read" chip; a draft written before it existed has none.
      readAs: z.string().nullable().default(null),
      strength: z.string().nullable(),
      form: z.string().nullable(),
      dose: z.string().nullable(),
      frequency: fieldSchema.nullable(),
      durationDays: z.number().int().positive().nullable(),
      notes: z.array(z.string()),
      raw: z.string(),
    }),
  ),
  rxText: z.string().nullable().optional(),
  // `.default(null)` keeps a draft or archive written before the verdict existed parseable: the
  // review screen then trusts the user's toggle alone (ADR-074).
  handwriting: z
    .object({
      likely: z.boolean(),
      score: z.number().min(0).max(1),
      reasons: z.array(z.string()),
    })
    .nullable()
    .default(null),
  text: z.string(),
});

/** Parse a stored extraction; `null` when it is not one. Never throws. */
export function parseExtractionResult(raw: string): ExtractionResult | null {
  try {
    const parsed = extractionResultSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
