/**
 * The app's own files, as a capability (P10).
 *
 * "Erase all data" removes every directory this app created, and `src/features` may not touch
 * `expo-file-system`, so the deletion lives here behind an interface with one Expo implementation
 * and one fake for the service test. Only directories the app owns are touched: the documents
 * subfolders it writes (attachments, thumbs, staging) and its cache subfolders (exports, backups).
 * Nothing outside the app's sandbox can be reached from here, which is why a backup the user saved
 * to Files or Drive survives an erase.
 */
import { Directory, Paths } from 'expo-file-system';

/** The documents subfolders the app writes (see `fileStore` and `attachmentService`). */
export const APP_DOCUMENT_DIRS = ['attachments', 'thumbs', 'staging'] as const;

/** The cache subfolders the app writes (see `exportFiles` and `backupFiles`). */
export const APP_CACHE_DIRS = ['exports', 'backups'] as const;

export interface AppDataFiles {
  /** Deletes every directory above. Never throws; returns the names it removed. */
  eraseAll(): Promise<readonly string[]>;
}

function removeDirectory(parent: Directory, name: string): boolean {
  const directory = new Directory(parent, name);
  if (!directory.exists) return false;
  directory.delete();
  return true;
}

export const expoAppDataFiles: AppDataFiles = {
  async eraseAll() {
    const removed: string[] = [];
    for (const name of APP_DOCUMENT_DIRS) {
      if (removeDirectory(Paths.document, name)) removed.push(name);
    }
    for (const name of APP_CACHE_DIRS) {
      if (removeDirectory(Paths.cache, name)) removed.push(name);
    }
    return removed;
  },
};
