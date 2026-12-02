/**
 * @jest-environment node
 */
import { createFileStore } from '@/data/fileStore';
import { createMemoryFileSystem } from '@/data/testing/memoryFileSystem';
import { appError } from '@/lib/errors';
import { createFakePdfThumbnailer, createFakeRecognitionEngine } from '@/platform/testing/fakes';

import type { StagedAttachment } from '../attachments/attachmentDraft';
import type { AttachmentService, ImportResult } from '../attachments/attachmentService';
import { type ScanDeps, scanDocument } from './scanService';

const LAB_TEXT = ['Hemoglobin 13.5 g/dL 13.0 - 17.0', 'Platelets 250 10^3/µL 150 - 410'];
const SCRIPT_TEXT = ['Tab Metformin 500 mg BD x 30 days', 'Dr. A. Synthetic'];

function stagedFile(mime: 'image/jpeg' | 'application/pdf' = 'image/jpeg'): StagedAttachment {
  return {
    id: 'a1',
    draftId: 'd1',
    role: 'other',
    mime,
    sha256: 'a'.repeat(64),
    bytes: 100,
    stagedRelPath: 'staging/d1/a1.jpg',
    stagedThumbRelPath: 'staging/d1/thumbs/a1.jpg',
  };
}

interface Harness {
  readonly deps: ScanDeps;
  readonly removed: string[][];
  readonly imports: { source: 'library' | 'files'; role: string }[];
  readonly progress: string[];
}

function harness(
  options: {
    readonly mime?: 'image/jpeg' | 'application/pdf';
    readonly importResult?: ImportResult;
    readonly pages?: string[][];
    readonly confidence?: number;
    readonly failure?: 'model_not_downloaded' | 'image_unreadable' | 'failed' | null;
    readonly pageCount?: number;
    readonly cancelAfterFirstPage?: boolean;
  } = {},
): Harness {
  const port = createMemoryFileSystem({ 'staging/d1/a1.jpg': 'bytes' });
  const files = createFileStore(port);
  const removed: string[][] = [];
  const imports: { source: 'library' | 'files'; role: string }[] = [];
  const progress: string[] = [];

  const importResult: ImportResult = options.importResult ?? {
    status: 'staged',
    attachments: [stagedFile(options.mime)],
    limited: false,
    problems: [],
  };

  const attachments = {
    async importFromLibrary(request: { role: string }) {
      imports.push({ source: 'library', role: request.role });
      return importResult;
    },
    async importFromFiles(request: { role: string }) {
      imports.push({ source: 'files', role: request.role });
      return importResult;
    },
    async removeStaged(entries: readonly StagedAttachment[]) {
      removed.push(entries.map((entry) => entry.stagedRelPath));
    },
  } as unknown as AttachmentService;

  const engine = createFakeRecognitionEngine({
    pages: options.pages ?? [LAB_TEXT],
    confidence: options.confidence ?? 0.95,
    failure: options.failure ?? null,
  });

  let reads = 0;
  const deps: ScanDeps = {
    attachments,
    engine: {
      get engine() {
        return engine.engine;
      },
      prepare: () => engine.prepare(),
      recognizePage: (uri, page) => {
        reads += 1;
        return engine.recognizePage(uri, page);
      },
    },
    pdf: createFakePdfThumbnailer({ pageCount: options.pageCount ?? 3 }),
    files,
    onProgress: (update) => progress.push(`${update.phase}${update.page ? `:${update.page}` : ''}`),
    isCancelled: options.cancelAfterFirstPage ? () => reads >= 1 : undefined,
  };

  return { deps, removed, imports, progress };
}

const request = {
  source: 'library' as const,
  personId: 'p1',
  draftId: 'd1',
  existingAttachments: 0,
  kind: null,
};

describe('scanDocument', () => {
  it('reads a picked photo, classifies it and returns the prefill plus the staged file', async () => {
    const test = harness();
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('scanned');
    if (outcome.status !== 'scanned') return;
    expect(outcome.kind).toBe('lab_report');
    expect(outcome.extraction.readings.map((reading) => reading.analyteId)).toEqual([
      'hemoglobin',
      'platelets',
    ]);
    expect(outcome.previewUri).toContain('staging/d1/a1.jpg');
    expect(outcome.staged).toHaveLength(1);
    // The classifier decided this is a lab report, so the file's role follows that, not the
    // placeholder "other" the picker was asked for (ADR-065).
    expect(outcome.staged[0]?.role).toBe('lab_report');
    expect(test.imports[0]).toEqual({ source: 'library', role: 'other' });
    expect(test.progress).toEqual(['preparing', 'reading:1', 'parsing']);
  });

  it('honours the kind the user chose over the classifier', async () => {
    const test = harness({ pages: [SCRIPT_TEXT] });
    const outcome = await scanDocument(test.deps, { ...request, kind: 'prescription' });

    expect(outcome.status).toBe('scanned');
    if (outcome.status !== 'scanned') return;
    expect(outcome.kind).toBe('prescription');
    expect(outcome.extraction.medications[0]?.name.value).toBe('Metformin');
    expect(test.imports[0]?.role).toBe('prescription');
  });

  it('records that a printed page is not handwritten', async () => {
    const test = harness();
    const outcome = await scanDocument(test.deps, { ...request, kind: 'lab_report' });

    expect(outcome.status).toBe('scanned');
    if (outcome.status !== 'scanned') return;
    // A real printed report is mostly words the app knows, so the hit rate clears the bar (ADR-071).
    expect(outcome.extraction.handwriting).toMatchObject({ likely: false });
    expect(outcome.extraction.handwriting?.reasons).not.toContain('dictionary');
  });

  it('records that a page of engine guesses is handwritten (ADR-074)', async () => {
    // What a handwriting engine actually returns for cursive: tokens, not words.
    const test = harness({ pages: [['Sxq vbn zzp qwrt mko', 'Tzll brm ffe jjk wwq']] });
    const outcome = await scanDocument(test.deps, { ...request, kind: 'lab_report' });

    expect(outcome.status).toBe('scanned');
    if (outcome.status !== 'scanned') return;
    expect(outcome.extraction.handwriting?.likely).toBe(true);
    expect(outcome.extraction.handwriting?.reasons).toContain('dictionary');
    expect(outcome.extraction.handwriting?.score).toBeGreaterThanOrEqual(0.5);

    // The verdict replaces whatever the parsers left behind, so a garbled prescription keeps it too.
    const script = harness({ pages: [['Sxq vbn zzp qwrt mko', 'Tzll brm ffe jjk wwq']] });
    const prescription = await scanDocument(script.deps, { ...request, kind: 'prescription' });
    expect(prescription.status).toBe('scanned');
    if (prescription.status !== 'scanned') return;
    expect(prescription.extraction.handwriting?.likely).toBe(true);
  });

  it('falls back on a prescription that reads only partly, and clears the same page as a report', async () => {
    // 2 known words out of 10: past the dictionary bar (0.15) but under the "reads cleanly" bar
    // (0.30), which is exactly the band the prescription fallback exists for (ADR-071).
    const mixed = [['Metformin sxq vbn zzp qwrt', 'Platelets mko tzll brm ffe']];

    const asReport = await scanDocument(harness({ pages: mixed }).deps, {
      ...request,
      kind: 'lab_report',
    });
    expect(asReport.status).toBe('scanned');
    if (asReport.status !== 'scanned') return;
    expect(asReport.extraction.handwriting?.likely).toBe(false);

    const asPrescription = await scanDocument(harness({ pages: mixed }).deps, {
      ...request,
      kind: 'prescription',
    });
    expect(asPrescription.status).toBe('scanned');
    if (asPrescription.status !== 'scanned') return;
    expect(asPrescription.extraction.handwriting?.likely).toBe(true);
    expect(asPrescription.extraction.handwriting?.reasons).toEqual(['prescription-fallback']);
  });

  it('reads every page of a PDF in order', async () => {
    const test = harness({
      mime: 'application/pdf',
      pageCount: 3,
      pages: [LAB_TEXT, [], LAB_TEXT],
    });
    const outcome = await scanDocument(test.deps, { ...request, source: 'files' });

    expect(outcome.status).toBe('scanned');
    if (outcome.status !== 'scanned') return;
    expect(outcome.extraction.pageCount).toBe(3);
    expect(test.progress.filter((entry) => entry.startsWith('reading'))).toEqual([
      'reading:1',
      'reading:2',
      'reading:3',
    ]);
  });

  it('refuses a document longer than the page cap and hands the file back for manual entry', async () => {
    const test = harness({ mime: 'application/pdf', pageCount: 40 });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('error');
    if (outcome.status !== 'error') return;
    expect(outcome.error.code).toBe('TOO_MANY_PAGES');
    // Kept, not deleted: "attach the file and fill in manually" has to have a file (ADR-064).
    expect(outcome.staged).toHaveLength(1);
    expect(test.removed).toEqual([]);
  });

  it('says so when there is nothing readable, instead of opening a blank form', async () => {
    const test = harness({ pages: [['', '   ']] });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('error');
    if (outcome.status !== 'error') return;
    expect(outcome.error.code).toBe('RECOGNITION_NO_TEXT');
    expect(outcome.staged).toHaveLength(1);
    expect(test.removed).toEqual([]);
  });

  it('maps a missing Android text model to its own message', async () => {
    const test = harness({ failure: 'model_not_downloaded' });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('error');
    if (outcome.status !== 'error') return;
    expect(outcome.error.code).toBe('RECOGNITION_UNAVAILABLE');
  });

  it('maps an undecodable file to the corrupt-file message', async () => {
    const test = harness({ failure: 'image_unreadable' });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('error');
    if (outcome.status !== 'error') return;
    expect(outcome.error.code).toBe('FILE_CORRUPT');
  });

  it('stops between pages when the user cancels, and removes the staged file', async () => {
    const test = harness({
      mime: 'application/pdf',
      pageCount: 3,
      pages: [LAB_TEXT, LAB_TEXT, LAB_TEXT],
      cancelAfterFirstPage: true,
    });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('cancelled');
    expect(test.removed).toHaveLength(1);
  });

  it('passes a picker cancellation straight through without cleaning anything up', async () => {
    const test = harness({ importResult: { status: 'cancelled' } });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('cancelled');
    expect(test.removed).toEqual([]);
  });

  it('passes a refused file through with the attachment sentence', async () => {
    const test = harness({
      importResult: {
        status: 'failed',
        problem: {
          error: appError('FILE_TOO_LARGE', 'too big'),
          message: 'That file is too large.',
        },
      },
    });
    const outcome = await scanDocument(test.deps, request);

    expect(outcome.status).toBe('failed');
    if (outcome.status !== 'failed') return;
    expect(outcome.problem.error.code).toBe('FILE_TOO_LARGE');
  });

  it('reports a picker that handed back no file, without inventing a failure', async () => {
    const test = harness({
      importResult: { status: 'staged', attachments: [], limited: false, problems: [] },
    });
    const outcome = await scanDocument(test.deps, request);
    expect(outcome.status).toBe('failed');
    expect(test.removed).toEqual([]);
  });
});
