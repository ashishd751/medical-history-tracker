import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatDisplayDateTime } from '@/lib/dates';
import { type AppError, userMessage } from '@/lib/errors';
import { useSession } from '@/lib/session';
import {
  AppBanner,
  AppButton,
  AppCard,
  AppFactGrid,
  AppField,
  AppScreen,
  AppText,
  spacing,
  strings,
} from '@/ui';

import { createBackupServiceDeps } from './backupDeps';
import { type BackupOutcome, type BackupPhase, createBackup, previewBackup } from './backupService';

function phaseLabel(phase: BackupPhase | null): string | null {
  if (phase === null) return null;
  switch (phase) {
    case 'reading':
      return strings.backup.phases.reading;
    case 'staging-files':
      return strings.backup.phases.stagingFiles;
    case 'writing':
      return strings.backup.phases.writing;
    case 'zipping':
      return strings.backup.phases.zipping;
    case 'sharing':
      return strings.backup.phases.sharing;
    default:
      return null;
  }
}

/**
 * The Backup screen (FR-12).
 *
 * It shows what the archive will contain before the user commits, reports each phase while it is
 * built, and never claims the file was saved — only that it was created and handed to the share
 * sheet (ADR-058).
 */
export function BackupScreen() {
  const router = useRouter();
  const { refresh } = useSession();
  const deps = useMemo(() => createBackupServiceDeps(), []);
  const [preview, setPreview] = useState(() => previewBackup(deps));
  const [phase, setPhase] = useState<BackupPhase | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [outcome, setOutcome] = useState<BackupOutcome | null>(null);
  const [passphrase, setPassphrase] = useState('');

  const busy = phase !== null;

  async function start() {
    setError(null);
    setOutcome(null);
    const result = await createBackup(
      { ...deps, onProgress: setPhase },
      {
        passphrase: passphrase.trim() === '' ? undefined : passphrase,
      },
    );
    setPhase(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOutcome(result.value);
    setPreview(previewBackup(deps));
    setPassphrase('');
    refresh();
  }

  const facts = [
    { label: strings.backup.peopleLabel, value: String(preview.summary.people) },
    { label: strings.backup.recordsLabel, value: String(preview.summary.records) },
    { label: strings.backup.attachmentsLabel, value: String(preview.summary.attachments) },
    {
      label: strings.backup.sizeLabel,
      value: strings.backup.approximateSize(strings.backup.sizeBytes(preview.summary.totalBytes)),
    },
  ];

  return (
    <AppScreen
      title={strings.backup.title}
      eyebrow={strings.app.name}
      onBack={() => router.back()}
      testID="screen-backup"
    >
      <AppText variant="body" color="muted">
        {strings.backup.intro}
      </AppText>

      <AppCard testID="backup-facts">
        <AppText variant="caption" color="muted">
          {strings.backup.included}
        </AppText>
        <AppFactGrid facts={facts} columns={2} />
      </AppCard>

      <AppText variant="body" color="muted" testID="backup-last">
        {preview.lastBackupAt === null
          ? strings.backup.neverBackedUp
          : strings.backup.lastBackup(formatDisplayDateTime(preview.lastBackupAt))}
      </AppText>

      <AppField
        label={strings.backup.passphraseLabel}
        value={passphrase}
        onChangeText={setPassphrase}
        helperText={strings.backup.passphraseHelp}
        autoCapitalize="none"
        editable={!busy}
        testID="backup-passphrase"
      />

      {phase !== null ? (
        <AppBanner tone="info" message={phaseLabel(phase) ?? ''} testID="backup-progress" />
      ) : null}

      {error !== null ? (
        <AppBanner tone="danger" message={userMessage(error)} testID="backup-error" />
      ) : null}

      {outcome !== null ? (
        <View style={styles.result} testID="backup-created">
          <AppBanner
            tone="success"
            title={strings.backup.created(outcome.fileName)}
            message={outcome.shared ? strings.backup.privacy : strings.backup.shareUnavailable}
            testID="backup-created-banner"
          />
        </View>
      ) : null}

      <AppButton
        label={strings.backup.create}
        onPress={() => {
          void start();
        }}
        loading={busy}
        disabled={busy}
        fullWidth
        testID="backup-create"
      />
      <AppButton
        label={strings.backup.restoreTitle}
        variant="secondary"
        onPress={() => router.push('/restore')}
        disabled={busy}
        fullWidth
        testID="backup-open-restore"
      />
      <AppText variant="caption" color="muted">
        {strings.backup.privacy}
      </AppText>
    </AppScreen>
  );
}

/** `DD/MM/YYYY` with the time, for the "last backup" line. Times are local, like the file name. */

const styles = StyleSheet.create({
  result: { gap: spacing.sm },
});
