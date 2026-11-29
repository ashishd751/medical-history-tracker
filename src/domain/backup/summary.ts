/**
 * The numbers a person sees about a backup (Phase 5).
 *
 * The Backup screen says what will be included, the restore preview says what the picked archive
 * holds, and both come from here so the two screens can never disagree.
 */
import type { BackupFileRecord, BackupRows } from './manifest';

export interface BackupSummary {
  readonly people: number;
  readonly records: number;
  /** Attachment rows, which is what a person counts as "files", not files on disk. */
  readonly attachments: number;
  /** Every file in the archive: originals plus thumbnails. */
  readonly files: number;
  readonly totalBytes: number;
}

export function summarizeBackup(
  counts: Readonly<Record<string, number>>,
  files: readonly BackupFileRecord[],
): BackupSummary {
  return {
    people: counts.person ?? 0,
    records: counts.record ?? 0,
    attachments: counts.attachment ?? 0,
    files: files.length,
    totalBytes: files.reduce((total, file) => total + file.bytes, 0),
  };
}

/** Row counts per table, in `BACKUP_TABLES` order, for the manifest. */
export function countRows(rows: BackupRows): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [table, tableRows] of Object.entries(rows)) counts[table] = tableRows.length;
  return counts;
}
