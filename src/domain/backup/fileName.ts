/**
 * The backup file name (Phase 5).
 *
 * `medical-history-backup-YYYYMMDD-HHmm.zip`. The stamp is **local** time, because the person who
 * reads the name is holding the phone; a UTC stamp would name an evening backup with tomorrow's
 * date for anyone east of Greenwich. Everything here is a pure string function.
 */

export const BACKUP_FILE_PREFIX = 'medical-history-backup';

const pad = (value: number): string => String(value).padStart(2, '0');

/** The file name for a backup created at `instant`, using the device's local clock. */
export function buildBackupFileName(instant: Date): string {
  const date = `${instant.getFullYear()}${pad(instant.getMonth() + 1)}${pad(instant.getDate())}`;
  const time = `${pad(instant.getHours())}${pad(instant.getMinutes())}`;
  return `${BACKUP_FILE_PREFIX}-${date}-${time}.zip`;
}

/** True when a picked file looks like one of ours — used to give a clear message before unzipping. */
export function looksLikeBackupFileName(fileName: string): boolean {
  return fileName.toLowerCase().endsWith('.zip');
}
