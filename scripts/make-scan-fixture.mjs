#!/usr/bin/env node
/**
 * Writes the synthetic documents the Maestro scan flows upload (T5, D10).
 *
 *   node scripts/make-scan-fixture.mjs --out .maestro/fixtures
 *
 * Two single-page A4 PDFs with invented content — an invented clinic, an invented person and
 * invented values — because a flow that reads a real scan would need a real scan, and real scans
 * never enter this repository (AGENTS.md non-negotiable 1). Copy the output onto the devices:
 *
 *   adb push .maestro/fixtures/lab-fixture.pdf /sdcard/Download/
 *   (iOS) drag it into the simulator and save it to "On My iPhone"
 *
 * The generator writes the PDF bytes itself (no dependency, no native module) so the fixture is
 * reproducible from a clean clone: `pdf(text)` below is a one-page Helvetica PDF with a single
 * content stream, which is all a text-only laboratory report needs.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;

/** Escape the three characters that would end a PDF string early. */
function escapeText(line) {
  return line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * One page of Helvetica 12pt lines, top down, 16pt apart.
 *
 * The xref offsets are string offsets: every character below is ASCII, so `length` is the byte
 * offset and the UTF-8 file the caller writes is byte-identical to what a PDF reader expects.
 */
function pdf(lines) {
  const content = ['BT', '/F1 12 Tf', '16 TL', '56 ' + (PAGE_HEIGHT - 72) + ' Td'];
  for (const line of lines) content.push(`(${escapeText(line)}) Tj T*`);
  content.push('ET');
  const stream = content.join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      '/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];

  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefAt = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out +=
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` + `startxref\n${xrefAt}\n%%EOF\n`;
  return out;
}

/** `DD/MM/YYYY` for today, which is the only date shape the app reads as a date without a time. */
function todayForFixture() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${now.getFullYear()}`;
}

const LAB = [
  'SYNTHETIC LABORATORY (test fixture)',
  '1 Example Road, Example City',
  '',
  'Patient: Example Person',
  'Age / Sex: 41 Y / Female',
  'Collected: 07/03/2025',
  'Reported: 08/03/2025',
  '',
  // One row per line, one space between the parts, no column headings: Apple Vision splits a
  // spaced-out table into a block of labels and a block of values, and the parser refuses to pair
  // blocks it cannot line up. `label value unit range` is the shape `alignColumnBlocks` emits.
  'Haemoglobin 13.5 g/dL 12.0 - 15.0',
  'Fasting Glucose 92 mg/dL 70 - 100',
  'Total Cholesterol 178 mg/dL 0 - 200',
  'Creatinine 0.9 mg/dL 0.6 - 1.3',
  '',
  'This document is generated test data and names nobody.',
];

const RX = [
  'SYNTHETIC CLINIC (test fixture)',
  '2 Example Street, Example City',
  '',
  'Dr. A. Example, MBBS',
  'Reg. No. EXAMPLE-0001',
  '',
  'Patient: Example Person',
  // Today, not a fixed past date: the profile keeps the newest measurement, so a backdated record
  // would fill the vitals and save them without ever showing the "Profile updated" sheet — the
  // A4 walk-through would then prove nothing. Two digits, because the app parses `DD/MM/YYYY`.
  `Date: ${todayForFixture()}`,
  // Vitals and a blood group so A4 and A5 have a document to walk through. 72 kg is deliberately
  // not the profile's 70 kg: a value that matches the profile would produce no "Profile updated".
  'Vitals: BP 122/78 mmHg, Weight 72 kg, Pulse 76',
  'Blood group: A positive',
  '',
  'Rx',
  '',
  '1. CROCIN DROPS',
  '   8 - Drop - Morning - 8 - Drop - Afternoon - 8 - Drop - Night',
  '   For 1 Day(s)',
  '',
  '2. BONNISAN DROPS',
  '   10 - Drop - Morning - 10 - Drop - Night',
  '   For 3 Day(s)',
  '   After food',
  '',
  // A strength with no separate dose: the form has no strength field, so `scanPrefill` puts it in
  // Dose (ADR-069) and it must arrive there, not disappear. The duration is on the same line
  // because a column-separated duration is not associated with its drug.
  '3. AZITHRAL 250 mg x 3 days',
  '',
  'This document is generated test data and names nobody.',
];

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const outDir = outIndex === -1 ? '.maestro/fixtures' : args[outIndex + 1];

mkdirSync(outDir, { recursive: true });
for (const [name, lines] of [
  ['lab-fixture.pdf', LAB],
  ['rx-fixture.pdf', RX],
]) {
  const path = join(outDir, name);
  writeFileSync(path, pdf(lines));
  process.stdout.write(`wrote ${path}\n`);
}
