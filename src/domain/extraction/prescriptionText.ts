/**
 * The prescription part of a recognised page (ADR-073).
 *
 * Filling the record's "Prescription text" with the **whole** page was wrong: the owner's first test
 * showed a field containing the clinic's name, street address, phone numbers and a pharmaceutical
 * footer's legal notice. The field is the prescription, so it starts at the `Rx` marker and stops at the
 * advice that follows it.
 *
 * When a page has no `Rx` marker there is no section to take, and the answer is **empty** — a record is
 * left with the medication list and the pinned original rather than a wall of letterhead.
 */
import { capOcrText } from './fields';
import type { OcrLine } from './types';

/** `Rx`, `℞`, `R/x` — and the `Medicine/Dosage` heading some software prints instead. */
const STARTS_AT = /^\s*(?:rx|r\/x|℞|medicine\s*\/?\s*dosage)\b/i;
/** A heading that belongs to the table, not to the prescription. */
const TABLE_HEADING = /^\s*(?:medicine\s*\/?\s*dosage|dosage|duration|drug\s*name)\s*$/i;
/** What follows the medicines and is not part of them. */
const STOPS_AT =
  /^\s*(?:dietary\s+advice|advice|instructions?|next\s+appointment|follow[\s-]*up|note)\b/i;

/** The lines from just after `Rx` up to the advice that follows, or `''` when there is no marker. */
export function extractPrescriptionSection(lines: readonly OcrLine[]): string {
  const start = lines.findIndex((line) => STARTS_AT.test(line.text));
  if (start < 0) return '';

  const kept: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const text = line.text.trim();
    if (text.length === 0) continue;
    if (kept.length > 0 && STOPS_AT.test(text)) break;
    if (TABLE_HEADING.test(text)) continue;
    kept.push(text);
  }
  return capOcrText(kept.join('\n'));
}
