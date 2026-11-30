/**
 * Validation of the two JSON files inside a backup (Phase 5, ADR-052/ADR-055).
 *
 * Nothing in an archive is trusted: `manifest.json` and `data.json` are parsed by Zod, every row is
 * checked against the column types in `tables.ts` (filling only the columns a later migration
 * added), every file path passes `isSafeArchivePath`, and the manifest's counts must agree with the
 * rows it shipped. The result is a plain value — a `BackupProblem` — so the services can turn it
 * into one friendly sentence without a stack trace reaching the user.
 *
 * Domain code cannot import `src/lib` (dependency rule `domain-is-pure`), so this module carries its
 * own tiny discriminated union instead of the app's `Result`.
 */
import { z } from 'zod';

import { checkBackupCompatibility, needsSchemaUpgrade } from './format';
import { isSafeArchivePath } from './paths';
import { BACKUP_TABLES, type SqlValue } from './tables';

export type BackupProblemCode =
  | 'manifest-invalid'
  | 'data-invalid'
  | 'path-unsafe'
  | 'count-mismatch'
  | 'file-missing'
  | 'checksum-mismatch'
  | 'format-newer'
  | 'format-invalid'
  | 'schema-newer';

export interface BackupProblem {
  readonly code: BackupProblemCode;
  /** Developer-facing detail, never rendered. */
  readonly detail: string;
}

export type BackupParsed<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: BackupProblem };

const sha256Schema = z
  .string()
  .regex(/^[a-fA-F0-9]{64}$/, 'a sha256 must be 64 hex characters')
  .transform((value) => value.toLowerCase());

export const backupFileRecordSchema = z.object({
  path: z.string().min(1).max(512),
  bytes: z.number().int().nonnegative(),
  sha256: sha256Schema,
});

export type BackupFileRecord = z.infer<typeof backupFileRecordSchema>;

/** A row whose file was missing from the device at backup time (ADR-057). */
export const missingFileRecordSchema = z.object({
  /** The relative path the row points at. */
  path: z.string().min(1).max(512),
  table: z.string().min(1),
  id: z.string().min(1),
});

export type MissingFileRecord = z.infer<typeof missingFileRecordSchema>;

export const backupManifestSchema = z.object({
  formatVersion: z.number().int().nonnegative(),
  appVersion: z.string().min(1).max(40),
  schemaVersion: z.number().int().nonnegative(),
  /** UTC epoch milliseconds; the moment the archive was written. */
  createdAt: z.number().int().nonnegative(),
  encrypted: z.boolean(),
  counts: z.record(z.string(), z.number().int().nonnegative()),
  files: z.array(backupFileRecordSchema),
  dataSha256: sha256Schema,
  missingFiles: z.array(missingFileRecordSchema).default([]),
});

export type BackupManifest = z.infer<typeof backupManifestSchema>;

/** One row: SQL column name → JSON scalar, exactly as it came out of the database. */
export type BackupRow = Readonly<Record<string, SqlValue>>;
export type BackupRows = Readonly<Record<string, readonly BackupRow[]>>;

function columnSchema(column: (typeof BACKUP_TABLES)[number]['columns'][number]) {
  if (column.type === 'text') {
    const text = z.string();
    if (column.whenMissing !== undefined) return text.default(String(column.whenMissing));
    return column.nullable ? text.nullable() : text;
  }
  const number =
    column.type === 'integer' ? z.number().int() : z.number().refine(Number.isFinite, 'finite');
  if (column.whenMissing !== undefined) return number.default(Number(column.whenMissing));
  return column.nullable ? number.nullable() : number;
}

/**
 * A Zod object for one table's rows, built from the column descriptor.
 *
 * Unknown keys are stripped rather than rejected: an archive may carry a column this build does not
 * know about, which can only happen with a newer schema — and a newer `schemaVersion` is refused
 * before any row is read, so dropping the key here cannot lose data we could have kept.
 */
export function buildRowSchema(
  table: (typeof BACKUP_TABLES)[number],
): z.ZodObject<Record<string, z.ZodType<SqlValue>>> {
  const shape: Record<string, z.ZodType<SqlValue>> = {};
  for (const column of table.columns) shape[column.name] = columnSchema(column);
  return z.object(shape);
}

/** `data.json`: one array per table, every array optional so an older archive stays readable. */
export const backupDataSchema = z.object(
  Object.fromEntries(
    BACKUP_TABLES.map((table) => [table.name, z.array(buildRowSchema(table)).default([])]),
  ),
);

const DETAIL_LIMIT = 300;

function describe(error: z.ZodError): string {
  const issues = error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
  return issues.slice(0, DETAIL_LIMIT);
}

export function parseBackupManifest(value: unknown): BackupParsed<BackupManifest> {
  const parsed = backupManifestSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, problem: { code: 'manifest-invalid', detail: describe(parsed.error) } };
  }
  return { ok: true, value: parsed.data };
}

/**
 * Validates the rows and their file paths.
 *
 * Also refuses an archive whose `schemaVersion` is newer than this build's, because the rows may
 * omit nothing but *mean* something else; `checkBackupCompatibility` owns that decision so the
 * caller can show the "update the app" message.
 */
export function parseBackupData(
  value: unknown,
  current: { readonly formatVersion: number; readonly schemaVersion: number },
  archive: { readonly formatVersion: number; readonly schemaVersion: number },
): BackupParsed<BackupRows> {
  const compatibility = checkBackupCompatibility(archive, current);
  if (!compatibility.ok) {
    return {
      ok: false,
      problem: {
        code: compatibility.reason,
        detail: `Archive format v${archive.formatVersion} / schema v${archive.schemaVersion}.`,
      },
    };
  }

  const parsed = backupDataSchema.safeParse(value);
  if (!parsed.success) {
    return { ok: false, problem: { code: 'data-invalid', detail: describe(parsed.error) } };
  }

  const attachments = parsed.data.attachment ?? [];
  const unsafe = attachments.find(
    (row) =>
      typeof row.rel_path !== 'string' ||
      !isSafeArchivePath(row.rel_path) ||
      (typeof row.thumb_rel_path === 'string' && !isSafeArchivePath(row.thumb_rel_path)),
  );
  if (unsafe) {
    return {
      ok: false,
      problem: { code: 'path-unsafe', detail: `Attachment path ${String(unsafe.rel_path)}` },
    };
  }

  return { ok: true, value: parsed.data as BackupRows };
}

/** True when the manifest's row counts agree with the rows it shipped. */
export function verifyBackupCounts(manifest: BackupManifest, data: BackupRows): BackupParsed<true> {
  const mismatched = Object.entries(manifest.counts).filter(
    ([table, count]) => (data[table]?.length ?? 0) !== count,
  );
  if (mismatched.length > 0) {
    return {
      ok: false,
      problem: {
        code: 'count-mismatch',
        detail: mismatched.map(([table, count]) => `${table}: ${count}`).join(', '),
      },
    };
  }
  return { ok: true, value: true };
}

/** Every path in the manifest must be one the app would write itself. */
export function verifyManifestPaths(manifest: BackupManifest): BackupParsed<true> {
  const unsafe = manifest.files.find((file) => !isSafeArchivePath(file.path));
  if (unsafe) {
    return { ok: false, problem: { code: 'path-unsafe', detail: `File entry ${unsafe.path}` } };
  }
  const unsafeMissing = manifest.missingFiles.find((file) => !isSafeArchivePath(file.path));
  if (unsafeMissing) {
    return {
      ok: false,
      problem: { code: 'path-unsafe', detail: `Missing file entry ${unsafeMissing.path}` },
    };
  }
  return { ok: true, value: true };
}

/** `true` when restoring this archive fills columns that did not exist when it was written. */
export function isOlderSchema(manifest: BackupManifest, currentSchemaVersion: number): boolean {
  return needsSchemaUpgrade(manifest.schemaVersion, currentSchemaVersion);
}
