/**
 * What a backup contains (Phase 5, ADR-052).
 *
 * `data.json` keeps **database column names**, so the file survives a rename of a TypeScript field
 * and a future migration's new column arrives in every new backup without touching the writer.
 * This descriptor is the one list of tables and columns a backup covers; `backupDrift.test.ts`
 * compares it with `PRAGMA table_info` on a migrated database and fails when a migration adds a
 * column that this file does not mention — a backup must never silently lose data.
 *
 * `whenMissing` is a **transform for older backups only**. Schema v3 added `profile_excluded` to
 * `medication` and `measurement`; a v1 or v2 archive has no such key, and the same value the
 * migration used as its default is supplied here. A NOT NULL column without `whenMissing` is
 * mandatory: its absence means the archive is malformed, not old, and validation rejects it.
 */

export type SqlValue = string | number | null;

export type BackupColumnType = 'text' | 'integer' | 'real';

export interface BackupColumn {
  /** The SQL column name, exactly as stored. */
  readonly name: string;
  readonly type: BackupColumnType;
  /** True when the column accepts NULL. */
  readonly nullable: boolean;
  /** Value supplied when an older archive omits the column. Absent for mandatory columns. */
  readonly whenMissing?: SqlValue;
}

export interface BackupTable {
  readonly name: string;
  /** Primary-key column: `id` everywhere except `app_setting`, which is keyed by `key`. */
  readonly primaryKey: string;
  /** Insertion order: parents before children, so foreign keys hold during an import. */
  readonly columns: readonly BackupColumn[];
}

const createdAt: BackupColumn = { name: 'created_at', type: 'integer', nullable: false };
const updatedAt: BackupColumn = { name: 'updated_at', type: 'integer', nullable: false };

/** The only `app_setting` keys that travel. Drafts, the active person and the backup stamp stay. */
export const BACKUP_SETTING_KEYS = [
  'settings.unitSystem',
  'settings.bmiPreset',
  'settings.exportPreferences',
  'settings.onboardedAt',
] as const;

export type BackupSettingKey = (typeof BACKUP_SETTING_KEYS)[number];

export function isBackupSettingKey(key: string): key is BackupSettingKey {
  return (BACKUP_SETTING_KEYS as readonly string[]).includes(key);
}

/**
 * Every table a backup carries, in foreign-key-safe order.
 *
 * Derived data is absent on purpose: `record_fts` is rebuilt from `record` after an import
 * (ADR-023), and `sqlite_*` tables are never written.
 */
export const BACKUP_TABLES: readonly BackupTable[] = [
  {
    name: 'person',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'name', type: 'text', nullable: false },
      { name: 'dob', type: 'text', nullable: false },
      { name: 'sex', type: 'text', nullable: false },
      { name: 'blood_type', type: 'text', nullable: true },
      { name: 'allergies', type: 'text', nullable: true },
      { name: 'chronic_conditions', type: 'text', nullable: true },
      createdAt,
      updatedAt,
    ],
  },
  {
    name: 'doctor',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'name', type: 'text', nullable: false },
      { name: 'specialty', type: 'text', nullable: false },
      { name: 'clinic', type: 'text', nullable: false },
      { name: 'phone', type: 'text', nullable: false },
    ],
  },
  {
    name: 'record',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'person_id', type: 'text', nullable: false },
      { name: 'date', type: 'text', nullable: false },
      { name: 'kind', type: 'text', nullable: false },
      { name: 'title', type: 'text', nullable: false },
      { name: 'symptoms', type: 'text', nullable: false },
      { name: 'condition', type: 'text', nullable: false },
      { name: 'doctor_id', type: 'text', nullable: true },
      { name: 'facility', type: 'text', nullable: false },
      { name: 'prescription_text', type: 'text', nullable: false },
      { name: 'comments', type: 'text', nullable: false },
      { name: 'follow_up_on', type: 'text', nullable: true },
      createdAt,
      updatedAt,
    ],
  },
  {
    name: 'medication',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'person_id', type: 'text', nullable: false },
      { name: 'record_id', type: 'text', nullable: true },
      { name: 'name', type: 'text', nullable: false },
      { name: 'dose', type: 'text', nullable: false },
      { name: 'frequency', type: 'text', nullable: false },
      { name: 'duration', type: 'text', nullable: false },
      { name: 'start_on', type: 'text', nullable: false },
      { name: 'end_on', type: 'text', nullable: true },
      { name: 'status', type: 'text', nullable: false },
      { name: 'notes', type: 'text', nullable: false },
      { name: 'source', type: 'text', nullable: false },
      { name: 'reviewed_at', type: 'integer', nullable: true },
      // Added by schema v3 (ADR-039): absent from a v1/v2 archive, so the migration's default wins.
      { name: 'profile_excluded', type: 'integer', nullable: false, whenMissing: 0 },
    ],
  },
  {
    name: 'test_result',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'record_id', type: 'text', nullable: false },
      { name: 'name', type: 'text', nullable: false },
      { name: 'value', type: 'text', nullable: false },
      { name: 'numeric_value', type: 'real', nullable: true },
      { name: 'unit', type: 'text', nullable: false },
      { name: 'ref_low', type: 'real', nullable: true },
      { name: 'ref_high', type: 'real', nullable: true },
      { name: 'flag', type: 'text', nullable: false },
      { name: 'source', type: 'text', nullable: false },
      { name: 'reviewed_at', type: 'integer', nullable: true },
    ],
  },
  {
    name: 'measurement',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'person_id', type: 'text', nullable: false },
      { name: 'record_id', type: 'text', nullable: true },
      { name: 'kind', type: 'text', nullable: false },
      { name: 'v1', type: 'real', nullable: false },
      { name: 'v2', type: 'real', nullable: true },
      { name: 'measured_on', type: 'text', nullable: false },
      createdAt,
      // Added by schema v3, as above.
      { name: 'profile_excluded', type: 'integer', nullable: false, whenMissing: 0 },
    ],
  },
  {
    name: 'attachment',
    primaryKey: 'id',
    columns: [
      { name: 'id', type: 'text', nullable: false },
      { name: 'record_id', type: 'text', nullable: false },
      { name: 'role', type: 'text', nullable: false },
      { name: 'mime', type: 'text', nullable: false },
      { name: 'rel_path', type: 'text', nullable: false },
      { name: 'thumb_rel_path', type: 'text', nullable: true },
      { name: 'bytes', type: 'integer', nullable: false },
      { name: 'sha256', type: 'text', nullable: false },
      // Phase 6 fills these in; nullable until then, and covered here so a later migration
      // cannot drop them from backups (the drift test enforces it).
      { name: 'ocr_text', type: 'text', nullable: true },
      { name: 'handwriting_likely', type: 'integer', nullable: true },
      createdAt,
    ],
  },
  {
    // Filtered by `BACKUP_SETTING_KEYS` on both write and read.
    name: 'app_setting',
    primaryKey: 'key',
    columns: [
      { name: 'key', type: 'text', nullable: false },
      { name: 'value', type: 'text', nullable: false },
    ],
  },
];

export const BACKUP_TABLE_NAMES: readonly string[] = BACKUP_TABLES.map((table) => table.name);

export function backupTable(name: string): BackupTable | undefined {
  return BACKUP_TABLES.find((table) => table.name === name);
}

/** Column names of a table in declaration order. */
export function columnNamesOf(table: BackupTable): readonly string[] {
  return table.columns.map((column) => column.name);
}
