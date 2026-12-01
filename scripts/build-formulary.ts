/**
 * Build the bundled drug-name formulary (ADR-069, ADR-072).
 *
 * Two sources, merged into one name list:
 *
 * 1. **RxNorm's Current Prescribable Content** (U.S. NLM, public domain) — the generic backbone, and
 *    the only place a non-brand spelling comes from.
 * 2. **Indian medicine brand names**, from `junioralive/Indian-Medicine-Dataset` (MIT). Indian
 *    prescriptions are written with brand names, which the US subset does not contain at all, so
 *    without this the matcher cannot recognise a single line of a real Indian prescription.
 *
 * Run it by hand; the app never downloads anything, and the generated asset is the only thing that
 * ships.
 *
 * ```bash
 * curl -L -o /tmp/rxnorm-prescribe.zip \
 *   https://download.nlm.nih.gov/rxnorm/RxNorm_full_prescribe_MMDDYYYY.zip   # newest release
 * unzip -o /tmp/rxnorm-prescribe.zip 'rrf/RXNCONSO.RRF' -d /tmp/rxnorm
 * curl -L -o /tmp/indian-medicines.csv \
 *   https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/DATA/indian_medicine_data.csv
 *
 * node scripts/build-formulary.ts \
 *   --source /tmp/rxnorm/rrf/RXNCONSO.RRF \
 *   --indian-brands /tmp/indian-medicines.csv \
 *   --release 2026-11-02
 * ```
 *
 * `RXNCONSO.RRF` is pipe-delimited with no header; the fields read here are
 * `12 SAB | 13 TTY | 2 LAT | 15 STR`. Only English `RXNORM` atoms are kept, and only three term
 * types: `IN` (ingredient), `PIN` (precise ingredient) and `BN` (brand name). The clinical-drug
 * types (`SCD`, `SBD`, …) spell out strength and dose form, which the scan form already models in
 * its own fields; carrying them would bloat the asset with strings the matcher cannot use.
 *
 * From the Indian CSV only the **product name** is read, and only its brand stem: `Augmentin 625 Duo
 * Tablet` becomes `Augmentin`. Prices, manufacturers and compositions are not extracted — the matcher
 * needs a name to compare against, nothing else, and keeping the output to names keeps the asset
 * small and the licence question narrow.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const RXNORM_SOURCE = 'RxNorm Current Prescribable Content (U.S. National Library of Medicine)';
const INDIAN_SOURCE = 'Indian medicine brand names (junioralive/Indian-Medicine-Dataset)';
const KEPT_TERM_TYPES = new Set(['IN', 'PIN', 'BN']);
const OUT_PATH = 'assets/formulary/formulary.json';

interface Options {
  readonly source: string;
  readonly indianBrands: string | null;
  readonly minPacks: number;
  readonly release: string;
  readonly out: string;
}

function parseArgs(argv: readonly string[]): Options {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined || !arg.startsWith('--')) continue;
    const next = argv[index + 1];
    if (next === undefined) continue;
    values.set(arg.slice(2), next);
    index += 1;
  }

  const source = values.get('source');
  if (!source) {
    throw new Error('Missing --source <path to rrf/RXNCONSO.RRF>. See the header of this file.');
  }
  const release = values.get('release');
  if (!release || !/^\d{4}-\d{2}-\d{2}$/.test(release)) {
    throw new Error('Missing or malformed --release <YYYY-MM-DD> (the RxNorm release date).');
  }
  return {
    source,
    indianBrands: values.get('indian-brands') ?? null,
    minPacks: Number(values.get('min-packs') ?? 2),
    release,
    out: values.get('out') ?? OUT_PATH,
  };
}

/** Field indexes are zero-based, matching the RRF order minus one. */
const FIELD_LAT = 1;
const FIELD_SAB = 11;
const FIELD_TTY = 12;
const FIELD_STR = 14;

/**
 * A drug name as a prescription prints it. The `IN` list also holds chemical ingredients
 * (`.alpha.-terpinene`), which no clinician writes on a prescription and the matcher would only score
 * noise against, so a name has to start with a letter and stay within ordinary name characters.
 */
const NAME_SHAPE = /^[A-Za-z][A-Za-z0-9 .,'()/+-]*$/;
const CHEMICAL_NOISE = /\.-|\.\(|,\s*\(?\d/;

function readNames(rrf: string): string[] {
  const byName = new Map<string, string>();
  for (const line of rrf.split('\n')) {
    if (line.length === 0) continue;
    const fields = line.split('|');
    if (fields[FIELD_SAB] !== 'RXNORM') continue;
    if (fields[FIELD_LAT] !== 'ENG') continue;
    const tty = fields[FIELD_TTY];
    if (tty === undefined || !KEPT_TERM_TYPES.has(tty)) continue;
    const name = (fields[FIELD_STR] ?? '').trim();
    if (name.length < 3 || name.length > 60) continue;
    if (!/[a-z]/i.test(name) || !NAME_SHAPE.test(name) || CHEMICAL_NOISE.test(name)) continue;
    // A brand name repeats an ingredient's spelling often enough that deduping by lower case keeps
    // the asset honest: the matcher only needs one entry per spelling.
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, name);
  }
  return [...byName.values()].sort((left, right) => left.localeCompare(right));
}

/** A CSV row, honouring the quotes the compositions column needs. */
function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      fields.push(current);
      current = '';
    } else {
      current += character;
    }
  }
  fields.push(current);
  return fields;
}

/**
 * Words that end the brand and start the pack description: `Augmentin 625 Duo Tablet` → `Augmentin`.
 *
 * A number, a strength or a dose form always ends the stem, so `Pan 40 Tablet`, `Zedex Syrup` and
 * `Liv 52` become `Pan`, `Zedex` and `Liv`. Two-word brands survive (`A to Z`, `Moxikind CV`) because
 * a second token is kept when it is not one of these words.
 */
const STEM_STOP_WORDS = new Set([
  'tablet',
  'tablets',
  'capsule',
  'capsules',
  'syrup',
  'suspension',
  'injection',
  'infusion',
  'cream',
  'gel',
  'drops',
  'lotion',
  'ointment',
  'powder',
  'solution',
  'spray',
  'inhaler',
  'respules',
  'sachet',
  'strip',
  'bottle',
  'tube',
  'pack',
  'of',
  'for',
  'oral',
  'ip',
  'bp',
  'usp',
  'and',
  'with',
  'mg',
  'ml',
  'mcg',
  'gm',
  'iu',
]);

/** The brand stem of a product name, or `''` when there is nothing usable. */
export function brandStem(name: string): string {
  const tokens = name
    .replace(/\//g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0);
  const kept: string[] = [];
  for (const token of tokens) {
    const lower = token.toLowerCase().replace(/[.,()]/g, '');
    if (STEM_STOP_WORDS.has(lower)) break;
    if (/\d/.test(token)) break;
    if (token.length > 20) break;
    kept.push(token.replace(/[.,()]$/g, ''));
    if (kept.length === 2) break;
  }
  if (kept.length === 2 && (kept[1] ?? '').length <= 2) kept.pop();
  const stem = kept.join(' ').trim();
  return /[a-z]/i.test(stem) && stem.length >= 3 && stem.length <= 40 ? stem : '';
}

/**
 * The names a product contributes: its stem, and — when the stem is two words — its first word too.
 *
 * `Crocin Advance Tablet` has to make `Crocin` available: that is what a prescription says, and the
 * two-word stem alone would leave a household brand unrecognisable. `Augmentin 625 Duo Tablet` gives
 * `Augmentin` twice, which the de-duplication absorbs.
 */
function stemsFor(name: string): string[] {
  const stem = brandStem(name);
  if (stem.length === 0) return [];
  const [first, ...rest] = stem.split(' ');
  if (rest.length > 0 && first !== undefined && first.length >= 4) return [stem, first];
  return [stem];
}

/**
 * The brand stems of every product that is not marked discontinued, with how many products share the
 * stem.
 *
 * That count is the only popularity signal the file carries, and it matters: a brand sold in twenty
 * packs is one a prescription is likely to name, while a stem seen once is a single obscure SKU. It is
 * what `--min-packs` filters on.
 */
function readIndianBrands(csv: string): Map<string, number> {
  const counts = new Map<string, number>();
  const display = new Map<string, string>();
  const lines = csv.split('\n');
  const header = parseCsvLine(lines[0] ?? '');
  const nameColumn = header.findIndex((column) => column.trim().toLowerCase() === 'name');
  const discontinuedColumn = header.findIndex(
    (column) => column.trim().toLowerCase() === 'is_discontinued',
  );
  if (nameColumn < 0)
    throw new Error('The Indian CSV has no "name" column. Check --indian-brands.');

  for (const line of lines.slice(1)) {
    if (line.trim().length === 0) continue;
    const fields = parseCsvLine(line);
    const discontinued = (fields[discontinuedColumn] ?? '').trim().toUpperCase() === 'TRUE';
    if (discontinued) continue;
    for (const stem of stemsFor(fields[nameColumn] ?? '')) {
      const key = stem.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!display.has(key)) display.set(key, stem);
    }
  }

  const out = new Map<string, number>();
  for (const [key, count] of counts) out.set(display.get(key) ?? key, count);
  return out;
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const generics = readNames(readFileSync(resolve(options.source), 'utf8'));
  if (generics.length < 1000) {
    throw new Error(
      `Only ${generics.length} names were read; that is not a formulary. Check --source.`,
    );
  }

  const brandsByStem = options.indianBrands
    ? readIndianBrands(readFileSync(resolve(options.indianBrands), 'utf8'))
    : new Map<string, number>();
  const allBrands = [...brandsByStem.keys()].sort((left, right) => left.localeCompare(right));
  // A stem seen in `minPacks` products or more is a product line rather than one obscure SKU. The
  // rest are dropped from the *asset* — not because they are wrong, but because 145k names cost the
  // device a trigram index it cannot afford for a name a prescription is unlikely to carry.
  const minPacks = options.minPacks;
  const brands =
    minPacks <= 1
      ? allBrands
      : allBrands.filter((brand) => (brandsByStem.get(brand) ?? 0) >= minPacks);
  if (options.indianBrands && brands.length < 1000) {
    throw new Error(
      `Only ${brands.length} brand names survived --min-packs. Check --indian-brands.`,
    );
  }

  // One list for the matcher; the split is kept in the asset for the About screen and the ADR.
  const byNormalised = new Map<string, string>();
  for (const name of generics) byNormalised.set(name.toLowerCase(), name);
  for (const brand of brands) {
    const key = brand.toLowerCase();
    if (!byNormalised.has(key)) byNormalised.set(key, brand);
  }
  const names = [...byNormalised.values()].sort((left, right) => left.localeCompare(right));

  const asset = {
    sources: [
      {
        name: RXNORM_SOURCE,
        licence: 'public domain',
        names: generics.length,
      },
      {
        name: INDIAN_SOURCE,
        licence: 'MIT',
        licenceUrl: 'https://github.com/junioralive/Indian-Medicine-Dataset/blob/main/LICENSE',
        names: brands.length,
      },
    ],
    release: options.release,
    minPacks,
    generatedBy: 'scripts/build-formulary.ts',
    termTypes: [...KEPT_TERM_TYPES],
    count: names.length,
    generics: generics.length,
    brands: brands.length,
    names,
  };

  const out = resolve(options.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(asset)}\n`, 'utf8');
  process.stdout.write(
    `Wrote ${names.length} names (${generics.length} RxNorm, ${brands.length} Indian brands) to ${out}\n`,
  );
}

main();
