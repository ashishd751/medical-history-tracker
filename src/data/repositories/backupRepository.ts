/**
 * Reading and writing the whole database for a backup (Phase 5, ADR-052/ADR-056).
 *
 * Two properties matter more than anything else here:
 *
 * 1. **The write is one transaction.** A Replace either installs every row or none; a failure
 *    halfway through rolls back to the data the phone had before the import.
 * 2. **Rows keep SQL column names.** `SELECT *` per table means a column a later migration adds
 *    travels into every new backup without a change in this file, and the reader inserts exactly
 *    the columns its schema has.
 *
 * Reads are synchronous like every repository (ADR-020). A large import blocks the JS thread inside
 * that transaction; the measured limits are in ADR-060.
 */
import { type SQL, sql } from 'drizzle-orm';

import {
  BACKUP_TABLES,
  type BackupRow,
  type BackupRows,
  columnNamesOf,
  isBackupSettingKey,
  type SqlValue,
} from '../../domain';
import { type AppError, appError } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { err, ok, type Result } from '../../lib/result';
import type { AppDatabase } from '../db';
import { appSetting } from '../schema';
import { rebuildSearchIndex, type SqlRunner } from '../searchIndex';
import type { RepositoryDeps } from './deps';

/** Rows per INSERT. 200 × 15 columns stays far below SQLite's variable limit. */
const INSERT_CHUNK_ROWS = 200;

/** What a 400 px JPEG thumbnail typically weighs; only used for the size estimate. */
const THUMB_ESTIMATE_BYTES = 40_000;

/** An `app_setting` value written **inside** the replace transaction (ADR-061). */
export interface ReplaceMarker {
  readonly key: string;
  readonly value: string;
}

export interface BackupRepository {
  /** Every backed-up row, keyed by table name, using SQL column names. Deterministic order. */
  readAll(): BackupRows;
  /** Row counts per table, for the manifest and the "what will be included" summary. */
  counts(): Record<string, number>;
  /** The `user_version` of the open database — the archive's `schemaVersion`. */
  schemaVersion(): number;
  /** Approximate archive contents for the Backup screen: files plus originals and thumbnails. */
  footprint(): { readonly files: number; readonly bytes: number };
  /** Primary keys present on this phone, per table, for merge planning. */
  existingIds(): Record<string, Set<string>>;
  /**
   * Deletes everything and inserts `rows` in one transaction, then rebuilds the search index.
   *
   * `marker`, when given, is written in the same transaction: a restore's journal compares it with
   * the journal's id afterwards, so "the rows are committed" and "the marker exists" cannot
   * disagree after a kill (ADR-061).
   */
  replaceAll(rows: BackupRows, marker?: ReplaceMarker): Result<Record<string, number>, AppError>;
  /** Inserts the rows of a merge plan in one transaction, then rebuilds the search index. */
  mergeAll(rows: BackupRows): Result<Record<string, number>, AppError>;
}

function quote(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function readRows(db: AppDatabase, tableName: string, primaryKey: string): BackupRow[] {
  const rows = db.all<Record<string, SqlValue>>(
    sql.raw(`SELECT * FROM ${quote(tableName)} ORDER BY ${quote(primaryKey)}`),
  );
  // SQLite has no boolean type; a driver that hands one back is normalised to 0/1 so a backup is
  // the same whichever platform wrote it.
  return rows.map((row) => {
    const normalized: Record<string, SqlValue> = {};
    for (const [name, value] of Object.entries(row)) {
      normalized[name] = typeof value === 'boolean' ? (value ? 1 : 0) : value;
    }
    return normalized;
  });
}

/** One multi-row INSERT with bound values; identifiers come from `tables.ts`, never from a file. */
function insertStatement(
  tableName: string,
  columns: readonly string[],
  rows: readonly BackupRow[],
): SQL {
  const columnList = sql.join(
    columns.map((name) => sql.identifier(name)),
    sql.raw(', '),
  );
  const values = sql.join(
    rows.map(
      (row) =>
        sql`(${sql.join(
          columns.map((name) => sql`${row[name] ?? null}`),
          sql.raw(', '),
        )})`,
    ),
    sql.raw(', '),
  );
  return sql`INSERT INTO ${sql.identifier(tableName)} (${columnList}) VALUES ${values}`;
}

function insertAll(runner: SqlRunner, rows: BackupRows): Record<string, number> {
  const inserted: Record<string, number> = {};
  for (const table of BACKUP_TABLES) {
    const tableRows = rows[table.name] ?? [];
    if (tableRows.length === 0) {
      inserted[table.name] = 0;
      continue;
    }
    const columns = columnNamesOf(table);
    for (let start = 0; start < tableRows.length; start += INSERT_CHUNK_ROWS) {
      const chunk = tableRows.slice(start, start + INSERT_CHUNK_ROWS);
      runner.run(insertStatement(table.name, columns, chunk));
    }
    inserted[table.name] = tableRows.length;
  }
  return inserted;
}

function sumCounts(counts: Readonly<Record<string, number>>): number {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}

export function createBackupRepository(db: AppDatabase, _deps: RepositoryDeps): BackupRepository {
  return {
    readAll() {
      const rows: Record<string, BackupRow[]> = {};
      for (const table of BACKUP_TABLES) {
        const read = readRows(db, table.name, table.primaryKey);
        // Only the settings that make sense on another phone. The draft, the active person and the
        // backup stamp are device state, not family history (ADR-052).
        rows[table.name] =
          table.name === 'app_setting'
            ? read.filter((row) => typeof row.key === 'string' && isBackupSettingKey(row.key))
            : read;
      }
      return rows;
    },

    counts() {
      const counts: Record<string, number> = {};
      for (const table of BACKUP_TABLES) {
        const result = db.get<{ n: number }>(
          sql.raw(`SELECT COUNT(*) AS n FROM ${quote(table.name)}`),
        );
        counts[table.name] = result ? Number(result.n) : 0;
      }
      return counts;
    },

    schemaVersion() {
      const result = db.get<{ user_version: number }>(sql.raw('PRAGMA user_version'));
      return result ? Number(result.user_version) : 0;
    },

    footprint() {
      // Only the attachment table has files. A thumbnail's bytes are not stored in a column, so a
      // flat per-thumbnail estimate keeps the preview honest to within a few hundred kilobytes.
      const originals = db.get<{ files: number; bytes: number }>(
        sql.raw('SELECT COUNT(*) AS files, COALESCE(SUM(bytes), 0) AS bytes FROM "attachment"'),
      );
      const thumbs = db.get<{ files: number }>(
        sql.raw('SELECT COUNT(*) AS files FROM "attachment" WHERE thumb_rel_path IS NOT NULL'),
      );
      const thumbCount = Number(thumbs?.files ?? 0);
      return {
        files: Number(originals?.files ?? 0) + thumbCount,
        bytes: Number(originals?.bytes ?? 0) + thumbCount * THUMB_ESTIMATE_BYTES,
      };
    },

    existingIds() {
      const ids: Record<string, Set<string>> = {};
      for (const table of BACKUP_TABLES) {
        const rows = db.all<{ value: SqlValue }>(
          sql.raw(`SELECT ${quote(table.primaryKey)} AS value FROM ${quote(table.name)}`),
        );
        ids[table.name] = new Set(rows.map((row) => String(row.value)));
      }
      return ids;
    },

    replaceAll(rows, marker) {
      try {
        const inserted = db.transaction((tx) => {
          // Children first: `person` cascades, so deleting it last keeps the intent obvious.
          for (const table of [...BACKUP_TABLES].reverse()) {
            tx.run(sql.raw(`DELETE FROM ${quote(table.name)}`));
          }
          const counts = insertAll(tx, rows);
          // The restore marker rides the same commit as the rows (ADR-061): after a kill, "the
          // archive's rows landed" and "this restore is complete" can never disagree.
          if (marker) {
            const value = JSON.stringify(marker.value);
            tx.insert(appSetting)
              .values({ key: marker.key, value })
              .onConflictDoUpdate({ target: appSetting.key, set: { value } })
              .run();
          }
          // Inside the transaction: a rollback must not leave an index describing deleted rows.
          rebuildSearchIndex(tx);
          return counts;
        });
        logger.info('Backup replaced the database', { rows: sumCounts(inserted) });
        return ok(inserted);
      } catch (error) {
        logger.warn('Backup replace failed and was rolled back', { error: String(error) });
        return err(appError('DB_FAILURE', 'The backup could not be restored.', error));
      }
    },

    mergeAll(rows) {
      try {
        const inserted = db.transaction((tx) => {
          const counts = insertAll(tx, rows);
          rebuildSearchIndex(tx);
          return counts;
        });
        logger.info('Backup merged into the database', { rows: sumCounts(inserted) });
        return ok(inserted);
      } catch (error) {
        logger.warn('Backup merge failed and was rolled back', { error: String(error) });
        return err(appError('DB_FAILURE', 'The backup could not be merged.', error));
      }
    },
  };
}

export type { BackupRow };
