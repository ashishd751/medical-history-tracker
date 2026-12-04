/**
 * @jest-environment node
 */
import {
  createRecognitionEngine,
  flattenRecognitionBlocks,
  mapNativeError,
  RecognitionError,
  visionUnavailable,
} from './ocrEngine';

describe('flattenRecognitionBlocks', () => {
  it('flattens Apple Vision, where every block is one line', () => {
    const lines = flattenRecognitionBlocks(
      [
        {
          text: 'Hemoglobin 13.5 g/dL',
          bounds: { x: 0, y: 0.1, width: 1, height: 0.03 },
          lines: [
            {
              text: 'Hemoglobin 13.5 g/dL',
              bounds: { x: 0, y: 0.1, width: 1, height: 0.03 },
              confidence: 0.96,
            },
          ],
        },
        {
          text: 'Platelets 250',
          bounds: { x: 0, y: 0.2, width: 1, height: 0.03 },
          lines: [
            {
              text: 'Platelets 250',
              bounds: { x: 0, y: 0.2, width: 1, height: 0.03 },
              confidence: 0.9,
            },
          ],
        },
      ],
      1,
    );

    expect(lines).toEqual([
      {
        text: 'Hemoglobin 13.5 g/dL',
        page: 1,
        confidence: 0.96,
        bounds: { x: 0, y: 0.1, width: 1, height: 0.03 },
      },
      {
        text: 'Platelets 250',
        page: 1,
        confidence: 0.9,
        bounds: { x: 0, y: 0.2, width: 1, height: 0.03 },
      },
    ]);
  });

  it('flattens ML Kit, where one block carries several lines', () => {
    const lines = flattenRecognitionBlocks(
      [
        {
          text: 'COMPLETE BLOOD COUNT\nHemoglobin 13.5 g/dL',
          bounds: { x: 0, y: 0.1, width: 1, height: 0.2 },
          lines: [
            {
              text: 'COMPLETE BLOOD COUNT',
              bounds: { x: 0, y: 0.1, width: 1, height: 0.03 },
              confidence: 0.88,
            },
            {
              text: 'Hemoglobin 13.5 g/dL',
              bounds: { x: 0, y: 0.14, width: 1, height: 0.03 },
              confidence: 0.77,
            },
          ],
        },
      ],
      2,
    );

    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatchObject({ text: 'Hemoglobin 13.5 g/dL', page: 2, confidence: 0.77 });
  });

  it('keeps a block that reports only paragraph text, at unknown confidence', () => {
    const lines = flattenRecognitionBlocks(
      [{ text: 'Total Cholesterol 5.6', bounds: { x: 0, y: 0, width: 1, height: 0.1 } }],
      1,
    );
    expect(lines).toEqual([
      {
        text: 'Total Cholesterol 5.6',
        page: 1,
        confidence: null,
        bounds: { x: 0, y: 0, width: 1, height: 0.1 },
      },
    ]);
  });

  it('drops blank lines and clamps a confidence outside 0..1', () => {
    const lines = flattenRecognitionBlocks(
      [
        {
          text: 'x',
          lines: [
            { text: '   ', confidence: 0.9 },
            { text: 'Sodium 140', confidence: 1.4 },
            { text: 'Potassium 4.1', confidence: -2 },
          ],
        },
      ],
      1,
    );

    expect(lines.map((line) => [line.text, line.confidence])).toEqual([
      ['Sodium 140', 1],
      ['Potassium 4.1', 0],
    ]);
  });

  it('falls back to the block bounds when a line has none', () => {
    const blockBounds = { x: 0.1, y: 0.2, width: 0.8, height: 0.1 };
    const lines = flattenRecognitionBlocks(
      [{ text: 'x', bounds: blockBounds, lines: [{ text: 'TSH 2.1' }] }],
      1,
    );
    expect(lines[0]?.bounds).toBe(blockBounds);
  });
});

describe('visionUnavailable', () => {
  it('says the reader is not installed when the model has not arrived (T8/A6)', () => {
    // A fresh install with no connection: prepareVision resolves because the module is only queued.
    expect(visionUnavailable({ status: 'downloadable' })).toBe('model_not_downloaded');
    expect(visionUnavailable({ status: 'downloading' })).toBe('model_not_downloaded');
  });

  it('stays quiet when the model is on the device', () => {
    expect(visionUnavailable({ status: 'available' })).toBeNull();
    expect(visionUnavailable(null)).toBeNull();
    expect(visionUnavailable(undefined)).toBeNull();
  });

  it('does not suggest a download when OCR cannot work on this device at all', () => {
    expect(visionUnavailable({ status: 'unavailable', reason: 'device' })).toBe(
      'device_unsupported',
    );
    expect(visionUnavailable({ status: 'unavailable', reason: 'platform' })).toBe(
      'device_unsupported',
    );
    expect(visionUnavailable({ status: 'unavailable', reason: 'not-enabled' })).toBe(
      'engine_disabled',
    );
  });
});

describe('mapNativeError', () => {
  it('reads the code property', () => {
    expect(mapNativeError({ code: 'MODEL_NOT_DOWNLOADED' })).toBe('model_not_downloaded');
    expect(mapNativeError({ code: 'DEVICE_NOT_SUPPORTED' })).toBe('device_unsupported');
    expect(mapNativeError({ code: 'VISION_NOT_ENABLED' })).toBe('engine_disabled');
    expect(mapNativeError({ code: 'LANGUAGE_NOT_SUPPORTED' })).toBe('language_unsupported');
    expect(mapNativeError({ code: 'IMAGE_DECODE_FAILED' })).toBe('image_unreadable');
  });

  it('finds the CODE: prefix inside a wrapped native message', () => {
    const wrapped =
      "Call to function 'ExpoAiKit.recognizeText' has been rejected.\n→ Caused by: java.lang.RuntimeException: MODEL_NOT_DOWNLOADED:latin:Model file not found";
    expect(mapNativeError(new Error(wrapped))).toBe('model_not_downloaded');
  });

  it('recognises ML Kit saying the model has not arrived yet (T8: a fresh Android install)', () => {
    // The exact wording the emulator's logcat carried on a device where Google Play services had
    // never downloaded the text module. It arrives with no code, so a code-only mapping sent the
    // user to "could not be read, try again" — advice that cannot work until the model lands.
    const message =
      'com.google.mlkit.common.MlKitException: Waiting for the text optional module to be downloaded. Please wait.';
    expect(mapNativeError(new Error(message))).toBe('model_not_downloaded');
    // The same sentence, wrapped the way expo-ai-kit wraps a native rejection.
    expect(
      mapNativeError(
        new Error(
          "Call to function 'ExpoAiKit.recognizeText' has been rejected. Caused by: " + message,
        ),
      ),
    ).toBe('model_not_downloaded');
    // …and when it arrives as the cause of another error.
    expect(
      mapNativeError({ message: 'The document could not be read.', cause: new Error(message) }),
    ).toBe('model_not_downloaded');
  });

  it('falls back to failed for anything it does not recognise', () => {
    expect(mapNativeError(new Error('something broke'))).toBe('failed');
    expect(mapNativeError(null)).toBe('failed');
    expect(mapNativeError('a string')).toBe('failed');
  });
});

describe('createRecognitionEngine', () => {
  it('picks the engine id the gate needs', () => {
    expect(createRecognitionEngine({ platform: 'ios' }).engine).toBe('apple-vision');
    expect(createRecognitionEngine({ platform: 'android' }).engine).toBe('ml-kit');
    expect(createRecognitionEngine({ platform: 'other' }).engine).toBe('unknown');
  });

  it('has nothing to prepare on iOS, so prepare() resolves without touching the native module', async () => {
    await expect(createRecognitionEngine({ platform: 'ios' }).prepare()).resolves.toBeUndefined();
  });

  it('exposes a typed error the feature layer can map without importing the native package', () => {
    const error = new RecognitionError('model_not_downloaded', 'needs the model');
    expect(error).toBeInstanceOf(Error);
    expect(error.failure).toBe('model_not_downloaded');
    expect(error.name).toBe('RecognitionError');
  });
});
