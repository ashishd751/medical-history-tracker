/**
 * Backup format version and compatibility rules (Phase 5, ADR-053).
 *
 * Two numbers decide whether an archive can be read:
 *
 * - `formatVersion` — the shape of the container (which files, which keys in the manifest). Only an
 *   exact match is accepted; a newer container may hold entries this build would ignore silently,
 *   and silently dropping a family's records is the one outcome a backup must never have.
 * - `schemaVersion` — the database `user_version` the rows came from. Newer than this build's
 *   `LATEST_SCHEMA_VERSION` is refused with "update the app"; older is upgraded by filling the
 *   columns a later migration added (`whenMissing` in `tables.ts`).
 */

export const BACKUP_FORMAT_VERSION = 1;

export const BACKUP_MANIFEST_FILE = 'manifest.json';
export const BACKUP_DATA_FILE = 'data.json';
export const BACKUP_ATTACHMENTS_DIR = 'attachments';
export const BACKUP_THUMBS_DIR = 'thumbs';

/** The two file prefixes a backup may carry, in the order the writer writes them. */
export const BACKUP_FILE_DIRS: readonly string[] = [BACKUP_ATTACHMENTS_DIR, BACKUP_THUMBS_DIR];

export type BackupRefusalReason = 'format-newer' | 'format-invalid' | 'schema-newer';

export interface BackupCompatibilityInput {
  readonly formatVersion: number;
  readonly schemaVersion: number;
}

export interface BackupCompatibilityCurrent {
  readonly formatVersion: number;
  readonly schemaVersion: number;
}

export type BackupCompatibility =
  { readonly ok: true } | { readonly ok: false; readonly reason: BackupRefusalReason };

/**
 * Decides whether this build can restore an archive.
 *
 * `format-invalid` covers both a future format and a nonsensical one: anything that is not exactly
 * the version this build writes is refused rather than guessed at.
 */
export function checkBackupCompatibility(
  archive: BackupCompatibilityInput,
  current: BackupCompatibilityCurrent,
): BackupCompatibility {
  if (archive.schemaVersion > current.schemaVersion) return { ok: false, reason: 'schema-newer' };
  if (archive.formatVersion > current.formatVersion) return { ok: false, reason: 'format-newer' };
  if (archive.formatVersion !== current.formatVersion)
    return { ok: false, reason: 'format-invalid' };
  return { ok: true };
}

/**
 * True when the archive predates columns this build has.
 *
 * Only used to explain the import in the preview ("upgraded from an older version"); the actual
 * upgrade is the `whenMissing` default applied while the rows are validated.
 */
export function needsSchemaUpgrade(archiveSchemaVersion: number, currentSchemaVersion: number) {
  return archiveSchemaVersion < currentSchemaVersion;
}
