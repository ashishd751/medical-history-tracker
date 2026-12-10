/**
 * Erase everything this app holds in the database (P10).
 *
 * One transaction, in dependency order so no foreign key is ever violated: the children before the
 * parents, then the person and finally the settings row (which also holds the record draft,
 * ADR-022). The search index is rebuilt afterwards through `rebuildSearchIndex` rather than deleted
 * by hand, because it is trigger-maintained and keyed by `record.rowid` (ADR-023).
 *
 * Files are **not** touched here: `src/data` owns rows, `src/data/fileStore.ts` owns files, and the
 * caller (`eraseDataService`) removes the directories after this commit so a failed file delete can
 * never resurrect a half-erased database.
 */
import type { AppDatabase } from './db';
import {
  appSetting,
  attachment,
  doctor,
  measurement,
  medication,
  person,
  record,
  testResult,
} from './schema';
import { rebuildSearchIndex } from './searchIndex';

/** Deletes every row this app owns. Throws if the transaction fails, leaving the database intact. */
export function eraseAllRows(db: AppDatabase): void {
  db.transaction((tx) => {
    tx.delete(attachment).run();
    tx.delete(testResult).run();
    tx.delete(medication).run();
    tx.delete(record).run();
    tx.delete(measurement).run();
    tx.delete(doctor).run();
    tx.delete(person).run();
    tx.delete(appSetting).run();
  });
  rebuildSearchIndex(db);
}
