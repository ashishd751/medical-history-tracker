/**
 * @jest-environment node
 *
 * Backup coverage guard (Phase 5, ADR-052).
 *
 * `schemaDrift.test.ts` keeps the migrations and Drizzle in step. This one keeps the **backup** in
 * step with them: every table and every column that exists in the migrated database must be named in
 * `BACKUP_TABLES`, otherwise a future migration would add a column that silently never leaves the
 * phone. The search index is the one exception — it is derived and rebuilt after an import.
 */
import { BACKUP_TABLE_NAMES, BACKUP_TABLES } from '../domain';
import { createTestDatabase } from './testing/testDatabase';

interface PragmaColumn {
  readonly name: string;
  readonly type: string;
  readonly notnull: number;
  readonly pk: number;
}

const db = createTestDatabase();

afterAll(() => db.close());

describe('backup coverage drift', () => {
  it('carries every table the migration creates, and no virtual table', () => {
    const created = db.raw
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'record_fts%'`,
      )
      .all()
      .map((row) => String(row.name))
      .sort();
    expect(created).toEqual([...BACKUP_TABLE_NAMES].sort());
  });

  it('never exports the search index or the FTS shadow tables', () => {
    expect(BACKUP_TABLE_NAMES).not.toContain('record_fts');
    expect(BACKUP_TABLE_NAMES.some((name) => name.startsWith('record_fts_'))).toBe(false);
  });

  it.each(BACKUP_TABLE_NAMES.map((name) => [name]))(
    '%s has exactly the database columns and types',
    (tableName) => {
      const table = BACKUP_TABLES.find((candidate) => candidate.name === tableName);
      if (!table) throw new Error(`No backup spec for ${tableName}`);
      const pragma = db.raw
        .prepare(`PRAGMA table_info(${tableName})`)
        .all() as unknown as PragmaColumn[];

      expect(table.columns.map((column) => column.name).sort()).toEqual(
        pragma.map((column) => column.name).sort(),
      );

      for (const column of pragma) {
        const declared = table.columns.find((candidate) => candidate.name === column.name);
        if (!declared) throw new Error(`Column ${tableName}.${column.name} is not covered`);
        expect({ column: column.name, type: declared.type }).toEqual({
          column: column.name,
          type: column.type.toLowerCase(),
        });
        // A NOT NULL column must either be mandatory or say which value an old archive gets.
        if (column.notnull === 1) {
          expect({ column: column.name, nullable: declared.nullable }).toEqual({
            column: column.name,
            nullable: false,
          });
        } else {
          expect({ column: column.name, nullable: declared.nullable }).toEqual({
            column: column.name,
            nullable: true,
          });
        }
      }
    },
  );

  it('names a primary key per table that the database agrees with', () => {
    for (const table of BACKUP_TABLES) {
      const pragma = db.raw
        .prepare(`PRAGMA table_info(${table.name})`)
        .all() as unknown as PragmaColumn[];
      const primaryKey = pragma.find((column) => column.pk > 0);
      expect({ table: table.name, key: primaryKey?.name }).toEqual({
        table: table.name,
        key: table.primaryKey,
      });
    }
  });

  it('supplies a value for every column a released migration added', () => {
    const addedByV3 = ['medication.profile_excluded', 'measurement.profile_excluded'];
    for (const entry of addedByV3) {
      const [tableName, columnName] = entry.split('.');
      const table = BACKUP_TABLES.find((candidate) => candidate.name === tableName);
      const column = table?.columns.find((candidate) => candidate.name === columnName);
      expect({ entry, whenMissing: column?.whenMissing }).toEqual({ entry, whenMissing: 0 });
    }
  });
});
