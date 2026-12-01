/**
 * Build the bundled drug-name formulary from RxNorm's **Current Prescribable Content** subset
 * (ADR-069).
 *
 * Run it by hand; the app never downloads anything, and the generated asset is the only thing that
 * ships. The subset is public domain (U.S. National Library of Medicine) and deliberately excludes
 * the restricted source vocabularies that the full RxNorm release carries — using the full release
 * would pull licensed content into a public repository.
 *
 * ```bash
 * curl -L -o /tmp/rxnorm-prescribe.zip \
 *   https://download.nlm.nih.gov/rxnorm/RxNorm_full_prescribe_MMDDYYYY.zip   # newest release
 * unzip -o /tmp/rxnorm-prescribe.zip 'rrf/RXNCONSO.RRF' -d /tmp/rxnorm
 * node scripts/build-formulary.ts \
 *   --source /tmp/rxnorm/rrf/RXNCONSO.RRF --release 2026-11-02
 * ```
 *
 * `RXNCONSO.RRF` is pipe-delimited with no header; the fields read here are
 * `12 SAB | 13 TTY | 2 LAT | 15 STR`. Only English `RXNORM` atoms are kept, and only three term
 * types: `IN` (ingredient), `PIN` (precise ingredient) and `BN` (brand name). The clinical-drug
 * types (`SCD`, `SBD`, …) spell out strength and dose form, which the scan form already models in
 * its own fields; carrying them would bloat the asset with strings the matcher cannot use.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SOURCE = 'RxNorm Current Prescribable Content (U.S. National Library of Medicine)';
const KEPT_TERM_TYPES = new Set(['IN', 'PIN', 'BN']);
const OUT_PATH = 'assets/formulary/formulary.json';

interface Options {
  readonly source: string;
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
  return { source, release, out: values.get('out') ?? OUT_PATH };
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

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const rrf = readFileSync(resolve(options.source), 'utf8');
  const names = readNames(rrf);
  if (names.length < 1000) {
    throw new Error(
      `Only ${names.length} names were read; that is not a formulary. Check --source.`,
    );
  }

  const asset = {
    source: SOURCE,
    release: options.release,
    licence: 'public domain',
    generatedBy: 'scripts/build-formulary.ts',
    termTypes: [...KEPT_TERM_TYPES],
    count: names.length,
    names,
  };

  const out = resolve(options.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(asset)}\n`, 'utf8');
  process.stdout.write(`Wrote ${names.length} names to ${out}\n`);
}

main();
