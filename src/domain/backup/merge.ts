/**
 * Merge planning (Phase 5, ADR-054).
 *
 * Merge adds the rows whose primary key is not on this phone and skips the ones that are. Ids are
 * UUIDv7, generated on the device that created the row, so two rows can share an id only when they
 * *are* the same row — a collision would be a copy, and keeping the local copy is what the brief
 * asks for.
 *
 * Parents are inserted before children (`BACKUP_TABLES` order). A child whose parent is neither in
 * the archive nor on the phone is a broken archive: the insert fails and the transaction rolls back,
 * leaving the app untouched rather than half-merged.
 */
import type { BackupRow, BackupRows } from './manifest';
import { BACKUP_TABLES } from './tables';

export interface TableMergePlan {
  readonly table: string;
  readonly primaryKey: string;
  /** Rows to insert, in archive order. */
  readonly insert: readonly BackupRow[];
  /** Ids already present locally. */
  readonly skipped: readonly string[];
}

export interface MergePlan {
  readonly tables: readonly TableMergePlan[];
  readonly addedRows: number;
  readonly skippedRows: number;
}

/** Ids present on this phone, per table. A missing table is an empty set. */
export type ExistingIds = Readonly<Record<string, ReadonlySet<string>>>;

export function planMerge(data: BackupRows, existing: ExistingIds): MergePlan {
  const tables = BACKUP_TABLES.map((table) => {
    const seen = existing[table.name] ?? new Set<string>();
    const insert: BackupRow[] = [];
    const skipped: string[] = [];
    for (const row of data[table.name] ?? []) {
      const key = row[table.primaryKey];
      const id = typeof key === 'string' ? key : String(key ?? '');
      if (seen.has(id)) skipped.push(id);
      else insert.push(row);
    }
    return { table: table.name, primaryKey: table.primaryKey, insert, skipped };
  });

  return {
    tables,
    addedRows: tables.reduce((total, table) => total + table.insert.length, 0),
    skippedRows: tables.reduce((total, table) => total + table.skipped.length, 0),
  };
}

/**
 * The attachment rows a merge will actually write.
 *
 * Only their files are staged: a skipped attachment keeps the file the existing row already points
 * at (the archive's path is derived from the same ids, so it is the same file).
 */
export function attachmentsToInsert(plan: MergePlan): readonly BackupRow[] {
  return plan.tables.find((table) => table.table === 'attachment')?.insert ?? [];
}

/** Files worth staging for a merge — `rel_path` plus thumbnails of the rows being inserted. */
export function filePathsToStage(rows: readonly BackupRow[]): readonly string[] {
  const paths: string[] = [];
  for (const row of rows) {
    if (typeof row.rel_path === 'string') paths.push(row.rel_path);
    if (typeof row.thumb_rel_path === 'string') paths.push(row.thumb_rel_path);
  }
  return paths;
}
