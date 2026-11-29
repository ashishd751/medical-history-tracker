import { type SQL, sql } from 'drizzle-orm';

import type { AppDatabase } from './db';

/**
 * Anything that can run a statement: the database, a transaction, or a test double.
 *
 * The rebuild has to happen **inside** the import transaction (Phase 5), otherwise a rollback would
 * leave an index describing rows that no longer exist.
 */
export interface SqlRunner {
  run(query: SQL): unknown;
}

/**
 * Rebuilds the full-text index from the `record` table (ADR-023).
 *
 * `record_fts` is an external-content table keyed by `record.rowid`, and the ordinary write path
 * keeps it in step through triggers. Two situations bypass that:
 *
 * - `VACUUM` may renumber rowids, silently desynchronising the index. The app must never run it.
 * - A bulk import that defers or disables triggers (Phase 5 backup) must rebuild afterwards.
 *
 * FTS5's built-in `rebuild` command re-reads every record, so this is safe to call even when the
 * index is only suspected of being stale.
 */
export function rebuildSearchIndex(runner: SqlRunner | AppDatabase): void {
  runner.run(sql`INSERT INTO record_fts(record_fts) VALUES('rebuild')`);
}
