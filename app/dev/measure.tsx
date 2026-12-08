/**
 * Developer-only measurement harness for Phase 7 (D1/T9).
 *
 * It exists because the handwriting detector has to be measured against the owner's real samples, and
 * the only place the engines run is a device. Drop files into the app's `Documents/measure/` folder,
 * open `/dev/measure`, and it reads every one, runs the platform engine, scores the page with
 * `assessHandwriting`, and writes `measure/report.json` next to them so the numbers can be pulled off
 * the device without screenshots.
 *
 * Two verdicts are recorded per file: `signalsOnly` (the dictionary and line signals on a `lab_report`)
 * and `withFallback` (the same page treated as a prescription, i.e. with ADR-071's fallback). Reporting
 * both is what makes the fallback's cost visible instead of arguable.
 *
 * This route is not linked from anywhere and carries no user-facing promise; it is a developer tool.
 */
import { Directory, File, File as FsFile, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { assessHandwriting, type ExtractionKind, parsePrescription } from '@/domain';
import { createRecognitionEngine, defaultPdfThumbnailer } from '@/platform';
import { AppButton, AppCard, AppScreen, AppText, spacing } from '@/ui';

interface MeasureMedication {
  /** The literal token, i.e. what the form shows *before* the formulary is consulted (D8 "before"). */
  readonly readAs: string | null;
  /** The name after correction — what the form shows (D8 "after"). */
  readonly name: string;
  /** Up to three formulary candidates, so top-3 accuracy can be computed off-device. */
  readonly candidates: readonly string[];
  readonly dose: string | null;
  readonly frequency: string | null;
  readonly durationDays: number | null;
}

interface Row {
  readonly file: string;
  readonly engine: string;
  readonly pages: number;
  readonly lines: number;
  readonly words: number;
  readonly hitRate: number | null;
  readonly irregularity: number | null;
  readonly confidence: number | null;
  readonly score: number;
  readonly signalsOnly: boolean;
  readonly withFallback: boolean;
  readonly reasons: readonly string[];
  /** Timing, added for T8/A6: OCR per page and PDF rasterising do not exist without it. */
  readonly prepareMs: number;
  readonly rasterizeMs: number;
  readonly recognizeMs: number;
  readonly parseMs: number;
  /** Line confidence stats, the evidence behind the printed-page gate. */
  readonly lineConfidenceMin: number | null;
  readonly lineConfidenceMean: number | null;
  readonly linesBelowGate: number;
  readonly medications: readonly MeasureMedication[];
  readonly readings: number;
  readonly vitals: readonly string[];
}

const MEASURE_DIR = 'measure';

function round(value: number | null): number | null {
  return value === null ? null : Math.round(value * 1000) / 1000;
}

export default function MeasureScreen() {
  // Developer-only, and a deep link must not reach it in a release build (owner's answer, 2 Dec
  // 2026). The guard is a wrapper rather than an early return so the harness's hooks are called in
  // one order; in a release bundle `__DEV__` is false and the harness never mounts, so nothing runs.
  if (!__DEV__) {
    return (
      <AppScreen title="Measure handwriting">
        <AppText variant="body">Not available in this build.</AppText>
      </AppScreen>
    );
  }
  return <MeasureHarness />;
}

function MeasureHarness() {
  const [rows, setRows] = useState<readonly Row[]>([]);
  const [status, setStatus] = useState('Ready. Tap Run.');
  const [busy, setBusy] = useState(false);

  async function run(): Promise<void> {
    setBusy(true);
    setRows([]);
    const collected: Row[] = [];
    try {
      const engine = createRecognitionEngine();
      setStatus(`Preparing ${engine.engine}…`);
      const prepareStarted = Date.now();
      await engine.prepare();
      const prepareMs = Date.now() - prepareStarted;

      const dir = new Directory(Paths.document, MEASURE_DIR);
      if (!dir.exists) dir.create({ intermediates: true });
      const files = dir
        .list()
        .filter(
          (entry): entry is FsFile =>
            entry instanceof FsFile && /\.(jpe?g|png|pdf)$/i.test(entry.name),
        )
        .sort((left, right) => left.name.localeCompare(right.name));

      setStatus(`${files.length} files in Documents/${MEASURE_DIR}.`);

      for (const file of files) {
        const isPdf = file.name.toLowerCase().endsWith('.pdf');
        let rasterizeMs = 0;
        let pageUris: string[];
        if (isPdf) {
          const rasterStarted = Date.now();
          pageUris = (
            await defaultPdfThumbnailer.renderPages(file.uri, 2000, {
              maxPages: 3,
              onPage: () => undefined,
            })
          ).pages.map((page) => page.uri);
          rasterizeMs = Date.now() - rasterStarted;
        } else {
          pageUris = [file.uri];
        }

        const recognizeStarted = Date.now();
        const lines: Awaited<ReturnType<typeof engine.recognizePage>>['lines'][number][] = [];
        for (const [index, uri] of pageUris.entries()) {
          const page = await engine.recognizePage(uri, index + 1);
          lines.push(...page.lines);
        }
        const recognizeMs = Date.now() - recognizeStarted;

        const signalsOnly = assessHandwriting({
          lines,
          engine: engine.engine,
          kind: 'lab_report' satisfies ExtractionKind,
        });
        const withFallback = assessHandwriting({
          lines,
          engine: engine.engine,
          kind: 'prescription' satisfies ExtractionKind,
        });

        const parseStarted = Date.now();
        const parsed = parsePrescription(lines, { engine: engine.engine });
        const parseMs = Date.now() - parseStarted;

        const confidences = lines
          .map((line) => line.confidence)
          .filter((value): value is number => value !== null);

        collected.push({
          file: file.name,
          engine: engine.engine,
          pages: pageUris.length,
          lines: lines.length,
          words: signalsOnly.signals.wordsExamined,
          hitRate: round(signalsOnly.signals.dictionaryHitRate),
          irregularity: round(signalsOnly.signals.lineIrregularity),
          confidence: round(signalsOnly.signals.confidence),
          score: round(signalsOnly.score) ?? 0,
          signalsOnly: signalsOnly.likely,
          withFallback: withFallback.likely,
          reasons: signalsOnly.reasons,
          prepareMs,
          rasterizeMs,
          recognizeMs,
          parseMs,
          lineConfidenceMin: round(confidences.length ? Math.min(...confidences) : null),
          lineConfidenceMean: round(
            confidences.length
              ? confidences.reduce((sum, value) => sum + value, 0) / confidences.length
              : null,
          ),
          linesBelowGate: confidences.filter((value) => value < 0.7).length,
          medications: parsed.medications.map((medication) => ({
            readAs: medication.readAs ?? null,
            name: medication.name.value,
            candidates: medication.nameCandidates.map((candidate) => candidate.name),
            dose: medication.dose,
            frequency: medication.frequency?.value ?? null,
            durationDays: medication.durationDays,
          })),
          readings: parsed.readings.length,
          vitals: Object.entries(parsed.vitals ?? {})
            .filter(([, value]) => value !== null)
            .map(([key, value]) => key + '=' + String((value as { value: number }).value)),
        });
        setRows([...collected]);
        setStatus(`Done ${collected.length} of ${files.length}.`);
      }

      const report = new File(dir, `report-${engine.engine}.json`);
      report.create({ overwrite: true });
      // `writeSync`: the async `write` is a promise in SDK 58, and the report has to be on disk before
      // the screen can be left (AGENTS.md rule 7).
      report.writeSync(JSON.stringify({ engine: engine.engine, rows: collected }, null, 1));
      setStatus(`${collected.length} files measured. Report: ${report.name}`);
    } catch (error) {
      setStatus(`Failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  }

  // The run has no interactive step worth a tap, and this screen is developer-only: it starts when
  // it opens, so a device run needs nothing but the route.
  useEffect(() => {
    const timer = setTimeout(() => void run(), 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <AppScreen title="Measure handwriting">
      <ScrollView contentContainerStyle={styles.body}>
        <AppCard>
          <AppText variant="body">{status}</AppText>
          <AppButton label="Run measurement" onPress={() => void run()} disabled={busy} />
        </AppCard>
        {rows.map((row) => (
          <AppCard key={row.file} variant="quiet">
            <AppText variant="label">{row.file}</AppText>
            <AppText variant="caption">
              {`${row.engine} · ${row.pages}p · ${row.lines} lines · ${row.words} words`}
            </AppText>
            <AppText variant="caption">
              {`hit ${row.hitRate ?? '—'} · irr ${row.irregularity ?? '—'} · conf ${
                row.confidence ?? '—'
              } · score ${row.score}`}
            </AppText>
            <AppText variant="caption">
              {`signals: ${row.signalsOnly ? 'HANDWRITTEN' : 'printed'} · fallback: ${
                row.withFallback ? 'HANDWRITTEN' : 'printed'
              }`}
            </AppText>
            {row.reasons.length > 0 ? (
              <AppText variant="caption">{row.reasons.join(', ')}</AppText>
            ) : null}
          </AppCard>
        ))}
        <View style={styles.spacer} />
      </ScrollView>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, padding: spacing.md },
  spacer: { height: spacing.xl },
});
