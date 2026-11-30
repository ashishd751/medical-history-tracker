import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ExtractionKind } from '@/domain';
import { AppButton, AppCard, AppChoiceGrid, AppText, spacing, strings } from '@/ui';

import type { ScanSource } from './scan/scanService';

type KindChoice = 'auto' | ExtractionKind;

const KIND_OPTIONS: readonly { readonly value: KindChoice; readonly label: string }[] = [
  { value: 'auto', label: strings.scan.kindAuto },
  { value: 'lab_report', label: strings.scan.kindLab },
  { value: 'prescription', label: strings.scan.kindPrescription },
  { value: 'other', label: strings.scan.kindOther },
];

export interface AddSheetContentProps {
  onManual: () => void;
  onUpload: (request: { source: ScanSource; kind: ExtractionKind | null }) => void;
}

/**
 * The two ways to add a record.
 *
 * Uploading asks what the document is *before* the picker, so the parsers read it as the right kind
 * — but "Not sure" is the default and sends `null`, which lets the classifier decide. The chosen
 * source only picks which system picker opens; the scan screen does the reading (ADR-064).
 */
export function AddSheetContent({ onManual, onUpload }: AddSheetContentProps) {
  const [kind, setKind] = useState<KindChoice>('auto');
  const chosen = kind === 'auto' ? null : kind;

  return (
    <View style={styles.root}>
      <AppCard accessibilityLabel={strings.addSheet.uploadTitle}>
        <AppText variant="label">{strings.addSheet.uploadTitle}</AppText>
        <AppText variant="caption" color="muted">
          {strings.addSheet.uploadHint}
        </AppText>

        <AppText variant="caption" color="muted">
          {strings.scan.kindTitle}
        </AppText>
        <AppChoiceGrid
          options={KIND_OPTIONS}
          selected={kind}
          onSelect={setKind}
          columns={2}
          testIDPrefix="scan-kind"
        />

        <AppButton
          label={strings.attachments.addPhoto}
          onPress={() => onUpload({ source: 'library', kind: chosen })}
          fullWidth
          testID="add-upload-photo"
        />
        <AppButton
          label={strings.attachments.addFile}
          variant="secondary"
          onPress={() => onUpload({ source: 'files', kind: chosen })}
          fullWidth
          testID="add-upload-file"
        />
      </AppCard>

      <AppCard accessibilityLabel={strings.addSheet.manualTitle}>
        <AppText variant="label">{strings.addSheet.manualTitle}</AppText>
        <AppText variant="caption" color="muted">
          {strings.addSheet.manualHint}
        </AppText>
        <AppButton
          label={strings.addSheet.manualTitle}
          onPress={onManual}
          fullWidth
          testID="add-manual"
        />
      </AppCard>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
});
