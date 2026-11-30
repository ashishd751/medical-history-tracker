/**
 * The document picker (Files on iOS, the system document UI on Android).
 *
 * Used for both PDFs and images that are not in the photo library. `copyToCacheDirectory` is on so
 * the returned URI is readable at once; the import pipeline copies from it into staging and the
 * cache copy can then be forgotten.
 */
import * as ExpoDocumentPicker from 'expo-document-picker';

import type { PickOutcome } from './pickerTypes';

export interface DocumentPicker {
  /** Opens the system document picker. Multiple selection is allowed. */
  pickDocuments(): Promise<PickOutcome>;
  /**
   * Opens the system document picker filtered to zip archives (Phase 5).
   *
   * Android reports a zip as `application/zip` from Downloads and as
   * `application/x-zip-compressed` from some file managers, so both are offered. If a device hides
   * the file behind an unknown MIME type the user can still reach it by renaming or through the
   * "all files" scope of the picker; the archive itself is validated after picking either way.
   */
  pickArchive(): Promise<PickOutcome>;
}

async function pick(type: string[], multiple: boolean): Promise<PickOutcome> {
  try {
    const result = await ExpoDocumentPicker.getDocumentAsync({
      type,
      copyToCacheDirectory: true,
      multiple,
    });

    if (result.canceled) return { status: 'cancelled' };

    return {
      status: 'picked',
      limited: false,
      files: result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name,
        mime: asset.mimeType ?? '',
        bytes: asset.size ?? 0,
      })),
    };
  } catch (error) {
    return { status: 'failed', detail: String(error) };
  }
}

export const expoDocumentPicker: DocumentPicker = {
  pickDocuments: () => pick(['image/*', 'application/pdf'], true),

  pickArchive: () => pick(['application/zip', 'application/x-zip-compressed'], false),
};
