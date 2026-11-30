/**
 * Fakes for the platform ports (ADR-032).
 *
 * They are plain objects with recorded interactions, so a service or a component test never loads
 * a native module and never needs a device. Only tests import this module.
 */
import type { OcrEngineId } from '@/domain';

import type { BackupFiles } from '../backupFiles';
import type { DocumentPicker } from '../documentPicker';
import type { ExportFiles } from '../exportFiles';
import type { FileSharer } from '../fileSharer';
import type { ImageLibraryPicker } from '../imageLibraryPicker';
import type { ImageProcessor, ProcessedImage } from '../imageProcessor';
import { type RecognitionEngine, RecognitionError, type RecognitionFailure } from '../ocrEngine';
import type { PdfPageRequest, PdfPrinter, PdfResult } from '../pdfPrinter';
import type { PdfPageImage, PdfThumbnailer } from '../pdfThumbnail';
import { renderAllPages } from '../pdfThumbnail';
import type { PickedFile, PickOutcome } from '../pickerTypes';
import type { ZipArchiver, ZipCreateOptions, ZipEntry, ZipExtractOptions } from '../zipArchiver';

/** A synthetic picked file; never a real one. */
export function pickedFile(overrides: Partial<PickedFile> = {}): PickedFile {
  return {
    uri: 'file:///fake/picked.jpg',
    name: 'synthetic-photo.jpg',
    mime: 'image/jpeg',
    bytes: 120_000,
    ...overrides,
  };
}

function queue<T>(outcomes: readonly T[], fallback: T) {
  let index = 0;
  return () => {
    const value = outcomes[index] ?? fallback;
    index += 1;
    return value;
  };
}

export interface ImageLibraryPickerFake extends ImageLibraryPicker {
  readonly calls: () => number;
}

export function createFakeImageLibraryPicker(
  outcomes: readonly PickOutcome[] = [{ status: 'cancelled' }],
): ImageLibraryPickerFake {
  let calls = 0;
  const next = queue(outcomes, { status: 'cancelled' });
  return {
    calls: () => calls,
    async pickImages() {
      calls += 1;
      return next();
    },
  };
}

export interface DocumentPickerFake extends DocumentPicker {
  readonly calls: () => number;
  /** Calls to the zip picker specifically. */
  readonly archiveCalls: () => number;
}

export function createFakeDocumentPicker(
  outcomes: readonly PickOutcome[] = [{ status: 'cancelled' }],
  archiveOutcomes: readonly PickOutcome[] = [{ status: 'cancelled' }],
): DocumentPickerFake {
  let calls = 0;
  let archiveCalls = 0;
  const next = queue(outcomes, { status: 'cancelled' });
  const nextArchive = queue(archiveOutcomes, { status: 'cancelled' });
  return {
    calls: () => calls,
    archiveCalls: () => archiveCalls,
    async pickDocuments() {
      calls += 1;
      return next();
    },
    async pickArchive() {
      archiveCalls += 1;
      return nextArchive();
    },
  };
}

export interface ImageProcessorCall {
  readonly uri: string;
  readonly maxLongEdge: number;
  readonly compress: number;
  readonly flattenTransparency: boolean;
}

export interface ImageProcessorFake extends ImageProcessor {
  readonly calls: ImageProcessorCall[];
}

export function createFakeImageProcessor(
  options: { readonly fail?: boolean; readonly size?: number } = {},
): ImageProcessorFake {
  const calls: ImageProcessorCall[] = [];
  return {
    calls,
    async prepareJpeg(input): Promise<ProcessedImage> {
      calls.push(input);
      if (options.fail) throw new Error('fake image processor failure');
      const size = options.size ?? Math.min(input.maxLongEdge, 2000);
      return {
        uri: `file:///fake/processed-${calls.length}.jpg`,
        width: size,
        height: Math.round(size / 2),
      };
    },
  };
}

export interface PdfThumbnailerFake extends PdfThumbnailer {
  readonly calls: { uri: string; maxLongEdge: number }[];
  /** How many pages the fake document has; `renderPages` stops there like the library does. */
  pageCount: number;
}

export function createFakePdfThumbnailer(
  options: { readonly fail?: boolean; readonly pageCount?: number } = {},
): PdfThumbnailerFake {
  const calls: { uri: string; maxLongEdge: number }[] = [];
  const generate = async (
    page: number,
  ): Promise<{ uri: string; width: number; height: number }> => {
    if (options.fail) throw new Error('fake pdf renderer failure');
    if (page >= (fake.pageCount ?? 0)) {
      throw Object.assign(new Error('Page is outside the document'), { code: 'INVALID_PAGE' });
    }
    return { uri: `file:///fake/page-${page + 1}.jpg`, width: 400, height: 566 };
  };
  const fake: PdfThumbnailerFake = {
    calls,
    pageCount: options.pageCount ?? 3,
    async renderFirstPage(uri, maxLongEdge): Promise<PdfPageImage> {
      calls.push({ uri, maxLongEdge });
      return generate(0);
    },
    async renderPages(uri, maxLongEdge, renderOptions = {}) {
      calls.push({ uri, maxLongEdge });
      // The real loop lives in `renderAllPages`, so the fake obeys the same cap and error contract.
      return renderAllPages(generate, renderOptions);
    },
  };
  return fake;
}

export interface RecognitionEngineFake extends RecognitionEngine {
  readonly calls: { uri: string; page: number }[];
  prepared: boolean;
  /** Line texts per page (0-based); a page past the end returns no lines. */
  pages: string[][];
  /** When set, `prepare`/`recognizePage` throw it, to drive the error paths. */
  failure: RecognitionFailure | null;
  /** Confidence every fake line carries; lower it to drive the Check chips. */
  confidence: number;
}

export function createFakeRecognitionEngine(
  options: {
    readonly pages?: string[][];
    readonly failure?: RecognitionFailure | null;
    readonly confidence?: number;
    readonly engine?: OcrEngineId;
  } = {},
): RecognitionEngineFake {
  const calls: { uri: string; page: number }[] = [];
  const fake: RecognitionEngineFake = {
    engine: options.engine ?? 'apple-vision',
    prepared: false,
    pages: options.pages ?? [],
    failure: options.failure ?? null,
    confidence: options.confidence ?? 0.95,
    calls,
    async prepare() {
      if (fake.failure) throw new RecognitionError(fake.failure, 'fake prepare failure');
      fake.prepared = true;
    },
    async recognizePage(uri, page) {
      calls.push({ uri, page });
      if (fake.failure) throw new RecognitionError(fake.failure, 'fake recognition failure');
      const texts = fake.pages[page - 1] ?? [];
      return {
        page,
        lines: texts.map((text) => ({ text, page, confidence: fake.confidence, bounds: null })),
        text: texts.join('\n'),
      };
    },
  };
  return fake;
}

export interface FileSharerFake extends FileSharer {
  readonly calls: { uri: string; mimeType: string }[];
  /** Set false to simulate a platform without a share sheet. */
  available: boolean;
}

export function createFakeFileSharer(): FileSharerFake {
  const calls: { uri: string; mimeType: string }[] = [];
  const fake: FileSharerFake = {
    calls,
    available: true,
    async share(uri, { mimeType }) {
      if (!fake.available) return 'unavailable';
      calls.push({ uri, mimeType });
      return 'shared';
    },
  };
  return fake;
}

export interface PdfPrinterFake extends PdfPrinter {
  readonly calls: PdfPageRequest[];
  /** Set true to simulate a rendering failure. */
  fail: boolean;
  /** Pages the fake reports; the real count comes from the print engine. */
  pages: number;
}

export function createFakePdfPrinter(options: { readonly pages?: number } = {}): PdfPrinterFake {
  const calls: PdfPageRequest[] = [];
  const fake: PdfPrinterFake = {
    calls,
    fail: false,
    pages: options.pages ?? 1,
    async print(request): Promise<PdfResult> {
      calls.push(request);
      if (fake.fail) throw new Error('fake pdf printer failure');
      return { uri: `file:///fake/cache/Print/${calls.length}.pdf`, numberOfPages: fake.pages };
    },
  };
  return fake;
}

export interface ExportFilesFake extends ExportFiles {
  readonly adopted: { tempUri: string; fileName: string }[];
  /** File names currently in the fake cache folder. */
  readonly files: string[];
  /** Total files removed by every `clearPrevious` call. */
  cleared: number;
  /** Set true to simulate a file move that fails. */
  fail: boolean;
}

export function createFakeExportFiles(initialFiles: readonly string[] = []): ExportFilesFake {
  const fake: ExportFilesFake = {
    adopted: [],
    files: [...initialFiles],
    cleared: 0,
    fail: false,
    async adopt(tempUri, fileName) {
      if (fake.fail) throw new Error('fake export files failure');
      fake.adopted.push({ tempUri, fileName });
      if (!fake.files.includes(fileName)) fake.files.push(fileName);
      return `file:///fake/cache/exports/${fileName}`;
    },
    async clearPrevious() {
      const removed = fake.files.length;
      fake.files.length = 0;
      fake.cleared += removed;
      return removed;
    },
  };
  return fake;
}

interface FakeArchive {
  readonly entries: Map<string, Uint8Array>;
  encrypted: boolean;
}
/** `Record<string, string | Uint8Array>` → the bytes a zip would hold. */
function toBytes(contents: string | Uint8Array): Uint8Array {
  return typeof contents === 'string' ? new TextEncoder().encode(contents) : contents;
}

/**
 * A `ZipArchiver` that keeps archives in memory (Phase 5, ADR-055).
 *
 * It can act as a recorder (nothing is read or written; calls are listed) or, when the caller wires
 * `readSource`, `listSource` and `writeFile`, as a real archive over the test's in-memory file
 * system — which is what the round-trip test needs.
 */
export interface ZipArchiverFake extends ZipArchiver {
  /** Publishes an archive a restore test can pick. */
  addArchive(
    archiveUri: string,
    entries: Record<string, string | Uint8Array>,
    encrypted?: boolean,
  ): void;
  /** Entries the fake wrote when `create` ran. */
  contentsOf(archiveUri: string): Map<string, Uint8Array> | null;
  readonly created: { sourceDirectoryUri: string; archiveUri: string; password?: string }[];
  readonly extracted: { archiveUri: string; destinationUri: string; password?: string }[];
  /** Makes the next call of that kind reject, for failure injection. */
  failNext(operation: 'create' | 'extractAll' | 'list', message?: string): void;
  readonly listCalls: string[];
  readSource?: (absoluteUri: string) => Uint8Array | null;
  listSource?: (absoluteDirectoryUri: string) => readonly string[];
  writeFile?: (absoluteUri: string, bytes: Uint8Array) => void;
}

export function createFakeZipArchiver(): ZipArchiverFake {
  const archives = new Map<string, FakeArchive>();
  const created: ZipArchiverFake['created'] = [];
  const extracted: ZipArchiverFake['extracted'] = [];
  const listCalls: string[] = [];
  const failures = new Map<string, string>();

  const takeFailure = (operation: string): string | null => {
    const message = failures.get(operation);
    if (message === undefined) return null;
    failures.delete(operation);
    return message;
  };

  return {
    created,
    extracted,
    listCalls,

    addArchive(archiveUri, entries, encrypted = false) {
      const map = new Map<string, Uint8Array>();
      for (const [path, contents] of Object.entries(entries)) map.set(path, toBytes(contents));
      archives.set(archiveUri, { entries: map, encrypted });
    },

    contentsOf: (archiveUri) => archives.get(archiveUri)?.entries ?? null,

    failNext(operation, message = `fake zip ${operation} failure`) {
      failures.set(operation, message);
    },

    async list(archiveUri) {
      listCalls.push(archiveUri);
      const failure = takeFailure('list');
      if (failure) throw new Error(failure);
      const archive = archives.get(archiveUri);
      if (!archive) throw new Error(`No such archive: ${archiveUri}`);
      const entries: ZipEntry[] = [];
      for (const [path, bytes] of archive.entries) {
        entries.push({ path, bytes: bytes.length, directory: false, encrypted: archive.encrypted });
      }
      return entries;
    },

    async create(archiveUri, sourceDirectoryUri, options?: ZipCreateOptions) {
      const failure = takeFailure('create');
      if (failure) throw new Error(failure);
      created.push({ archiveUri, sourceDirectoryUri, password: options?.password });

      const entries = new Map<string, Uint8Array>();
      const sources = this.listSource?.(sourceDirectoryUri) ?? [];
      for (const uri of sources) {
        const bytes = this.readSource?.(uri);
        if (!bytes) continue;
        entries.set(uri.slice(sourceDirectoryUri.length + 1), bytes);
      }
      archives.set(archiveUri, { entries, encrypted: Boolean(options?.password) });
    },

    async extractAll(archiveUri, destinationUri, options?: ZipExtractOptions) {
      const failure = takeFailure('extractAll');
      if (failure) throw new Error(failure);
      extracted.push({ archiveUri, destinationUri, password: options?.password });
      const archive = archives.get(archiveUri);
      if (!archive) throw new Error(`No such archive: ${archiveUri}`);
      for (const [path, bytes] of archive.entries) {
        this.writeFile?.(`${destinationUri}/${path}`, bytes);
      }
    },

    async isEncrypted(archiveUri) {
      return archives.get(archiveUri)?.encrypted ?? false;
    },
  };
}

export interface BackupFilesFake extends BackupFiles {
  /** File names currently in the fake cache folder. */
  readonly files: string[];
  /** Total files removed by every `clearPrevious` call. */
  cleared: number;
}

export function createFakeBackupFiles(initialFiles: readonly string[] = []): BackupFilesFake {
  const fake: BackupFilesFake = {
    files: [...initialFiles],
    cleared: 0,
    directoryUri: () => 'file:///fake/cache/backups',
    async clearPrevious() {
      const removed = fake.files.length;
      fake.files.length = 0;
      fake.cleared += removed;
      return removed;
    },
  };
  return fake;
}
