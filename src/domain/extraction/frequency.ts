/**
 * Prescription frequency codes, in words (ADR-063).
 *
 * The app stores words ("twice a day") because that is what a person reads on the review screen; the
 * printed token is kept in the medication's `notes`, so nothing is lost by normalising.
 */

export interface NormalizedFrequency {
  /** What the form shows, e.g. `twice a day`. */
  readonly words: string;
  /** The token as printed, e.g. `BD` or `1-0-1`. */
  readonly raw: string;
}

const CODES: Readonly<Record<string, string>> = {
  od: 'once a day',
  om: 'once a day',
  // `on` is deliberately absent: it is an ordinary English word ("apply on the area") and would
  // turn a dressing instruction into a dose.
  nocte: 'once a day at night',
  bd: 'twice a day',
  bid: 'twice a day',
  tds: 'three times a day',
  tid: 'three times a day',
  qid: 'four times a day',
  qds: 'four times a day',
  hs: 'at bedtime',
  sos: 'as needed',
  prn: 'as needed',
  stat: 'immediately',
  q6h: 'every 6 hours',
  q8h: 'every 8 hours',
  q12h: 'every 12 hours',
  weekly: 'once a week',
  alt: 'every other day',
};

const SLOTS = ['morning', 'afternoon', 'night'] as const;
const SLOT_PHRASES = ['in the morning', 'in the afternoon', 'at night'] as const;

function describeCount(count: number): string {
  if (count === 1) return 'once';
  if (count === 2) return 'twice';
  if (count === 3) return 'three times';
  return `${count} times`;
}

/**
 * `1-0-1` (morning and night) and its relatives.
 *
 * Each position is morning, afternoon, night — the Indian prescription convention this app is used
 * with. Three equal non-zero doses read as the familiar "three times a day".
 */
function readDosePattern(token: string): string | null {
  const parts = /^(\d)[-.](\d)[-.](\d)$/.exec(token);
  if (!parts) return null;
  const counts = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;
  if (counts.every((count) => count === counts[0])) {
    return total === 3 ? 'three times a day' : `${describeCount(total)} a day`;
  }
  const active = counts.map((count, index) => ({ count, index })).filter((slot) => slot.count > 0);
  if (active.length === 1) {
    return SLOT_PHRASES[active[0]?.index ?? 0] ?? SLOT_PHRASES[0];
  }
  const described = active.map((slot) =>
    slot.count === 1
      ? SLOTS[slot.index]
      : `${describeCount(slot.count)} in the ${SLOTS[slot.index]}`,
  );
  return described.join(' and ');
}

/** The first recognisable frequency in a line, or null. */
export function normalizeFrequency(text: string): NormalizedFrequency | null {
  const lowered = text.toLowerCase();

  // `1-0-1` first: it is unambiguous and contains no letters.
  const dosePattern = (/(?:^|\s)(\d[-.]\d[-.]\d)(?=\s|$)/.exec(lowered) ?? [])[1];
  const fromPattern = dosePattern ? readDosePattern(dosePattern) : null;
  if (dosePattern && fromPattern) return { words: fromPattern, raw: dosePattern };

  const words = lowered.match(/[a-z]+/g) ?? [];
  for (const word of words) {
    const mapped = CODES[word];
    if (mapped) return { words: mapped, raw: word.toUpperCase() };
  }
  return null;
}

/** `x 5 days`, `for 2 weeks`, `× 3d` → days. */
export function readDurationDays(text: string): number | null {
  const lowered = text.toLowerCase();
  const match =
    /(?:x|×|for)?\s*(\d{1,3})\s*(day|days|d|week|weeks|wk|wks|month|months|mth|mths)\b/.exec(
      lowered,
    );
  if (!match?.[1] || !match[2]) return null;
  const amount = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit.startsWith('day') || unit === 'd') return amount;
  if (unit.startsWith('w')) return amount * 7;
  return amount * 30;
}
