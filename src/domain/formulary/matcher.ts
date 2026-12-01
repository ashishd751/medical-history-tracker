/**
 * Correcting a drug name read off paper (ADR-069).
 *
 * A prescription is the one place where a whole word can be wrong and still look plausible: the
 * engine reads `Metformln`, the form would offer `Metformln`, and the user has to notice. This module
 * answers one question — *is this token a known drug, and if not, what are the closest known ones?*
 *
 * The rules, in order:
 *
 * 1. **Normalise** the token: lower case, drop the dose form (`tab.`, `syp.`), drop strengths
 *    (`500 mg`), drop punctuation, collapse spaces.
 * 2. **Exact hit** (or a synonym bridge, `paracetamol` → `acetaminophen`): that is the answer.
 * 3. Otherwise **candidates by trigram similarity** — cheap, and it tolerates the transpositions and
 *    dropped letters OCR produces.
 * 4. **Re-rank** those candidates by Damerau-Levenshtein similarity, which is what actually decides.
 * 5. **Auto-select only when the best score is at least 0.92 and leads the runner-up by at least
 *    0.08.** Anything less is offered to the user as the top three candidates and the field keeps its
 *    Check chip. A wrong drug name is worse than a flagged one, so the gate is deliberately high.
 *
 * The formulary itself is loaded on first use: the asset is 215 KB and nothing on the home screen
 * needs it, so it stays out of the way until a prescription is being reviewed. Metro evaluates a
 * `require`d JSON module on first call, which is what makes that lazy.
 */
import { canonicalFor } from './synonyms';

export interface DrugCandidate {
  /** The formulary's own spelling. */
  readonly name: string;
  /** 0..1; 1 is an exact hit. */
  readonly score: number;
}

export interface DrugMatch {
  /** The token as it was read, for the "As read: …" chip. */
  readonly asRead: string;
  /** What normalisation left of it. Empty when the token was not a name at all. */
  readonly normalised: string;
  /** Up to three, best first. */
  readonly candidates: readonly DrugCandidate[];
  /** The name the matcher is willing to use without asking, or `null`. */
  readonly selected: string | null;
}

export const AUTO_SELECT_SCORE = 0.92;
export const AUTO_SELECT_MARGIN = 0.08;
export const MAX_CANDIDATES = 3;

/** How many trigram candidates are re-ranked; the tail is noise, not precision. */
const TRIGRAM_SHORTLIST = 40;
/** A token shorter than this has no useful trigrams; `asa` is not worth guessing about. */
const MIN_TOKEN_LENGTH = 4;
/**
 * A token this short is only ever matched **exactly**. Indian brands are often three letters (`Pan`,
 * `Zed`), and refusing them outright would fail a real prescription, while fuzzy-matching three
 * letters would match everything.
 */
const MIN_EXACT_LENGTH = 3;
/**
 * Below this, a "candidate" shares a handful of trigrams and nothing else: `Nimesulide` scored
 * `glimepiride` at 0.55. Offering such a chip would teach the user to distrust the feature, so a
 * name that shares nothing real with the formulary keeps its Check chip and no suggestions. Genuine
 * OCR errors on names of six letters or more score 0.83 and up.
 */
const MIN_CANDIDATE_SCORE = 0.7;

interface FormularyAsset {
  readonly release: string;
  readonly count: number;
  readonly names: readonly string[];
  /** Where the names came from, for the About screen and the ADR (ADR-072). */
  readonly sources?: readonly FormularySource[];
  /** How many names came from Indian brand data. */
  readonly brands?: number;
}

export interface FormularySource {
  readonly name: string;
  readonly licence: string;
  readonly licenceUrl?: string;
  readonly names: number;
}

const DOSE_FORM =
  /\b(?:tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syr|syrup|inj|injection|oint|ointment|cream|gel|drops|susp|suspension|sol|solution|spray|inhaler|sr|xr|cr|mr|dt|md|forte)\b\.?/g;
const STRENGTH = /\b\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml|iu|units?|%)\b/g;

/**
 * The token as the matcher compares it.
 *
 * `Tab. Metformln 500 mg` and `metformln` both become `metformln`: the dose form and the strength are
 * separate fields on the form, so leaving them in the name only breaks the comparison.
 */
export function normaliseDrugToken(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[–—−]/g, '-')
    .replace(STRENGTH, ' ')
    .replace(DOSE_FORM, ' ')
    // An Indian prescription writes the brand followed by a bare number — `Dolo 650`, `Pan 40`,
    // `Azithral 500` — where a US one writes a unit. A trailing number is therefore part of the dose,
    // not the name; it is dropped as long as a name of at least four characters is left, so `Liv 52`
    // keeps its number.
    .replace(/[^a-z0-9 '-]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const withoutTrailingNumber = cleaned.replace(/\s+\d+(?:\.\d+)?$/, '').trim();
  return withoutTrailingNumber.length >= MIN_EXACT_LENGTH ? withoutTrailingNumber : cleaned;
}

function trigrams(value: string): Set<string> {
  const padded = ` ${value.replace(/\s+/g, ' ')} `;
  const out = new Set<string>();
  for (let index = 0; index + 3 <= padded.length; index += 1) {
    out.add(padded.slice(index, index + 3));
  }
  return out;
}

/** Dice coefficient over trigram sets: 2·|A∩B| / (|A|+|B|). */
function dice(shared: number, leftSize: number, rightSize: number): number {
  if (leftSize === 0 || rightSize === 0) return 0;
  return (2 * shared) / (leftSize + rightSize);
}

/**
 * Optimal-string-alignment Damerau-Levenshtein distance: insert, delete, substitute and swap two
 * adjacent characters each cost one. The swap matters — OCR transposes letters more often than a
 * human types them — and OSA is enough here, at O(n·m) with two rolling rows.
 */
export function damerauLevenshtein(left: string, right: string): number {
  if (left === right) return 0;
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;

  const width = right.length + 1;
  let twoBack = new Array<number>(width).fill(0);
  let previous = Array.from({ length: width }, (_, column) => column);
  let current = new Array<number>(width).fill(0);

  for (let row = 1; row <= left.length; row += 1) {
    current[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      let value = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + cost,
      );
      const transposed =
        row > 1 &&
        column > 1 &&
        left[row - 1] === right[column - 2] &&
        left[row - 2] === right[column - 1];
      if (transposed) value = Math.min(value, (twoBack[column - 2] ?? 0) + 1);
      current[column] = value;
    }
    twoBack = previous;
    previous = current;
    current = new Array<number>(width).fill(0);
  }

  return previous[right.length] ?? Math.max(left.length, right.length);
}

function similarity(left: string, right: string): number {
  const longest = Math.max(left.length, right.length);
  if (longest === 0) return 0;
  return 1 - damerauLevenshtein(left, right) / longest;
}

interface Index {
  readonly names: readonly string[];
  /** normalised name → its spelling in the asset. */
  readonly byNormalised: ReadonlyMap<string, string>;
  /** trigram → indexes into `names`. */
  readonly grams: ReadonlyMap<string, readonly number[]>;
}

let index: Index | null = null;

function loadAsset(): FormularyAsset {
  // Metro evaluates a required JSON module on first call: that is what keeps this 215 KB asset out of
  // app startup, which a static import would pay for on every launch.

  // eslint-disable-next-line no-restricted-globals
  return require('../../../assets/formulary/formulary.json') as FormularyAsset;
}

/** Loads the asset and builds the trigram index; the first call pays for it, the rest do not. */
function getIndex(): Index {
  if (index) return index;

  const asset = loadAsset();
  const names = asset.names;
  const byNormalised = new Map<string, string>();
  const grams = new Map<string, number[]>();

  names.forEach((name, position) => {
    const normalised = normaliseDrugToken(name);
    if (normalised.length < MIN_TOKEN_LENGTH) return;
    if (!byNormalised.has(normalised)) byNormalised.set(normalised, name);
    for (const gram of trigrams(normalised)) {
      const bucket = grams.get(gram);
      if (bucket) bucket.push(position);
      else grams.set(gram, [position]);
    }
  });

  index = { names, byNormalised, grams };
  return index;
}

/** The release the bundled asset was built from, for the About screen and the ADR. */
export function formularyRelease(): string {
  return loadAsset().release;
}

export function formularySize(): number {
  return getIndex().names.length;
}

/** The sources the bundled names came from, for the About screen and the ADR. */
export function formularySources(): readonly FormularySource[] {
  return loadAsset().sources ?? [];
}

/** How many names in the asset are Indian brand names rather than generic drug names. */
export function formularyBrandCount(): number {
  return loadAsset().brands ?? 0;
}

/** Test-only: forget the built index so a case can measure a cold load. */
export function resetFormularyCache(): void {
  index = null;
}

/** True when the formulary holds this name exactly (after normalisation). Used by the handwriting
 * detector's dictionary signal, which must not build a trigram candidate list for every word. */
export function isKnownDrugName(token: string): boolean {
  const normalised = normaliseDrugToken(token);
  if (normalised.length < MIN_TOKEN_LENGTH) return false;
  return getIndex().byNormalised.has(normalised);
}

/**
 * The auto-select rule, on its own so the two thresholds can be tested without guessing at spellings:
 * the best candidate must clear `AUTO_SELECT_SCORE` and lead the runner-up by `AUTO_SELECT_MARGIN`.
 */
export function selectIfConfident(candidates: readonly DrugCandidate[]): string | null {
  const best = candidates[0];
  if (!best) return null;
  const runnerUp = candidates[1]?.score ?? 0;
  // The epsilon makes the boundary inclusive: 0.97 − 0.89 is 0.08000000000000007 in binary floating
  // point and 0.07999999999999996 the other way round, and neither should decide a drug name's fate.
  const epsilon = 1e-9;
  if (best.score < AUTO_SELECT_SCORE - epsilon) return null;
  if (best.score - runnerUp < AUTO_SELECT_MARGIN - epsilon) return null;
  return best.name;
}

/**
 * The closest formulary names to a token read off paper.
 *
 * Returns no candidates at all for a token that is too short or has no letters — guessing at `5` or
 * `a` would be worse than leaving the field for the user.
 */
export function matchDrugName(asRead: string): DrugMatch {
  const normalised = normaliseDrugToken(asRead);
  const none: DrugMatch = { asRead, normalised, candidates: [], selected: null };

  if (normalised.length < MIN_EXACT_LENGTH || !/[a-z]/.test(normalised)) return none;

  const { names, byNormalised, grams } = getIndex();

  const exact = byNormalised.get(normalised) ?? null;
  if (exact) {
    return { asRead, normalised, candidates: [{ name: exact, score: 1 }], selected: exact };
  }

  const bridged = canonicalFor(normalised);
  if (bridged) {
    const name = byNormalised.get(normaliseDrugToken(bridged)) ?? bridged;
    return { asRead, normalised, candidates: [{ name, score: 1 }], selected: name };
  }

  // Below the fuzzy minimum there is nothing to compare: a three-letter token is matched exactly or
  // not at all.
  if (normalised.length < MIN_TOKEN_LENGTH) return none;

  const query = trigrams(normalised);
  const shared = new Map<number, number>();
  for (const gram of query) {
    for (const position of grams.get(gram) ?? []) {
      shared.set(position, (shared.get(position) ?? 0) + 1);
    }
  }
  if (shared.size === 0) return { asRead, normalised, candidates: [], selected: null };

  const shortlist = [...shared.entries()]
    .map(([position, count]) => {
      const name = names[position] ?? '';
      const normalisedName = normaliseDrugToken(name);
      return { name, prefilter: dice(count, query.size, trigrams(normalisedName).size) };
    })
    .filter((entry) => entry.name.length > 0)
    .sort((left, right) => right.prefilter - left.prefilter)
    .slice(0, TRIGRAM_SHORTLIST);

  const scored: DrugCandidate[] = shortlist
    .map((entry) => ({
      name: entry.name,
      score: similarity(normalised, normaliseDrugToken(entry.name)),
    }))
    .sort((left, right) => right.score - left.score);

  const candidates = scored
    .filter((candidate) => candidate.score >= MIN_CANDIDATE_SCORE)
    .slice(0, MAX_CANDIDATES);
  return { asRead, normalised, candidates, selected: selectIfConfident(candidates) };
}
