/**
 * Erase all data on this phone (P10).
 *
 * Two confirmations and a typed word stand between a parent and an empty app, because there is no
 * undo: `android:allowBackup` is false (ADR-008) and the app keeps no second copy. What this does
 * *not* erase is anything the user saved elsewhere — a backup file in Drive, a PDF in Files, a
 * photo. Those are files the app handed to another app, and the copy in Backup on the settings
 * screen says so before the first dialog.
 *
 * Order matters: the transaction commits first, then the directories are removed. If the file
 * deletion fails the database is still empty, and the startup sweeper would remove the orphans on
 * the next launch anyway (ADR-033); if the transaction fails nothing has been touched.
 */
import type { FileStore } from '@/data';
import { type AppError, appError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';
import type { AppDataFiles } from '@/platform';

/** The documents subfolders this app writes; counted before the erase so the report is honest. */
export const ERASED_DIRECTORIES = ['attachments', 'thumbs', 'staging'] as const;

export interface EraseDataDeps {
  /** Deletes every row in one transaction (wired to `eraseAllRows` by the screen). */
  readonly eraseRows: () => void;
  readonly files: FileStore;
  /** Removes the directories this app wrote (attachments, thumbs, staging, exports, backups). */
  readonly appData: AppDataFiles;
  /** Called after the erase so the session reloads and the app returns to onboarding. */
  readonly onErased?: () => void;
}

export interface EraseDataService {
  /** Erases everything and reports how many files it removed. */
  eraseAll(): Result<{ readonly removedFiles: number }, AppError>;
}

export function createEraseDataService(deps: EraseDataDeps): EraseDataService {
  return {
    eraseAll() {
      // Count first, so the numbers reported back are the ones the user actually lost.
      const removedFiles = ERASED_DIRECTORIES.reduce(
        (total, dir) => total + deps.files.listFiles(dir).length,
        0,
      );

      try {
        deps.eraseRows();
      } catch (error) {
        logger.warn('erase: rows', { cause: String(error) });
        return err(appError('DB_FAILURE', 'The data could not be erased. Nothing was changed.'));
      }

      // Files after the commit: a leftover file is an orphan the sweeper collects; a half-erased
      // database would be worse.
      void deps.appData.eraseAll();

      deps.onErased?.();
      return ok({ removedFiles });
    },
  };
}
