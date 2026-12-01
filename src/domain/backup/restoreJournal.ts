/**
 * The restore journal: how a Replace is recovered after the app is killed (ADR-061).
 *
 * Replace swaps the `attachments/` and `thumbs/` directories and then commits one database
 * transaction. A kill in that window used to leave the database describing the old files while the
 * disk held the archive's — and the startup sweeper then deleted the saved copies. The journal
 * closes the window:
 *
 * 1. before the first directory move, `restore-journal.json` is written into the staging folder,
 *    naming the restore and which folders the archive carries;
 * 2. the `replaceAll` transaction writes `restore.completedId` **inside the same transaction**, so
 *    "the new rows are committed" and "the marker exists" are one fact;
 * 3. on the next launch, before the sweeper, a journal with a matching marker rolls forward (the
 *    new state stands, `old/` is deleted) and one without rolls back (the old folders return).
 *
 * The journal is deliberately a *plan*, not a log of progress: which folders moved aside is read
 * from the disk (`old/<dir>` exists or not), so a kill between two renames needs no bookkeeping.
 */
import { z } from 'zod';

/** Inside the staging folder of the restore it belongs to. */
export const RESTORE_JOURNAL_FILE = 'restore-journal.json';

/** The `app_setting` key the replace transaction writes along with the rows. */
export const RESTORE_COMPLETED_SETTING_KEY = 'restore.completedId';

/** Where the folder a restore moved aside lives, relative to its staging folder. */
export const RESTORE_OLD_DIR = 'old';

/** Where a rollback parks the archive's folders before they are deleted with the staging folder. */
export const RESTORE_DISCARD_DIR = 'discard';

const segmentSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => !value.includes('/') && !value.includes('\\') && value !== '..', {
    message: 'not a single path segment',
  });

export const restoreJournalSchema = z.object({
  restoreId: z.string().min(1).max(128),
  /** Every folder the swap owns; the rollback works through this list. */
  dirs: z.array(segmentSchema).min(1),
  /** The subset the archive itself carried — a folder that did not exist on the phone before. */
  archiveDirs: z.array(segmentSchema),
  startedAt: z.number().int().nonnegative(),
});

export type RestoreJournal = z.infer<typeof restoreJournalSchema>;

export function restoreJournalRelPath(stagingRelPath: string): string {
  return `${stagingRelPath}/${RESTORE_JOURNAL_FILE}`;
}

export function serializeRestoreJournal(journal: RestoreJournal): string {
  return JSON.stringify(journal);
}

/** A damaged journal is `null`: the caller protects the folder and waits for the next launch. */
export function parseRestoreJournal(raw: string | null): RestoreJournal | null {
  if (!raw) return null;
  try {
    const parsed = restoreJournalSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * The marker the replace transaction wrote, read back.
 *
 * Settings are stored as JSON scalars, so a correctly written marker is a quoted string; a bare id
 * is accepted too, because a value written by an older build must not be mistaken for "no marker".
 */
export function readRestoreMarker(raw: string | null): string | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'string' && parsed.length > 0 ? parsed : null;
  } catch {
    return raw.length > 0 ? raw : null;
  }
}

export type RestoreRecovery = 'roll-forward' | 'roll-back';

/**
 * Which way a journal recovers.
 *
 * The marker is the commit: if the transaction that installed the archive's rows is the one that
 * wrote it, the new state is consistent and the saved folders are garbage. Otherwise the rows never
 * landed and the old folders are the truth.
 */
export function decideRestoreRecovery(
  journal: RestoreJournal,
  completedId: string | null,
): RestoreRecovery {
  return completedId === journal.restoreId ? 'roll-forward' : 'roll-back';
}
