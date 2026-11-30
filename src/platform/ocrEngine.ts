/**
 * The OCR engine port (ADR-015, ADR-062).
 *
 * `expo-ai-kit` wraps Apple Vision on iOS and ML Kit on Android. Their trees differ — Vision reports
 * one line per block, ML Kit paragraph-like blocks with several lines — so this module flattens both
 * into `OcrLine[]` and tags the result with the engine, which is what selects the confidence
 * thresholds downstream. Nothing above this file knows which engine ran.
 *
 * The native module is imported **inside** the functions: a Jest test can import the normaliser and
 * the interface without loading a native binding.
 */
import { Platform } from 'react-native';

import type { OcrBounds, OcrEngineId, OcrLine } from '@/domain';

/** One page's recognised text, in reading order, with 1-based page numbers. */
export interface RecognizedTextPage {
  readonly page: number;
  readonly lines: readonly OcrLine[];
  /** The engine's own whole-page text; the parsers re-derive their own from `lines`. */
  readonly text: string;
}

/**
 * Why a read failed, in the few terms the scan screen can say something useful about.
 *
 * `model_not_downloaded` is the Android first-use case: the script model arrives through Google Play
 * services and needs a connection once. It is a real state with its own message, not a generic error.
 */
export type RecognitionFailure =
  | 'device_unsupported'
  | 'engine_disabled'
  | 'model_not_downloaded'
  | 'language_unsupported'
  | 'image_unreadable'
  | 'failed';

export class RecognitionError extends Error {
  readonly failure: RecognitionFailure;

  constructor(failure: RecognitionFailure, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RecognitionError';
    this.failure = failure;
  }
}

export interface RecognitionEngine {
  /** Which engine this device runs, for the per-engine confidence gate. */
  readonly engine: OcrEngineId;
  /**
   * Makes the engine ready. On Android this is the one call that may download a script model; it is
   * idempotent and resolves immediately once the model is present. iOS resolves immediately.
   */
  prepare(): Promise<void>;
  recognizePage(imageUri: string, page: number): Promise<RecognizedTextPage>;
}

/** The structural slice of `expo-ai-kit`'s `RecognizedTextBlock` this module consumes. */
export interface RawRecognizedLine {
  readonly text: string;
  readonly bounds?: OcrBounds;
  /** 0–1 when the engine reports it; Vision omits it for some lines. */
  readonly confidence?: number;
}

export interface RawRecognizedBlock {
  readonly text: string;
  readonly bounds?: OcrBounds;
  /** ML Kit fills these; Vision fills one per block. Absent when the engine gave only block text. */
  readonly lines?: readonly RawRecognizedLine[];
}

/**
 * Both engine shapes into one list of lines.
 *
 * A block without `lines` still yields a line, so an engine that reports only paragraph text does
 * not lose the page. Blank lines are dropped: they carry no value and would only lengthen the
 * recognised-text section.
 */
export function flattenRecognitionBlocks(
  blocks: readonly RawRecognizedBlock[],
  page: number,
): OcrLine[] {
  const lines: OcrLine[] = [];

  for (const block of blocks) {
    const blockLines = block.lines ?? [];
    if (blockLines.length === 0) {
      const text = block.text.trim();
      if (text) lines.push({ text, page, confidence: null, bounds: block.bounds ?? null });
      continue;
    }
    for (const line of blockLines) {
      const text = line.text.trim();
      if (!text) continue;
      lines.push({
        text,
        page,
        confidence:
          typeof line.confidence === 'number' && Number.isFinite(line.confidence)
            ? Math.min(1, Math.max(0, line.confidence))
            : null,
        bounds: line.bounds ?? block.bounds ?? null,
      });
    }
  }

  return lines;
}

/** The failure a native error represents. Reads `code` first, then the message's CODE: prefix. */
export function mapNativeError(error: unknown): RecognitionFailure {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  const message =
    typeof (error as { message?: unknown })?.message === 'string'
      ? (error as { message: string }).message
      : '';
  const code =
    typeof rawCode === 'string' && rawCode
      ? rawCode
      : (message.match(/[A-Z][A-Z_]{4,}/)?.[0] ?? '');

  switch (code) {
    case 'DEVICE_NOT_SUPPORTED':
      return 'device_unsupported';
    case 'VISION_NOT_ENABLED':
      return 'engine_disabled';
    case 'MODEL_NOT_DOWNLOADED':
      return 'model_not_downloaded';
    case 'LANGUAGE_NOT_SUPPORTED':
      return 'language_unsupported';
    case 'IMAGE_DECODE_FAILED':
      return 'image_unreadable';
    default:
      return 'failed';
  }
}

export interface RecognitionEngineOptions {
  /** Injectable for tests; defaults to the running platform. */
  readonly platform?: 'ios' | 'android' | 'other';
  /** Android script models; the default reads Latin script, which is what these documents are. */
  readonly languages?: readonly string[];
}

/** The real engine. Native imports are lazy so this module stays test-friendly. */
export function createRecognitionEngine({
  platform,
  languages,
}: RecognitionEngineOptions = {}): RecognitionEngine {
  const os = platform ?? detectPlatform();
  const engineId: OcrEngineId =
    os === 'ios' ? 'apple-vision' : os === 'android' ? 'ml-kit' : 'unknown';

  return {
    engine: engineId,

    async prepare() {
      if (engineId !== 'ml-kit') return;
      try {
        const { prepareVision } = await import('expo-ai-kit');
        await prepareVision({ features: ['text-recognition'] });
      } catch (error) {
        throw new RecognitionError(
          mapNativeError(error),
          'The text recognition model could not be prepared.',
          { cause: error },
        );
      }
    },

    async recognizePage(imageUri, page) {
      try {
        const { recognizeText } = await import('expo-ai-kit');
        const result = await recognizeText(
          { uri: imageUri },
          languages && languages.length > 0 ? { languages: [...languages] } : undefined,
        );
        return { page, lines: flattenRecognitionBlocks(result.blocks, page), text: result.text };
      } catch (error) {
        throw new RecognitionError(mapNativeError(error), 'The document could not be read.', {
          cause: error,
        });
      }
    },
  };
}

function detectPlatform(): 'ios' | 'android' | 'other' {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'other';
}
