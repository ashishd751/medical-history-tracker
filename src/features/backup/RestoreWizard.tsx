/**
 * The restore wizard (FR-12).
 *
 * Content only — no screen frame — so the Backup route and the Onboarding step can each host it.
 *
 * The order is deliberate: pick → **inspect** (validate, verify every hash) → preview → choose
 * Replace or Merge → confirm → progress → result. Nothing on the phone is touched until the confirm,
 * and a failure at any stage returns the user to the step they were on with the old data intact.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { looksLikeBackupFileName } from '@/domain';
import { formatDisplayDateTime } from '@/lib/dates';
import { type AppError, appError, userMessage } from '@/lib/errors';
import { useSession } from '@/lib/session';
import type { DocumentPicker } from '@/platform';
import {
  AppBanner,
  AppButton,
  AppCard,
  AppDialog,
  AppFactGrid,
  AppField,
  AppText,
  spacing,
  strings,
} from '@/ui';

import { createRestoreServiceDeps } from './backupDeps';
import { applyRestore } from './restoreApply';
import {
  discardRestore,
  inspectBackup,
  type InspectedBackup,
  type RestoreMode,
  type RestoreOutcome,
  type RestorePhase,
} from './restoreService';

export interface RestoreWizardProps {
  readonly picker: DocumentPicker;
  /** `replace` hides the choice: onboarding has nothing worth keeping. */
  readonly onlyReplace?: boolean;
  readonly onRestored?: (outcome: RestoreOutcome) => void;
  /** Called by the Close button on the result summary. Defaults to `onCancel`. */
  readonly onClose?: () => void;
  readonly onCancel?: () => void;
}

type Step = 'idle' | 'inspecting' | 'preview' | 'working' | 'done';

function phaseLabel(phase: RestorePhase | null): string {
  switch (phase) {
    case 'reading':
      return strings.backup.phases.reading;
    case 'verifying':
      return strings.backup.phases.verifying;
    case 'writing':
      return strings.backup.phases.writing;
    default:
      return strings.backup.phases.sweeping;
  }
}

export function RestoreWizard({
  picker,
  onlyReplace = false,
  onRestored,
  onClose,
  onCancel,
}: RestoreWizardProps) {
  const { refresh } = useSession();
  const deps = useMemo(() => createRestoreServiceDeps(), []);
  const [step, setStep] = useState<Step>('idle');
  const [inspected, setInspected] = useState<InspectedBackup | null>(null);
  const [phase, setPhase] = useState<RestorePhase | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [outcome, setOutcome] = useState<RestoreOutcome | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirming, setConfirming] = useState(false);

  const busy = step === 'inspecting' || step === 'working';

  async function choose() {
    setError(null);
    const picked = await picker.pickArchive();
    if (picked.status === 'cancelled') return;
    const file = picked.status === 'picked' ? picked.files[0] : undefined;
    if (!file) {
      setError(appError('IMPORT_INVALID', picked.status === 'failed' ? picked.detail : 'No file'));
      return;
    }
    if (!looksLikeBackupFileName(file.name)) {
      setError(appError('IMPORT_INVALID', `Not a zip archive: ${file.name}`));
      return;
    }

    setStep('inspecting');
    const result = await inspectBackup(
      { ...deps, onProgress: setPhase },
      { archiveUri: file.uri, passphrase: passphrase.trim() === '' ? undefined : passphrase },
    );
    setPhase(null);
    if (!result.ok) {
      setStep('idle');
      setError(result.error);
      return;
    }
    setInspected(result.value);
    setStep('preview');
  }

  async function apply(mode: RestoreMode) {
    if (!inspected) return;
    setConfirming(false);
    setError(null);
    setStep('working');
    const result = await applyRestore({ ...deps, onProgress: setPhase }, inspected, mode);
    setPhase(null);
    if (!result.ok) {
      setStep('preview');
      setError(result.error);
      return;
    }
    setInspected(null);
    setOutcome(result.value);
    setStep('done');
    // Home, Records and Profile re-read the database and the session snapshot (ADR-056).
    refresh();
    onRestored?.(result.value);
  }

  function cancel() {
    if (inspected) void discardRestore(deps, inspected.stagingRelPath);
    setInspected(null);
    setStep('idle');
    setOutcome(null);
    setError(null);
    onCancel?.();
  }

  const facts = inspected
    ? [
        { label: strings.backup.peopleLabel, value: String(inspected.summary.people) },
        { label: strings.backup.recordsLabel, value: String(inspected.summary.records) },
        { label: strings.backup.attachmentsLabel, value: String(inspected.summary.attachments) },
        {
          label: strings.backup.sizeLabel,
          value: strings.backup.sizeBytes(inspected.summary.totalBytes),
        },
        {
          label: strings.backup.previewCreated,
          value: formatDisplayDateTime(inspected.manifest.createdAt),
        },
        { label: strings.backup.previewVersion, value: inspected.manifest.appVersion },
      ]
    : [];

  return (
    <View style={styles.container} testID="restore-wizard">
      {step === 'idle' || step === 'inspecting' ? (
        <>
          <AppText variant="body" color="muted">
            {strings.backup.restoreIntro}
          </AppText>
          {error !== null ? (
            <AppBanner tone="danger" message={userMessage(error)} testID="restore-error" />
          ) : null}
          <AppField
            label={strings.backup.passphraseLabel}
            value={passphrase}
            onChangeText={setPassphrase}
            helperText={strings.backup.passphraseHelp}
            autoCapitalize="none"
            editable={!busy}
            testID="restore-passphrase"
          />
          {step === 'inspecting' ? (
            <AppBanner tone="info" message={phaseLabel(phase)} testID="restore-progress" />
          ) : null}
          <AppButton
            label={strings.backup.chooseFile}
            onPress={() => {
              void choose();
            }}
            loading={busy}
            disabled={busy}
            fullWidth
            testID="restore-choose"
          />
        </>
      ) : null}

      {step === 'preview' && inspected !== null ? (
        <>
          <AppCard testID="restore-preview">
            <AppText variant="caption" color="muted">
              {strings.backup.previewTitle}
            </AppText>
            <AppFactGrid facts={facts} columns={2} />
          </AppCard>

          {inspected.olderSchema ? (
            <AppBanner tone="info" message={strings.backup.previewOlderSchema} />
          ) : null}
          {inspected.missingFiles > 0 ? (
            <AppBanner
              tone="warning"
              message={strings.backup.missingFiles(inspected.missingFiles)}
            />
          ) : null}
          {error !== null ? (
            <AppBanner tone="danger" message={userMessage(error)} testID="restore-error" />
          ) : null}

          {onlyReplace ? (
            <AppBanner tone="warning" message={strings.backup.replaceHint} />
          ) : (
            <AppText variant="body" color="muted">
              {strings.backup.modeTitle}
            </AppText>
          )}

          {onlyReplace ? null : (
            <>
              <AppButton
                label={strings.backup.merge}
                variant="secondary"
                onPress={() => {
                  void apply('merge');
                }}
                fullWidth
                testID="restore-merge"
              />
              <AppText variant="caption" color="muted">
                {strings.backup.mergeHint}
              </AppText>
            </>
          )}
          <AppButton
            label={strings.backup.replace}
            variant={onlyReplace ? 'primary' : 'danger'}
            onPress={() => setConfirming(true)}
            fullWidth
            testID="restore-replace"
          />
          <AppButton
            label={strings.common.cancel}
            variant="quiet"
            onPress={cancel}
            fullWidth
            testID="restore-cancel"
          />
        </>
      ) : null}

      {step === 'working' ? (
        <AppBanner tone="info" message={phaseLabel(phase)} testID="restore-working" />
      ) : null}

      {step === 'done' && outcome !== null ? (
        <>
          <AppBanner
            tone="success"
            title={strings.backup.doneTitle}
            message={strings.backup.doneRecords(outcome.records, outcome.filesWritten)}
            testID="restore-done"
          />
          {outcome.mode === 'merge' ? (
            <AppText variant="body" color="muted">
              {strings.backup.mergeSummary(outcome.addedRows, outcome.skippedRows)}
            </AppText>
          ) : null}
          <AppButton
            label={strings.common.close}
            onPress={() => (onClose ?? cancel)()}
            fullWidth
            testID="restore-close"
          />
        </>
      ) : null}

      <AppDialog
        visible={confirming}
        title={strings.backup.replaceConfirmTitle}
        message={strings.backup.replaceConfirmBody}
        confirmLabel={strings.backup.replace}
        cancelLabel={strings.common.cancel}
        destructive
        onConfirm={() => {
          void apply('replace');
        }}
        onCancel={() => setConfirming(false)}
        testID="restore-confirm"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
});
