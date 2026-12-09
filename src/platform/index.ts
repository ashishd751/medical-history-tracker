/**
 * Device capabilities, each behind an interface with one implementation (plus a fake in
 * `./testing`). Features depend on the interfaces; only the app's wiring and the feature's
 * dependency module import the Expo implementations.
 */
export {
  APP_CACHE_DIRS,
  APP_DOCUMENT_DIRS,
  type AppDataFiles,
  expoAppDataFiles,
} from './appDataFiles';
export { type BackupFiles, BACKUPS_DIR, expoBackupFiles } from './backupFiles';
export { type DocumentPicker, expoDocumentPicker } from './documentPicker';
export { expoExportFiles, type ExportFiles, EXPORTS_DIR } from './exportFiles';
export { expoFileSharer, type FileSharer } from './fileSharer';
export { expoImageLibraryPicker, type ImageLibraryPicker } from './imageLibraryPicker';
export {
  createImageProcessor,
  defaultImageProcessor,
  type ImageProcessor,
  type ProcessedImage,
} from './imageProcessor';
export {
  createRecognitionEngine,
  flattenRecognitionBlocks,
  mapNativeError,
  type RawRecognizedBlock,
  type RawRecognizedLine,
  type RecognitionEngine,
  RecognitionError,
  type RecognitionFailure,
  type RecognizedTextPage,
} from './ocrEngine';
export { expoPdfPrinter, type PdfPageRequest, type PdfPrinter, type PdfResult } from './pdfPrinter';
export {
  DEFAULT_MAX_SCAN_PAGES,
  defaultPdfThumbnailer,
  PDF_INVALID_PAGE,
  type PdfPageImage,
  type PdfThumbnailer,
  renderAllPages,
  type RenderedPages,
  type RenderPagesOptions,
} from './pdfThumbnail';
export type { PickedFile, PickOutcome } from './pickerTypes';
export {
  expoZipArchiver,
  toNativePath,
  type ZipArchiver,
  type ZipCreateOptions,
  type ZipEntry,
  type ZipExtractOptions,
} from './zipArchiver';
