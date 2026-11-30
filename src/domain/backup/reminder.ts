/**
 * When Home should ask for a backup (Phase 5, ADR-058).
 *
 * Pure arithmetic so the rule is testable and the screens stay presentation. The reminder is an
 * in-app card, never an OS notification (a non-negotiable).
 */

export const BACKUP_REMINDER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface BackupReminderInput {
  readonly recordCount: number;
  readonly lastBackupAt: number | null;
  /** Injected so a test can freeze the clock. */
  readonly now: number;
}

/**
 * True when there are records and the last archive is missing or older than 30 days.
 *
 * An empty database never reminds: there is nothing to lose yet.
 */
export function shouldRemindBackup(input: BackupReminderInput): boolean {
  if (input.recordCount === 0) return false;
  if (input.lastBackupAt === null) return true;
  return input.now - input.lastBackupAt > BACKUP_REMINDER_DAYS * DAY_MS;
}
