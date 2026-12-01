/**
 * Reading a backup archive (Phase 5, ADR-055/ADR-056).
 *
 * Inspection is deliberately paranoid: the archive is a file anyone can send, so every entry name is
 * checked before extraction, both JSON files are parsed by Zod, the manifest's claim about
 * `data.json` is verified against the bytes that arrived, and every listed file is checked for its
 * size and SHA-256. Only when all of that passes does the wizard offer Replace or Merge.
 *
 * Inspection extracts once into `staging/<id>/` and hands back the folder. The same folder feeds
 * `applyRestore`, so a large backup is decompressed once; if the user backs out, `discardRestore`
 * deletes it (and the startup sweeper removes anything a crash leaves behind).
 */
import type { AppRepositories, FileStore } from '@/data';
import {
  BACKUP_DATA_FILE,
  BACKUP_FORMAT_VERSION,
  BACKUP_MANIFEST_FILE,
  type BackupManifest,
  type BackupRows,
  type BackupSummary,
  checkBackupCompatibility,
  isOlderSchema,
  isSafeArchivePath,
  parseBackupData,
  parseBackupManifest,
  planMerge,
  summarizeBackup,
  verifyBackupCounts,
  verifyManifestPaths,
} from '@/domain';
import { type AppError, appError } from '@/lib/errors';
import { uuidv7 } from '@/lib/ids';
import { logger } from '@/lib/logger';
import { err, ok, type Result } from '@/lib/result';
import type { ZipArchiver } from '@/platform';

/** Caps that stop a hostile archive from filling the disk before anything is validated. */
export const MAX_BACKUP_ENTRIES = 20_000;
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024 * 1024;

export type RestorePhase = 'reading' | 'verifying' | 'writing' | 'sweeping';

export interface RestoreServiceDeps {
  readonly repositories: Pick<AppRepositories, 'backup' | 'settings' | 'attachments' | 'people'>;
  readonly files: FileStore;
  readonly archiver: ZipArchiver;
  readonly now?: () => number;
  readonly newId?: () => string;
  readonly onProgress?: (phase: RestorePhase) => void;
}

export interface InspectedBackup {
  /** Staging folder with the extracted archive; consumed by `applyRestore` or `discardRestore`. */
  readonly stagingRelPath: string;
  /** The id in the staging folder's name; the restore journal and marker are keyed by it (ADR-061). */
  readonly restoreId: string;
  readonly archiveUri: string;
  readonly manifest: BackupManifest;
  readonly summary: BackupSummary;
  readonly rows: BackupRows;
  /** What Merge would add and skip against the database as it is now. */
  readonly merge: { readonly addedRows: number; readonly skippedRows: number };
  /** Attachment files the archive does not carry although the database rows exist. */
  readonly missingFiles: number;
  /** True when the archive predates this build's schema and its rows were upgraded. */
  readonly olderSchema: boolean;
}

export type RestoreMode = 'replace' | 'merge';

export interface RestoreOutcome {
  readonly mode: RestoreMode;
  readonly people: number;
  readonly records: number;
  readonly filesWritten: number;
  readonly addedRows: number;
  readonly skippedRows: number;
  readonly elapsedMs: number;
}

/** Maps a `BackupProblem` onto the one sentence the user is shown. */
function problemError(problem: { code: string; detail: string }): AppError {
  switch (problem.code) {
    case 'checksum-mismatch':
    case 'file-missing':
      return appError('BACKUP_CHECKSUM', problem.detail);
    case 'schema-newer':
    case 'format-newer':
    case 'format-invalid':
      return appError('IMPORT_INVALID', `Unsupported archive: ${problem.detail}`);
    default:
      return appError('IMPORT_INVALID', problem.detail);
  }
}

function passphraseError(error: unknown): AppError {
  const text = String(error);
  if (/ERR_WRONG_PASSWORD|wrong password|bad password/i.test(text)) {
    return appError('BACKUP_PASSPHRASE', 'The password did not open the archive.', error);
  }
  if (/ERR_CORRUPT_ARCHIVE|ERR_UNZIP|not a zip|invalid zip|ERR_INVALID_PATH/i.test(text)) {
    return appError('IMPORT_INVALID', 'The archive could not be opened.', error);
  }
  return appError('IMPORT_INVALID', 'The archive could not be extracted.', error);
}

/**
 * Opens an archive, validates it completely, and leaves it staged for `applyRestore`.
 *
 * Any failure deletes the staging folder before returning, so "nothing was changed" is true of the
 * file system as well as the database.
 */
export async function inspectBackup(
  deps: RestoreServiceDeps,
  request: { readonly archiveUri: string; readonly passphrase?: string },
): Promise<Result<InspectedBackup, AppError>> {
  const newId = deps.newId ?? uuidv7;
  const restoreId = newId();
  const stagingRelPath = `staging/restore-${restoreId}`;
  const stagingUri = deps.files.toUri(stagingRelPath);

  const fail = async (error: AppError): Promise<Result<InspectedBackup, AppError>> => {
    await deps.files.removeDir(stagingRelPath);
    return err(error);
  };

  try {
    // 1. Names first: an entry that escapes the store must never reach the file system.
    const entries = await deps.archiver.list(request.archiveUri);
    if (entries.length > MAX_BACKUP_ENTRIES) {
      return await fail(appError('IMPORT_INVALID', 'The archive holds too many entries.'));
    }
    let totalBytes = 0;
    for (const entry of entries) {
      totalBytes += entry.bytes;
      if (totalBytes > MAX_BACKUP_BYTES) {
        return await fail(appError('IMPORT_INVALID', 'The archive is too large.'));
      }
      if (!entry.directory && !isSafeArchivePath(entry.path)) {
        return await fail(appError('IMPORT_INVALID', `Unsafe archive entry ${entry.path}.`));
      }
    }

    // 2. A protected archive needs its password before anything is extracted.
    const encrypted = entries.some((entry) => entry.encrypted);
    if (encrypted && !request.passphrase) {
      return await fail(appError('BACKUP_LOCKED', 'The archive is password protected.'));
    }

    // 3. Extract, then read the two JSON files out of the staging folder.
    await deps.archiver.extractAll(
      request.archiveUri,
      stagingUri,
      request.passphrase ? { password: request.passphrase } : undefined,
    );

    const manifestText = deps.files.readText(`${stagingRelPath}/${BACKUP_MANIFEST_FILE}`);
    if (!manifestText.ok) {
      return await fail(appError('IMPORT_INVALID', 'The archive has no manifest.json.'));
    }
    const manifest = parseBackupManifest(parseJson(manifestText.value));
    if (!manifest.ok) return await fail(problemError(manifest.problem));

    const paths = verifyManifestPaths(manifest.value);
    if (!paths.ok) return await fail(problemError(paths.problem));

    const currentSchemaVersion = deps.repositories.backup.schemaVersion();
    const compatibility = checkBackupCompatibility(
      {
        formatVersion: manifest.value.formatVersion,
        schemaVersion: manifest.value.schemaVersion,
      },
      { formatVersion: BACKUP_FORMAT_VERSION, schemaVersion: currentSchemaVersion },
    );
    if (!compatibility.ok) {
      return await fail(
        problemError({ code: compatibility.reason, detail: 'Unsupported archive' }),
      );
    }

    const dataText = deps.files.readText(`${stagingRelPath}/${BACKUP_DATA_FILE}`);
    if (!dataText.ok) {
      return await fail(appError('IMPORT_INVALID', 'The archive has no data.json.'));
    }

    // 4. The manifest's claim about data.json is checked against the bytes that arrived.
    const dataHash = await deps.files.hash(`${stagingRelPath}/${BACKUP_DATA_FILE}`);
    if (!dataHash.ok) return await fail(dataHash.error);
    if (dataHash.value !== manifest.value.dataSha256) {
      return await fail(
        appError('BACKUP_CHECKSUM', 'data.json does not match the manifest checksum.'),
      );
    }

    const rows = parseBackupData(
      parseJson(dataText.value),
      { formatVersion: BACKUP_FORMAT_VERSION, schemaVersion: currentSchemaVersion },
      {
        formatVersion: manifest.value.formatVersion,
        schemaVersion: manifest.value.schemaVersion,
      },
    );
    if (!rows.ok) return await fail(problemError(rows.problem));

    const counts = verifyBackupCounts(manifest.value, rows.value);
    if (!counts.ok) return await fail(problemError(counts.problem));

    // 5. Every file the manifest lists must be present and unchanged.
    const verified = await verifyFiles(deps, stagingRelPath, manifest.value);
    if (!verified.ok) return await fail(verified.error);

    const merge = planMerge(rows.value, deps.repositories.backup.existingIds());
    const summary = summarizeBackup(manifest.value.counts, manifest.value.files);

    logger.info('Backup inspected', {
      records: summary.records,
      files: summary.files,
      missingFiles: manifest.value.missingFiles.length,
      encrypted,
      schemaVersion: manifest.value.schemaVersion,
    });

    return ok({
      stagingRelPath,
      restoreId,
      archiveUri: request.archiveUri,
      manifest: manifest.value,
      summary,
      rows: rows.value,
      merge: { addedRows: merge.addedRows, skippedRows: merge.skippedRows },
      missingFiles: manifest.value.missingFiles.length,
      olderSchema: isOlderSchema(manifest.value, currentSchemaVersion),
    });
  } catch (error) {
    logger.warn('The backup could not be read', { error: String(error) });
    return fail(passphraseError(error));
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Deletes a staged archive when the user backs out of the wizard. Never throws. */
export async function discardRestore(deps: RestoreServiceDeps, stagingRelPath: string) {
  await deps.files.removeDir(stagingRelPath);
}

async function verifyFiles(
  deps: RestoreServiceDeps,
  stagingRelPath: string,
  manifest: BackupManifest,
): Promise<Result<true, AppError>> {
  for (const file of manifest.files) {
    const staged = `${stagingRelPath}/${file.path}`;
    if (!deps.files.exists(staged) || deps.files.bytes(staged) !== file.bytes) {
      return err(appError('BACKUP_CHECKSUM', `Missing or resized file ${file.path}.`));
    }
    const hash = await deps.files.hash(staged);
    if (!hash.ok) return err(hash.error);
    if (hash.value !== file.sha256) {
      return err(appError('BACKUP_CHECKSUM', `Checksum mismatch for ${file.path}.`));
    }
  }
  return ok(true);
}
