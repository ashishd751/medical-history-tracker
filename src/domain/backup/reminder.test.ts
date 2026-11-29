import { BACKUP_REMINDER_DAYS, shouldRemindBackup } from './reminder';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

describe('shouldRemindBackup', () => {
  it('never reminds when there are no records', () => {
    expect(shouldRemindBackup({ recordCount: 0, lastBackupAt: null, now: NOW })).toBe(false);
    expect(shouldRemindBackup({ recordCount: 0, lastBackupAt: NOW - 100 * DAY_MS, now: NOW })).toBe(
      false,
    );
  });

  it('reminds when records exist and there has never been a backup', () => {
    expect(shouldRemindBackup({ recordCount: 3, lastBackupAt: null, now: NOW })).toBe(true);
  });

  it('stays quiet after a recent backup', () => {
    expect(shouldRemindBackup({ recordCount: 3, lastBackupAt: NOW - 5 * DAY_MS, now: NOW })).toBe(
      false,
    );
  });

  it('reminds again once the last backup is older than the window', () => {
    const justInside = NOW - (BACKUP_REMINDER_DAYS - 1) * DAY_MS;
    const justOutside = NOW - (BACKUP_REMINDER_DAYS + 1) * DAY_MS;
    expect(shouldRemindBackup({ recordCount: 3, lastBackupAt: justInside, now: NOW })).toBe(false);
    expect(shouldRemindBackup({ recordCount: 3, lastBackupAt: justOutside, now: NOW })).toBe(true);
  });
});
