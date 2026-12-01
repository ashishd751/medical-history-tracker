/**
 * Finishing a Replace that was interrupted (ADR-061).
 *
 * `applyRestore` writes a journal into its staging folder before it touches a directory, and the
 * replace transaction writes `restore.completedId` in the same commit as the rows. This module runs
 * at startup, before the sweeper, and settles whatever a kill left behind:
 *
 * - **roll forward** — the marker matches, so the archive's rows are committed and its files are the
 *   ones in place. `old/` and the staging folder go.
 * - **roll back** — the marker is absent (or names another restore), so the rows never landed. The
 *   archive's folders are parked in `discard/` and the saved ones are renamed back.
 *
 * Which folders had already moved aside is read from the disk rather than logged, so an interruption
 * between two renames needs no bookkeeping. A journal that cannot be parsed leaves its folder
 * untouched: doing nothing loses nothing, and the sweeper is told to leave such a folder alone.
 */
import {
  decideRestoreRecovery,
  parseRestoreJournal,
  readRestoreMarker,
  RESTORE_COMPLETED_SETTING_KEY,
  RESTORE_DISCARD_DIR,
  RESTORE_JOURNAL_FILE,
  RESTORE_OLD_DIR,
  type RestoreJournal,
  restoreJournalRelPath,
  STAGING_DIR,
} from '../domain';
import { logger } from '../lib/logger';
import type { FileStore } from './fileStore';
import type { SettingsRepository } from './repositories/settingsRepository';

export interface RestoreRecoverySummary {
  /** Staging folders that held a journal. */
  readonly examined: number;
  readonly rolledForward: number;
  readonly rolledBack: number;
  /** Journals that could not be read, or whose folders could not be settled. Retried next launch. */
  readonly leftInPlace: number;
}

export interface RestoreRecoveryDeps {
  readonly files: Pick<
    FileStore,
    'exists' | 'listDirs' | 'ensureDir' | 'moveDir' | 'removeDir' | 'readText'
  >;
  readonly settings: Pick<SettingsRepository, 'getRaw'>;
}

/** True when a staging folder belongs to an unfinished restore and must survive the sweeper. */
export function isProtectedRestoreFolder(
  files: Pick<FileStore, 'exists' | 'listDirs'>,
  relDirPath: string,
): boolean {
  if (files.exists(`${relDirPath}/${RESTORE_JOURNAL_FILE}`)) return true;
  // A folder from a build that wrote `old/` before this journal existed.
  return files.listDirs(relDirPath).includes(RESTORE_OLD_DIR);
}

async function rollForward(
  files: RestoreRecoveryDeps['files'],
  stagingRelPath: string,
): Promise<void> {
  await files.removeDir(`${stagingRelPath}/${RESTORE_OLD_DIR}`);
  await files.removeDir(stagingRelPath);
}

async function rollBack(
  files: RestoreRecoveryDeps['files'],
  stagingRelPath: string,
  journal: RestoreJournal,
): Promise<void> {
  const oldRoot = `${stagingRelPath}/${RESTORE_OLD_DIR}`;
  const discardRoot = `${stagingRelPath}/${RESTORE_DISCARD_DIR}`;
  const savedDirs = files.listDirs(oldRoot);
  const stillStaged = files.listDirs(stagingRelPath);
  const liveDirs = files.listDirs('');
  await files.ensureDir(discardRoot);

  for (const dir of journal.dirs) {
    const live = liveDirs.includes(dir);

    if (savedDirs.includes(dir)) {
      // The phone's folder was moved aside. The archive's may hold the name; park it first.
      if (live) {
        const parked = await files.moveDir(dir, `${discardRoot}/${dir}`);
        if (!parked.ok) throw parked.error;
      }
      const restored = await files.moveDir(`${oldRoot}/${dir}`, dir);
      if (!restored.ok) throw restored.error;
      continue;
    }

    // No saved copy. Three shapes reach here, and only one of them may touch the live folder:
    //   - the archive carries it, nothing was there before, and the rename already ran
    //     (`live && !staged`) → the live folder is the archive's and must go;
    //   - the rename never ran (`live && staged`) → the live folder is the user's own;
    //   - the phone had nothing and the rename never ran → nothing to do.
    const archiveInstalled =
      live && !stillStaged.includes(dir) && journal.archiveDirs.includes(dir);
    if (archiveInstalled) {
      const parked = await files.moveDir(dir, `${discardRoot}/${dir}`);
      if (!parked.ok) throw parked.error;
    }
  }

  await files.removeDir(stagingRelPath);
}

export async function recoverInterruptedRestore({
  files,
  settings,
}: RestoreRecoveryDeps): Promise<RestoreRecoverySummary> {
  const completedId = readRestoreMarker(settings.getRaw(RESTORE_COMPLETED_SETTING_KEY));
  const summary = { examined: 0, rolledForward: 0, rolledBack: 0, leftInPlace: 0 };

  for (const name of files.listDirs(STAGING_DIR)) {
    const stagingRelPath = `${STAGING_DIR}/${name}`;
    const journalPath = restoreJournalRelPath(stagingRelPath);
    if (!files.exists(journalPath)) continue;
    summary.examined += 1;

    const read = files.readText(journalPath);
    const journal = read.ok ? parseRestoreJournal(read.value) : null;
    if (!journal) {
      logger.warn('A restore journal could not be read; its folder was kept', { stagingRelPath });
      summary.leftInPlace += 1;
      continue;
    }

    try {
      if (decideRestoreRecovery(journal, completedId) === 'roll-forward') {
        await rollForward(files, stagingRelPath);
        summary.rolledForward += 1;
        logger.info('An interrupted restore was completed', { restoreId: journal.restoreId });
      } else {
        await rollBack(files, stagingRelPath, journal);
        summary.rolledBack += 1;
        logger.info('An interrupted restore was undone', { restoreId: journal.restoreId });
      }
    } catch (error) {
      logger.warn('An interrupted restore could not be settled; it will be retried', {
        restoreId: journal.restoreId,
        error: String(error),
      });
      summary.leftInPlace += 1;
    }
  }

  return summary;
}
