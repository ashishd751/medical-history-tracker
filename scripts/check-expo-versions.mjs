#!/usr/bin/env node
/**
 * Deterministic Expo version check (ADR-081).
 *
 * `npx expo-doctor` compares installed packages against Expo's *published* list, which changes when
 * Expo ships a patch. That made a green pull request turn red without a code change (C4). This
 * script instead compares the installed versions against `expo/bundledNativeModules.json`, which
 * ships *inside* the installed `expo` package and is therefore pinned by `package-lock.json`:
 * the same lockfile always produces the same verdict, with no network access.
 *
 *   node scripts/check-expo-versions.mjs
 *
 * Exit code 1 lists every package whose installed version is outside the range the installed SDK
 * requires. `expo` itself is not in that map (it is the root); the scheduled `expo-doctor` job in CI
 * covers root and non-native drift.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Reads a JSON file from the repository. */
function readJson(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8'));
}

/** "1.2.3" -> [1, 2, 3]; tolerates a leading "v" and a missing patch. */
function parse(version) {
  const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?/.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

/** Compares two [major, minor, patch] triples. */
function compare(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

/**
 * True when `version` satisfies `range`. Only the forms Expo's map actually uses are supported;
 * anything else is reported as unsupported rather than silently passing.
 */
function satisfies(version, range) {
  const installed = parse(version);
  const wanted = range.trim();
  if (!installed) return { ok: false, reason: 'unparseable installed version' };
  if (wanted === '*' || wanted === 'latest') return { ok: true };

  const operator = wanted.startsWith('~') ? '~' : wanted.startsWith('^') ? '^' : '=';
  const base = parse(operator === '=' ? wanted : wanted.slice(1));
  if (!base) return { ok: false, reason: 'unsupported range syntax' };

  if (operator === '=') return { ok: compare(installed, base) === 0 };
  if (operator === '~') {
    // ~1.2.3 allows 1.2.x >= 1.2.3
    const sameMinor = installed[0] === base[0] && installed[1] === base[1];
    return { ok: sameMinor && compare(installed, base) >= 0 };
  }
  // ^1.2.3 allows 1.x.y >= 1.2.3; ^0.2.3 allows 0.2.x >= 0.2.3
  const sameMajor = installed[0] === base[0];
  const minorAtLeast = base[0] === 0 ? installed[1] === base[1] : true;
  return { ok: sameMajor && minorAtLeast && compare(installed, base) >= 0 };
}

const manifest = readJson('package.json');
const bundled = readJson('node_modules/expo/bundledNativeModules.json');

const declared = {
  ...manifest.dependencies,
  ...manifest.devDependencies,
};

const problems = [];
let checked = 0;

for (const [name, installedRange] of Object.entries(declared)) {
  const required = bundled[name];
  if (typeof required !== 'string') continue;

  const installed = readJson(`node_modules/${name}/package.json`).version;
  checked += 1;

  const verdict = satisfies(installed, required);
  if (!verdict.ok) {
    problems.push(
      `${name}: installed ${installed}, the installed Expo SDK requires ${required}` +
        (verdict.reason ? ` (${verdict.reason})` : '') +
        ` (declared as ${installedRange})`,
    );
  }
}

if (problems.length > 0) {
  console.error('Expo SDK version check failed:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('');
  console.error('Run `npx expo install --check` and rebuild the native projects.');
  process.exit(1);
}

console.log(`Expo SDK version check passed (${checked} packages match the installed SDK).`);
