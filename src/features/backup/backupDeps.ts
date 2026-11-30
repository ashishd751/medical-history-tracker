import Constants from 'expo-constants';

import { getFileStore, requireRepositories } from '@/data';
import { expoBackupFiles, expoFileSharer, expoZipArchiver } from '@/platform';

import type { BackupServiceDeps } from './backupService';
import type { RestoreServiceDeps } from './restoreService';

/** `app.json`'s version, recorded in every manifest so a restore can say where it came from. */
export function appVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/**
 * The real dependencies for the backup and restore services.
 *
 * A separate module so the screens stay screens and a component test can mock this one instead of
 * loading `expo-sqlite` and the zip native module (the pattern `exportDeps.ts` set in Phase 4).
 */
export function createBackupServiceDeps(): BackupServiceDeps {
  return {
    repositories: requireRepositories(),
    files: getFileStore(),
    archiver: expoZipArchiver,
    backups: expoBackupFiles,
    sharer: expoFileSharer,
    appVersion: appVersion(),
  };
}

export function createRestoreServiceDeps(): RestoreServiceDeps {
  return {
    repositories: requireRepositories(),
    files: getFileStore(),
    archiver: expoZipArchiver,
  };
}
