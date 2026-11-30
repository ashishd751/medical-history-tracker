/**
 * The app's startup sweep: repositories + the real file store, run once after launch.
 *
 * Order matters: an interrupted restore is settled **first** (ADR-061). The sweeper deletes staging
 * folders no draft references, so running it before the recovery would destroy the saved copies an
 * interrupted Replace is holding.
 *
 * Separate from `fileSweeper.ts` so that module stays a pure function of its dependencies and can
 * be tested with an in-memory file system.
 */
import { getFileStore } from './fileStore';
import { sweepAttachmentFiles, type SweepSummary } from './fileSweeper';
import { getRepositories } from './repositories';
import { recoverInterruptedRestore } from './restoreRecovery';

export async function sweepAttachmentsAtStartup(): Promise<SweepSummary | null> {
  const repositories = getRepositories();
  if (!repositories.ok) return null;
  const files = getFileStore();
  await recoverInterruptedRestore({ files, settings: repositories.value.settings });
  return sweepAttachmentFiles({
    files,
    attachments: repositories.value.attachments,
    settings: repositories.value.settings,
  });
}
