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

/**
 * The failure a native error represents. Reads `code` first, then known message shapes.
 *
 * The message check exists because a fresh Android install does not produce a code: ML Kit raises
 * `MlKitException: Waiting for the text optional module to be downloaded. Please wait.` from the
 * recogniser, and the JS error carries that sentence, not `MODEL_NOT_DOWNLOADED`. Without this the
 * first scan on a new phone said "could not be read, try again" — advice that can never work until
 * the model arrives (T8/A6, ADR-080).
 */
export function mapNativeError(error: unknown): RecognitionFailure {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  const message =
    typeof (error as { message?: unknown })?.message === 'string'
      ? (error as { message: string }).message
      : '';
  const cause =
    typeof (error as { cause?: unknown })?.cause === 'object' &&
    (error as { cause?: unknown }).cause !== null
      ? String((error as { cause: { message?: unknown } }).cause.message ?? '')
      : '';
  const text = `${message} ${cause}`;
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
      break;
  }

  // ML Kit's wording for "the script model has not arrived yet", with and without the exception name.
  if (/text optional module to be downloaded|waiting for the .* to be downloaded/i.test(text)) {
    return 'model_not_downloaded';
  }
  if (/MlKitException[^]*downloa/i.test(text)) return 'model_not_downloaded';
  return 'failed';
}

/** What expo-ai-kit's `getVisionAvailability().textRecognition` can say. */
export interface VisionTextAvailability {
  readonly status: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  readonly reason?: string;
}

/**
 * Why text recognition cannot run yet, or `null` when it can.
 *
 * `prepareVision` resolves as soon as the Play services module is *queued*, so on a fresh Android
 * install with no connection it resolves and the first recognition then fails with a generic error
 * — the user was told "could not be read, try again", which can never work until the model lands.
 * Asking availability turns that into the true message: the reader is not installed yet, connect
 * once (T8/A6, ADR-080). Kept pure so the rule is tested without a device or a native mock.
 */
export function visionUnavailable(
  text: VisionTextAvailability | undefined | null,
): RecognitionFailure | null {
  if (!text || text.status === 'available') return null;
  if (text.status === 'unavailable') {
    if (text.reason === 'not-enabled') return 'engine_disabled';
    // 'platform' (web) and 'device' (no Google Play services) are not fixed by downloading anything.
    if (text.reason === 'platform' || text.reason === 'device') return 'device_unsupported';
    return 'model_not_downloaded';
  }
  return 'model_not_downloaded';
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

      let prepareError: unknown = null;
      let availability: VisionTextAvailability | null = null;
      let sdk: typeof import('expo-ai-kit');
      try {
        sdk = await import('expo-ai-kit');
      } catch (error) {
        throw new RecognitionError(
          mapNativeError(error),
          'The text recognition model could not be prepared.',
          { cause: error },
        );
      }

      // `prepareVision` resolves once the Play services module is *queued*, and on a device that
      // cannot download it the call itself throws. Either way the honest answer comes from asking
      // what is actually on the device: that is what turns "could not be read, try again" into
      // "the reader is not installed yet, connect once" (T8/A6, ADR-080).
      try {
        await sdk.prepareVision({ features: ['text-recognition'] });
      } catch (error) {
        prepareError = error;
      }
      try {
        const result = await sdk.getVisionAvailability();
        availability = result?.textRecognition ?? null;
      } catch {
        availability = null;
      }

      const failure = visionUnavailable(availability);
      if (failure) {
        throw new RecognitionError(
          failure,
          'The text recognition model is not ready on this device.',
          {
            ...(prepareError ? { cause: prepareError } : {}),
          },
        );
      }
      if (prepareError) {
        throw new RecognitionError(
          mapNativeError(prepareError),
          'The text recognition model could not be prepared.',
          { cause: prepareError },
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
