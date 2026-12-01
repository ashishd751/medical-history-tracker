/**
 * The real dependencies for the scan pipeline.
 *
 * A separate module, like `backupDeps.ts`, so a component test mocks this one file instead of
 * loading `expo-ai-kit`, the PDF thumbnailer and `expo-sqlite` (ADR-064). The attachment service is
 * the same singleton the record form uses, so a scanned file stages exactly the way a picked one
 * does — EXIF fix, resize, thumbnail, hash — and `moveIntoPlace` later finds it where it expects.
 */
import { getFileStore } from '@/data';
import { createRecognitionEngine, defaultPdfThumbnailer } from '@/platform';

import { getAttachmentService } from '../attachments/attachmentDeps';
import type { ScanDeps } from './scanService';

export function createScanDeps(): ScanDeps {
  return {
    attachments: getAttachmentService(),
    engine: createRecognitionEngine(),
    pdf: defaultPdfThumbnailer,
    files: getFileStore(),
  };
}
