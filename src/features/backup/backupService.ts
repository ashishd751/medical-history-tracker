/**
 * Creating a backup archive (Phase 5, ADR-057).
 *
 * The sequence is the same as the PDF export (ADR-047): build into a staging area, give the result a
 * useful name, hand it to the share sheet, and leave nothing behind. What is different is that this
 * file carries **everything**, so every step is checked and any failure returns a friendly error
 * with the staging folder removed.
 *
 * On a missing attachment file the row still travels: the database is backed up faithfully, the gap
 * is written into `manifest.json` as `missingFiles`, and the Backup screen can say so (ADR-057).
 */
import type { AppRepositories, FileStore } from '@/data';
import {
  BACKUP_DATA_FILE,
  BACKUP_FORMAT_VERSION,
  BACKUP_MANIFEST_FILE,
  type BackupFileRecord,
  type BackupManifest,
  type BackupSummary,
  buildBackupFileName,
  countRows,
  type MissingFileRecord,
  summarizeBackup,
} from '@/domain';
import { type AppError, appError } from '@/lib/errors';
import { uuidv7 } from '@/lib/ids';
import { logger } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';
import type { BackupFiles, FileSharer, ZipArchiver } from '@/platform';

/** The steps the Backup screen shows while the archive is built. */
export type BackupPhase = 'reading' | 'staging-files' | 'writing' | 'zipping' | 'sharing';

export interface BackupServiceDeps {
  readonly repositories: Pick<AppRepositories, 'backup' | 'settings'>;
  readonly files: FileStore;
  readonly archiver: ZipArchiver;
  readonly backups: BackupFiles;
  readonly sharer: FileSharer;
  /** `app.json`'s version, shown in the manifest and the restore preview. */
  readonly appVersion: string;
  readonly now?: () => number;
  readonly newId?: () => string;
  readonly onProgress?: (phase: BackupPhase) => void;
}

export interface BackupOptions {
  /** AES-256 passphrase; absent means a plain archive (T9, ADR-059). */
  readonly passphrase?: string;
}

export interface BackupPreview {
  readonly summary: BackupSummary;
  readonly lastBackupAt: number | null;
}

export interface BackupOutcome extends BackupPreview {
  readonly fileName: string;
  readonly uri: string;
  /** False when the platform has no share sheet; the file still exists in the cache. */
  readonly shared: boolean;
  readonly elapsedMs: number;
}

/** What the Backup screen shows before the user presses the button. Reads counts, not rows. */
export function previewBackup(deps: Pick<BackupServiceDeps, 'repositories'>): BackupPreview {
  const counts = deps.repositories.backup.counts();
  const estimate = deps.repositories.backup.footprint();
  return {
    summary: {
      people: counts.person ?? 0,
      records: counts.record ?? 0,
      attachments: counts.attachment ?? 0,
      files: estimate.files,
      totalBytes: estimate.bytes,
    },
    lastBackupAt: deps.repositories.settings.getSettings().lastBackupAt,
  };
}

/** `ENOSPC` and its iOS phrasing become the one message a person can act on. */
function errorFrom(error: unknown): AppError {
  const text = String(error);
  if (/ENOSPC|No space left|not enough space|out of space/i.test(text)) {
    return appError('STORAGE_FULL', 'The device has no room for the archive.', error);
  }
  return appError('BACKUP_FAILED', 'The backup could not be created.', error);
}

/**
 * Builds the archive and opens the share sheet.
 *
 * `lastBackupAt` is set once the archive exists and the sheet has been presented — the only moment
 * that can be observed. The Backup screen labels it "Last backup created" for that reason (ADR-058).
 */
export async function createBackup(
  deps: BackupServiceDeps,
  options: BackupOptions = {},
): Promise<Result<BackupOutcome, AppError>> {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? uuidv7;
  const started = now();
  const stagingRel = `staging/backup-${newId()}`;
  const progress = deps.onProgress ?? (() => undefined);

  try {
    progress('reading');
    const rows = deps.repositories.backup.readAll();
    const counts = countRows(rows);

    progress('staging-files');
    const files: BackupFileRecord[] = [];
    const missingFiles: MissingFileRecord[] = [];
    const seen = new Set<string>();

    for (const row of rows.attachment ?? []) {
      for (const path of [row.rel_path, row.thumb_rel_path]) {
        if (typeof path !== 'string' || seen.has(path)) continue;
        seen.add(path);
        if (!deps.files.exists(path)) {
          // The row still travels; the manifest records the gap instead of pretending.
          missingFiles.push({ path, table: 'attachment', id: String(row.id) });
          continue;
        }
        const staged = await deps.files.copy(path, `${stagingRel}/${path}`);
        if (!staged.ok) return err(staged.error);
        files.push({ path, bytes: staged.value.bytes, sha256: staged.value.sha256 });
      }
    }

    progress('writing');
    const dataWritten = deps.files.writeText(
      `${stagingRel}/${BACKUP_DATA_FILE}`,
      JSON.stringify(rows),
    );
    if (!dataWritten.ok) return err(dataWritten.error);
    const dataHash = await deps.files.hash(`${stagingRel}/${BACKUP_DATA_FILE}`);
    if (!dataHash.ok) return err(dataHash.error);

    const manifest: BackupManifest = {
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: deps.appVersion,
      schemaVersion: deps.repositories.backup.schemaVersion(),
      createdAt: started,
      encrypted: Boolean(options.passphrase),
      counts,
      files,
      dataSha256: dataHash.value,
      missingFiles,
    };
    const manifestWritten = deps.files.writeText(
      `${stagingRel}/${BACKUP_MANIFEST_FILE}`,
      JSON.stringify(manifest),
    );
    if (!manifestWritten.ok) return err(manifestWritten.error);

    progress('zipping');
    // An older archive must not outlive this one: it could hold records the user has since deleted.
    await deps.backups.clearPrevious();
    const fileName = buildBackupFileName(new Date(started));
    const uri = `${deps.backups.directoryUri()}/${fileName}`;
    await deps.archiver.create(
      uri,
      deps.files.toUri(stagingRel),
      options.passphrase ? { password: options.passphrase } : undefined,
    );

    const summary = summarizeBackup(counts, files);

    if (missingFiles.length > 0) {
      logger.warn('Backup written with missing attachment files', {
        missing: missingFiles.length,
        staged: files.length,
      });
    }

    // Counts only — never a name, a symptom or a value (logger rules).
    logger.info('Backup archive created', {
      records: summary.records,
      files: summary.files,
      missingFiles: missingFiles.length,
      encrypted: manifest.encrypted,
      elapsedMs: now() - started,
    });

    progress('sharing');
    deps.repositories.settings.updateSettings({ lastBackupAt: started });
    const shared = await deps.sharer.share(uri, {
      mimeType: 'application/zip',
      title: fileName,
    });

    return ok({
      fileName,
      uri,
      summary,
      lastBackupAt: started,
      shared: shared === 'shared',
      elapsedMs: now() - started,
    });
  } catch (error) {
    logger.warn('The backup could not be created', { error: String(error) });
    return err(errorFrom(error));
  } finally {
    // The staging copy duplicates everything; it goes whether the backup worked or not.
    await deps.files.removeDir(stagingRel);
  }
}
