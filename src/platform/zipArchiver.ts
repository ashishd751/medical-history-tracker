/**
 * Zip archives, behind a port (Phase 5, ADR-055).
 *
 * `react-native-zip-archive` is the one native dependency this phase adds; it was proven in the
 * Phase 0 spike on both platforms. Its own native code already rejects a zip entry whose path
 * escapes the destination (`ERR_UNSAFE_PATH`), and `src/domain/backup/paths.ts` refuses such an
 * archive before it is extracted at all — two independent checks, because a backup file can be sent
 * to a person by anyone.
 *
 * Paths are converted from `file://` URIs to native paths here: the module passes its arguments
 * straight to `SSZipArchive` on iOS and `java.util.zip` on Android, and neither understands a
 * scheme.
 */
import { File } from 'expo-file-system';
import {
  isPasswordProtected,
  listContents,
  unzip,
  unzipWithPassword,
  zip,
  zipWithPassword,
} from 'react-native-zip-archive';

export interface ZipEntry {
  /** Path inside the archive, relative and `/`-separated. */
  readonly path: string;
  readonly bytes: number;
  readonly directory: boolean;
  readonly encrypted: boolean;
}

export interface ZipCreateOptions {
  /** When set, the archive is written with AES-256 (T9). */
  readonly password?: string;
}

export interface ZipExtractOptions {
  readonly password?: string;
}

export interface ZipArchiver {
  /** The archive's entries, without extracting anything. */
  list(archiveUri: string): Promise<readonly ZipEntry[]>;
  /**
   * Writes a zip whose root is the **contents** of `sourceDirectoryUri` (both platforms recurse into
   * a directory source rather than storing the directory itself).
   */
  create(archiveUri: string, sourceDirectoryUri: string, options?: ZipCreateOptions): Promise<void>;
  /** Extracts every entry into `destinationUri`, which is created if missing. */
  extractAll(
    archiveUri: string,
    destinationUri: string,
    options?: ZipExtractOptions,
  ): Promise<void>;
  isEncrypted(archiveUri: string): Promise<boolean>;
}

/** `file:///a/b%20c` → `/a/b c`; the native module needs a plain path. */
export function toNativePath(uri: string): string {
  const withoutScheme = uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
  return decodeURIComponent(withoutScheme);
}

export const expoZipArchiver: ZipArchiver = {
  async list(archiveUri) {
    const entries = await listContents(toNativePath(archiveUri));
    return entries.map((entry) => ({
      path: entry.path,
      bytes: entry.size,
      directory: entry.isDirectory,
      encrypted: entry.isEncrypted,
    }));
  },

  async create(archiveUri, sourceDirectoryUri, options) {
    const target = toNativePath(archiveUri);
    // A previous archive at the same path must not be merged into the new one.
    const targetFile = new File(archiveUri);
    if (targetFile.exists) targetFile.delete();
    const source = toNativePath(sourceDirectoryUri);
    if (options?.password) {
      await zipWithPassword(source, target, options.password, 'AES-256');
    } else {
      await zip(source, target);
    }
  },

  async extractAll(archiveUri, destinationUri, options) {
    const source = toNativePath(archiveUri);
    const destination = toNativePath(destinationUri);
    if (options?.password) {
      await unzipWithPassword(source, destination, options.password);
    } else {
      await unzip(source, destination);
    }
  },

  isEncrypted: (archiveUri) => isPasswordProtected(toNativePath(archiveUri)),
};
