/**
 * Installing an inspected backup (Phase 5, ADR-056).
 *
 * Replace is the delicate one: the database write is a single transaction, and the attachment folders
 * are swapped by renaming directories, with the old ones kept in the staging folder until the
 * transaction has committed. Every failure path puts the old folders back, so a phone is never left
 * with a database and files that disagree.
 *
 * Merge writes only the rows whose ids are new, copies only their files, and leaves everything else
 * untouched (ADR-054).
 */
import { sweepAttachmentFiles } from '@/data/fileSweeper';
import {
  BACKUP_ATTACHMENTS_DIR,
  BACKUP_THUMBS_DIR,
  type BackupRows,
  filePathsToStage,
  planMerge,
  RESTORE_COMPLETED_SETTING_KEY,
  type RestoreJournal,
  restoreJournalRelPath,
  serializeRestoreJournal,
} from '@/domain';
import { type AppError, appError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';

import type {
  InspectedBackup,
  RestoreMode,
  RestoreOutcome,
  RestoreServiceDeps,
} from './restoreService';

const FILE_DIRS = [BACKUP_ATTACHMENTS_DIR, BACKUP_THUMBS_DIR];

function asAppError(error: unknown): AppError {
  if (typeof error === 'object' && error !== null && 'code' in error && 'detail' in error) {
    return error as AppError;
  }
  return appError('BACKUP_FAILED', 'The restore failed.', error);
}

/**
 * Puts the folders back the way they were: the folders this import moved in are moved out of the
 * way first, then the saved ones are renamed back into place.
 *
 * `movedIn` is the list of folders the import itself installed — never a folder it merely found, or
 * a failure before the swap could delete the user's only copy.
 */
async function rollbackDirs(
  deps: RestoreServiceDeps,
  stagingRelPath: string,
  movedAside: readonly string[],
  movedIn: readonly string[],
): Promise<void> {
  // The park-and-restore folders are created on demand: a rollback runs when the disk may be in any
  // state, and `moveDir` insists its destination's parent exists.
  await deps.files.ensureDir(`${stagingRelPath}/discard`);
  await deps.files.ensureDir(`${stagingRelPath}/old`);
  for (const dir of movedIn) {
    await deps.files.moveDir(dir, `${stagingRelPath}/discard/${dir}`);
  }
  for (const dir of movedAside) {
    const restored = await deps.files.moveDir(`${stagingRelPath}/old/${dir}`, dir);
    if (!restored.ok) {
      // The staging folder stays so the startup sweeper can finish the job, rather than the app
      // deleting the only remaining copy.
      logger.warn('Could not restore an attachment folder', { dir, error: restored.error.detail });
      return;
    }
  }
  await deps.files.removeDir(stagingRelPath);
}

export async function applyRestore(
  deps: RestoreServiceDeps,
  inspection: InspectedBackup,
  mode: RestoreMode,
): Promise<Result<RestoreOutcome, AppError>> {
  const now = deps.now ?? Date.now;
  const started = now();
  const progress = deps.onProgress ?? (() => undefined);
  const staging = inspection.stagingRelPath;

  progress('writing');
  let filesWritten = 0;
  let addedRows = 0;
  let skippedRows = 0;

  if (mode === 'replace') {
    const movedAside: string[] = [];
    const movedIn: string[] = [];

    // 0. The journal goes down before anything moves (ADR-061). It names the folders the archive
    //    carries so a rollback can tell "the phone had no such folder" from "the move never ran".
    const archiveDirs = FILE_DIRS.filter((dir) => deps.files.listDirs(staging).includes(dir));
    const journal: RestoreJournal = {
      restoreId: inspection.restoreId,
      dirs: FILE_DIRS,
      archiveDirs,
      startedAt: now(),
    };
    const journalWritten = deps.files.writeText(
      restoreJournalRelPath(staging),
      serializeRestoreJournal(journal),
    );
    if (!journalWritten.ok) return err(journalWritten.error);

    try {
      // 1. Move what is on the phone now into the staging folder, one directory per step.
      for (const dir of FILE_DIRS) {
        if (!deps.files.listDirs('').includes(dir)) continue;
        const moved = await deps.files.moveDir(dir, `${staging}/old/${dir}`);
        if (!moved.ok) throw moved.error;
        movedAside.push(dir);
      }
      // 2. Move the archive's folders into place.
      for (const dir of FILE_DIRS) {
        if (!deps.files.listDirs(staging).includes(dir)) continue;
        const moved = await deps.files.moveDir(`${staging}/${dir}`, dir);
        if (!moved.ok) throw moved.error;
        movedIn.push(dir);
        filesWritten += deps.files.listFiles(dir).length;
      }
    } catch (error) {
      await rollbackDirs(deps, staging, movedAside, movedIn);
      return err(asAppError(error));
    }

    // 3. The rows and the marker commit together: a kill after this leaves a recoverable "new"
    //    state, a kill before it a recoverable "old" one.
    const written = deps.repositories.backup.replaceAll(inspection.rows, {
      key: RESTORE_COMPLETED_SETTING_KEY,
      value: inspection.restoreId,
    });
    if (!written.ok) {
      await rollbackDirs(deps, staging, movedAside, movedIn);
      return err(written.error);
    }
    addedRows = Object.values(written.value).reduce((total, count) => total + count, 0);
    await deps.files.removeDir(staging);
  } else {
    const plan = planMerge(inspection.rows, deps.repositories.backup.existingIds());
    const mergeRows: Record<string, readonly Record<string, string | number | null>[]> = {};
    for (const table of plan.tables) mergeRows[table.table] = table.insert;

    // Only the files of rows that will be inserted: a skipped row keeps its existing file.
    const attachmentInsert =
      plan.tables.find((table) => table.table === 'attachment')?.insert ?? [];
    const copied: string[] = [];
    for (const path of filePathsToStage(attachmentInsert)) {
      if (!deps.files.exists(`${staging}/${path}`)) continue;
      const copy = await deps.files.copy(`${staging}/${path}`, path);
      if (!copy.ok) {
        await deps.files.removeMany(copied);
        return err(copy.error);
      }
      copied.push(path);
      filesWritten += 1;
    }

    const merged = deps.repositories.backup.mergeAll(mergeRows as BackupRows);
    if (!merged.ok) {
      // The rows never landed, so the files that went with them must not either.
      await deps.files.removeMany(copied);
      await deps.files.removeDir(staging);
      return err(merged.error);
    }
    addedRows = plan.addedRows;
    skippedRows = plan.skippedRows;
    await deps.files.removeDir(staging);
  }

  progress('sweeping');
  // The rows just written may disagree with the files on disk (an archive can carry a row whose
  // file went missing); the sweeper is the only code allowed to delete files (ADR-034).
  await sweepAttachmentFiles({
    files: deps.files,
    attachments: deps.repositories.attachments,
    settings: deps.repositories.settings,
  });

  finishSettings(deps, inspection, now());

  const outcome: RestoreOutcome = {
    mode,
    people: inspection.summary.people,
    records: inspection.summary.records,
    filesWritten,
    addedRows,
    skippedRows,
    elapsedMs: now() - started,
  };
  logger.info('Backup restored', {
    mode,
    records: outcome.records,
    files: outcome.filesWritten,
    added: outcome.addedRows,
    skipped: outcome.skippedRows,
    elapsedMs: outcome.elapsedMs,
  });
  return ok(outcome);
}

/**
 * The settings an import owns afterwards: the active person must exist, onboarding is done, and the
 * archive just installed is the most recent "backup created" the app knows about.
 */
function finishSettings(deps: RestoreServiceDeps, inspection: InspectedBackup, now: number): void {
  const settings = deps.repositories.settings.getSettings();
  const people = inspection.rows.person ?? [];
  const current = settings.activePersonId;
  const stillExists = current !== null && people.some((person) => person.id === current);
  const firstPerson = people[0]?.id;

  deps.repositories.settings.updateSettings({
    activePersonId: stillExists ? current : typeof firstPerson === 'string' ? firstPerson : null,
    onboardedAt: settings.onboardedAt ?? now,
    lastBackupAt: inspection.manifest.createdAt,
  });
}
