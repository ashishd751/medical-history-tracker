/**
 * Scan to fill: one document, read on the device, turned into a prefill (ADR-064).
 *
 * The pipeline is a straight line and every step is injected, so the whole thing runs in Jest:
 *
 *   pick → stage through the attachment pipeline (EXIF fix, resize, thumbnail, hash)
 *        → prepare the engine (Android may download a script model here, once)
 *        → rasterise a PDF page by page (capped) or use the staged image
 *        → recognise each page, flattening both engines into one line list
 *        → classify, parse, return the extraction plus the staged file the review form shows
 *
 * Nothing here writes a record. The service hands back what the form should be seeded with; saving
 * stays on the normal path so the profile sync and the "Profile updated" sheet are untouched.
 *
 * A read that fails keeps the staged file and returns it, because the useful next step is "attach
 * the file and fill in manually". A run the user cancels removes its own files before returning;
 * nothing else ever deletes a draft's earlier attachments.
 */
import type { FileStore } from '@/data';
import {
  assessHandwriting,
  capOcrText,
  classifyDocument,
  type ExtractionKind,
  type ExtractionResult,
  type OcrEngineId,
  type OcrLine,
  parseBloodGroup,
  parseDoctorName,
  parseDocumentDate,
  parseFacility,
  parseLabReport,
  parsePatientName,
  parsePrescription,
  parseVitals,
} from '@/domain';
import { type AppError, appError } from '@/lib/errors';
import { DEFAULT_MAX_SCAN_PAGES, type PdfThumbnailer, RecognitionError } from '@/platform';
import { strings } from '@/ui/strings';

import type { StagedAttachment } from '../attachments/attachmentDraft';
import type {
  AttachmentService,
  ImportProblem,
  ImportRequest,
  ImportResult,
} from '../attachments/attachmentService';

/** Long edge the OCR engine reads at; the same size the attachment pipeline stores. */
export const SCAN_MAX_LONG_EDGE = 2000;

export type ScanSource = 'library' | 'files';

export type ScanPhase = 'preparing' | 'rendering' | 'reading' | 'parsing';

export interface ScanProgress {
  readonly phase: ScanPhase;
  /** 1-based, when the phase is per page. */
  readonly page?: number;
  readonly pageCount?: number;
}

export interface ScanRequest {
  readonly source: ScanSource;
  readonly personId: string;
  readonly draftId: string;
  /** Attachments already on the draft or record, for the per-record cap. */
  readonly existingAttachments: number;
  /** The user's choice on the Add sheet; `null` asks the classifier. */
  readonly kind: ExtractionKind | null;
}

export interface ScanRecognitionEngine {
  readonly engine: OcrEngineId;
  prepare(): Promise<void>;
  recognizePage(uri: string, page: number): Promise<{ readonly lines: readonly OcrLine[] }>;
}

export interface ScanDeps {
  readonly attachments: AttachmentService;
  readonly engine: ScanRecognitionEngine;
  readonly pdf: PdfThumbnailer;
  readonly files: FileStore;
  readonly onProgress?: (progress: ScanProgress) => void;
  /** Checked between pages, so a long PDF stops promptly. */
  readonly isCancelled?: () => boolean;
}

export type ScanOutcome =
  | { readonly status: 'cancelled' }
  | { readonly status: 'denied'; readonly limited: boolean }
  | { readonly status: 'failed'; readonly problem: ImportProblem }
  | {
      readonly status: 'error';
      readonly error: AppError;
      /**
       * The files this attempt staged, kept so the screen can offer "Attach the file and fill in
       * manually" (ADR-064). The caller owns them from here: either the form takes them over or
       * Cancel removes them.
       */
      readonly staged: readonly StagedAttachment[];
    }
  | {
      readonly status: 'scanned';
      readonly extraction: ExtractionResult;
      readonly kind: ExtractionKind;
      /** The file the review form shows pinned at the top. */
      readonly previewUri: string | null;
      readonly staged: readonly StagedAttachment[];
    };

function roleFor(kind: ExtractionKind | null): ImportRequest['role'] {
  if (kind === 'lab_report') return 'lab_report';
  if (kind === 'prescription') return 'prescription';
  return 'other';
}

/** A recognition failure as the one sentence the user will read. */
function recognitionError(error: unknown): AppError {
  const failure = error instanceof RecognitionError ? error.failure : 'failed';
  switch (failure) {
    case 'model_not_downloaded':
    case 'device_unsupported':
    case 'engine_disabled':
    case 'language_unsupported':
      return appError('RECOGNITION_UNAVAILABLE', strings.scan.modelMissing, error);
    case 'image_unreadable':
      return appError('FILE_CORRUPT', strings.scan.unreadable, error);
    default:
      return appError('RECOGNITION_FAILED', strings.scan.engineFailed, error);
  }
}

function pdfError(error: unknown): AppError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (code === 'INVALID_FILE' || code === 'PASSWORD_PROTECTED') {
    return appError('FILE_CORRUPT', strings.scan.unreadable, error);
  }
  return appError('RECOGNITION_FAILED', strings.scan.engineFailed, error);
}

/**
 * The header fields of a document the classifier called "other".
 *
 * A receipt still has a date and a doctor's name on it, and those are the only things worth
 * pre-filling; there are no readings or drugs to guess at.
 */
function headerOnlyExtraction(
  lines: readonly OcrLine[],
  engine: OcrEngineId,
  pageCount: number,
): ExtractionResult {
  return {
    kind: 'other',
    engine,
    pageCount,
    date: parseDocumentDate(lines, engine),
    patientName: parsePatientName(lines, engine),
    doctorName: parseDoctorName(lines, engine),
    facility: parseFacility(lines, engine),
    bloodType: parseBloodGroup(lines, engine),
    vitals: parseVitals(lines, engine),
    readings: [],
    medications: [],
    text: capOcrText(lines.map((line) => line.text).join('\n')),
  };
}

/** Removes only the files this attempt staged, so a draft's earlier attachments survive. */
async function discardStaged(deps: ScanDeps, staged: readonly StagedAttachment[]): Promise<void> {
  if (staged.length > 0) await deps.attachments.removeStaged(staged);
}

function noFileProblem(): ImportProblem {
  return {
    error: appError('UNSUPPORTED_FILE_TYPE', 'The picker returned no scannable file.'),
    message: strings.scan.unreadable,
  };
}

export async function scanDocument(deps: ScanDeps, request: ScanRequest): Promise<ScanOutcome> {
  const progress = deps.onProgress ?? (() => undefined);
  const importRequest: ImportRequest = {
    role: roleFor(request.kind),
    personId: request.personId,
    draftId: request.draftId,
    existingCount: request.existingAttachments,
  };

  const imported: ImportResult =
    request.source === 'library'
      ? await deps.attachments.importFromLibrary(importRequest)
      : await deps.attachments.importFromFiles(importRequest);

  if (imported.status === 'cancelled') return { status: 'cancelled' };
  if (imported.status === 'denied') return { status: 'denied', limited: imported.limited };
  if (imported.status === 'failed') return { status: 'failed', problem: imported.problem };

  const staged = imported.attachments;
  const first = staged[0];
  if (!first) return { status: 'failed', problem: imported.problems[0] ?? noFileProblem() };

  const fail = (error: AppError): ScanOutcome => ({ status: 'error', error, staged });

  progress({ phase: 'preparing' });
  try {
    await deps.engine.prepare();
  } catch (error) {
    return fail(recognitionError(error));
  }

  const sourceUri = deps.files.toUri(first.stagedRelPath);
  let pageUris: { uri: string; page: number }[] = [{ uri: sourceUri, page: 1 }];
  let previewUri: string | null = sourceUri;

  if (first.mime === 'application/pdf') {
    progress({ phase: 'rendering', page: 1 });
    try {
      const rendered = await deps.pdf.renderPages(sourceUri, SCAN_MAX_LONG_EDGE, {
        maxPages: DEFAULT_MAX_SCAN_PAGES,
        onPage: (page) => progress({ phase: 'rendering', page: page + 1 }),
      });
      if (rendered.truncated) {
        return fail(appError('TOO_MANY_PAGES', strings.scan.tooManyPages(DEFAULT_MAX_SCAN_PAGES)));
      }
      pageUris = rendered.pages.map((page, index) => ({ uri: page.uri, page: index + 1 }));
      previewUri = rendered.pages[0]?.uri ?? null;
    } catch (error) {
      return fail(pdfError(error));
    }
  }

  const lines: OcrLine[] = [];
  for (const entry of pageUris) {
    if (deps.isCancelled?.()) {
      await discardStaged(deps, staged);
      return { status: 'cancelled' };
    }
    progress({ phase: 'reading', page: entry.page, pageCount: pageUris.length });
    try {
      const page = await deps.engine.recognizePage(entry.uri, entry.page);
      lines.push(...page.lines);
    } catch (error) {
      return fail(recognitionError(error));
    }
  }

  // A document with nothing readable is a message, not a form full of blanks.
  if (lines.every((line) => line.text.trim().length === 0)) {
    return fail(appError('RECOGNITION_NO_TEXT', strings.scan.noText));
  }

  progress({ phase: 'parsing' });
  const kind = request.kind ?? classifyDocument(lines).kind;
  const options = { engine: deps.engine.engine, pageCount: pageUris.length };
  const parsed =
    kind === 'lab_report'
      ? parseLabReport(lines, options)
      : kind === 'prescription'
        ? parsePrescription(lines, options)
        : headerOnlyExtraction(lines, deps.engine.engine, pageUris.length);

  // The user may have let the classifier decide, so the document's role is only known now. The
  // row written on save uses this, not the placeholder role the picker was asked for (ADR-065).
  const role = roleFor(kind);

  // Is this handwriting? (ADR-074) The detector reads the same engine-independent lines the parsers
  // did, so both platforms get one rule, and the verdict travels with the extraction into the draft
  // and from there into `attachment.handwriting_likely` on save.
  const assessment = assessHandwriting({ lines, engine: deps.engine.engine, kind });

  return {
    status: 'scanned',
    extraction: {
      ...parsed,
      kind,
      handwriting: {
        likely: assessment.likely,
        score: assessment.score,
        reasons: [...assessment.reasons],
      },
    },
    kind,
    previewUri,
    staged: staged.map((attachment) => ({ ...attachment, role })),
  };
}
