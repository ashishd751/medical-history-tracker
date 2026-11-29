/**
 * Where a generated backup archive lives (Phase 5, ADR-057).
 *
 * A backup holds every record and every attachment, so it must not sit in the cache indefinitely.
 * The folder is `cache/backups`, mirrors `ExportFiles` (ADR-049), and is emptied at launch and again
 * before a new archive is written. The user's copy leaves the app through the share sheet; this
 * folder is only ever a staging area between zipping and sharing.
 */
import { Directory, File, Paths } from 'expo-file-system';

export const BACKUPS_DIR = 'backups';

export interface BackupFiles {
  /** The absolute `file://` URI of the folder, created if missing. */
  directoryUri(): string;
  /** Deletes earlier archives; returns how many files were removed. Never throws. */
  clearPrevious(): Promise<number>;
}

function backupsDirectory(): Directory {
  return new Directory(Paths.cache, BACKUPS_DIR);
}

export const expoBackupFiles: BackupFiles = {
  directoryUri() {
    const directory = backupsDirectory();
    directory.create({ idempotent: true, intermediates: true });
    return directory.uri;
  },

  async clearPrevious() {
    const directory = backupsDirectory();
    if (!directory.exists) return 0;
    let removed = 0;
    for (const entry of directory.list()) {
      if (!(entry instanceof File)) continue;
      try {
        entry.delete();
        removed += 1;
      } catch {
        // Best effort: a file that cannot be deleted now is retried at the next launch.
      }
    }
    return removed;
  },
};
