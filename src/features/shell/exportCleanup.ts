/**
 * Removing earlier PDF exports at launch (Phase 4).
 *
 * A PDF of a family's medical history must not sit in the cache after the session that produced
 * it: it is a copy the user may have shared and forgotten, and `docs/PRIVACY.md` promises it does
 * not linger. The export service also clears before writing a new file; this launch-time pass
 * covers the case where the user never exports again (ADR-049).
 *
 * It lives in `shell` rather than in the export feature because it is a bootstrap task: features
 * must not import each other's internals, and this is the module `AppProviders` already owns.
 *
 * Never throws: a file that cannot be removed now is retried at the next launch, and a failure must
 * not stop the app from opening.
 */
import { logger } from '@/lib/logger';
import type { BackupFiles, ExportFiles } from '@/platform';

export interface ExportCleanupDeps {
  readonly files: ExportFiles;
}

export async function clearPreviousExportsAtStartup(deps: ExportCleanupDeps): Promise<number> {
  try {
    const removed = await deps.files.clearPrevious();
    if (removed > 0) logger.info('Removed earlier PDF exports', { files: removed });
    return removed;
  } catch (error) {
    logger.warn('The export cleanup failed', { error: String(error) });
    return 0;
  }
}

export interface ArchiveCleanupDeps {
  readonly backups: BackupFiles;
}

/**
 * Removing generated backup archives at launch (Phase 5, ADR-057).
 *
 * An archive is a complete copy of the family's medical history sitting in the cache. The user's own
 * copy left through the share sheet; this one is a leftover and must not outlive the session that
 * wrote it. Never throws, like the export pass beside it.
 */
export async function clearGeneratedArchivesAtStartup(deps: ArchiveCleanupDeps): Promise<number> {
  try {
    const removed = await deps.backups.clearPrevious();
    if (removed > 0) logger.info('Removed generated backup archives', { files: removed });
    return removed;
  } catch (error) {
    logger.warn('The backup archive cleanup failed', { error: String(error) });
    return 0;
  }
}
