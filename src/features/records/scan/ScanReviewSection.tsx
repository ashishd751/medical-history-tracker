/**
 * The review card at the top of the scanned record (ADR-065).
 *
 * It holds the things a form field cannot: the original (pinned and zoomable), the persistent
 * banner, the two values the profile owns (`patientName`, `bloodType`), and the recognised text.
 * Rows whose value the gate rejected say so instead of rendering an empty field — blank beats wrong.
 */
import type { ReactNode } from 'react';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ExtractionResult } from '@/domain';
import { formatDisplayDate } from '@/lib/dates';
import {
  AppBanner,
  AppButton,
  AppCard,
  AppChip,
  type AppFact,
  AppFactGrid,
  AppSheet,
  AppText,
  AppZoomableImage,
  bloodTypeLabel,
  spacing,
  strings,
} from '@/ui';

export interface ScanReviewSectionProps {
  readonly extraction: ExtractionResult;
  readonly previewUri: string | null;
  /** Keys from `pendingCheckKeys` that are still unconfirmed. */
  readonly pending: readonly string[];
  readonly onConfirm: (keys: readonly string[]) => void;
}

export function ScanReviewSection({
  extraction,
  previewUri,
  pending,
  onConfirm,
}: ScanReviewSectionProps) {
  const [originalOpen, setOriginalOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const has = (key: string) => pending.includes(key);

  /** The amber chip for a header fact, or nothing when the engine was sure of it. */
  const checkChip = (key: string, testID: string): ReactNode =>
    has(key) ? (
      <AppChip
        label={strings.scan.checkChip}
        tone="check"
        onPress={() => onConfirm([key])}
        testID={`${testID}-check`}
      />
    ) : null;

  /**
   * The five general facts, as label-over-value tiles.
   *
   * They used to be five full-width rows of label-over-value, which read as one narrow column and
   * left the right half of the card empty. `AppFactGrid` is the app's existing answer to that (the
   * Profile page and Home use it): equal shares of the row, two columns on a phone and one at very
   * large text, with the Check chip as the tile's accessory (ADR-068).
   */
  const facts: AppFact[] = [
    {
      label: strings.scan.patientLabel,
      value: extraction.patientName?.value ?? strings.scan.couldNotRead,
      accessory: checkChip('patientName', 'scan-row-patient'),
      testID: 'scan-row-patient',
    },
    {
      label: strings.recordForm.date,
      value: extraction.date ? formatDisplayDate(extraction.date.value) : strings.scan.couldNotRead,
      accessory: checkChip('date', 'scan-row-date'),
      testID: 'scan-row-date',
    },
    {
      label: strings.recordForm.doctor,
      value: extraction.doctorName?.value ?? strings.scan.couldNotRead,
      accessory: checkChip('doctorName', 'scan-row-doctor'),
      testID: 'scan-row-doctor',
    },
    {
      label: strings.recordForm.facility,
      value: extraction.facility?.value ?? strings.scan.couldNotRead,
      accessory: checkChip('facility', 'scan-row-facility'),
      testID: 'scan-row-facility',
    },
    {
      label: strings.onboarding.bloodType,
      value: extraction.bloodType
        ? bloodTypeLabel(extraction.bloodType.value)
        : strings.scan.couldNotRead,
      accessory: checkChip('bloodType', 'scan-row-blood'),
      testID: 'scan-row-blood',
    },
  ];

  return (
    <View style={styles.root} testID="scan-review">
      {previewUri ? (
        <AppCard testID="scan-preview">
          <View style={styles.preview}>
            <AppZoomableImage
              uri={previewUri}
              accessibilityLabel={strings.scan.viewOriginal}
              testID="scan-preview-image"
            />
          </View>
          <AppButton
            label={strings.scan.viewOriginal}
            variant="quiet"
            onPress={() => setOriginalOpen(true)}
            testID="scan-view-original"
          />
        </AppCard>
      ) : null}

      <AppBanner tone="warning" message={strings.scan.banner} testID="scan-banner" />

      <AppCard variant="quiet" testID="scan-read">
        <AppFactGrid facts={facts} columns={2} />
      </AppCard>

      <AppButton
        label={textOpen ? strings.scan.hideRecognisedText : strings.scan.recognisedText}
        variant="quiet"
        onPress={() => setTextOpen((open) => !open)}
        testID="scan-toggle-text"
      />
      {textOpen ? (
        <AppCard variant="quiet" testID="scan-text">
          <AppText variant="caption" color="muted">
            {extraction.text}
          </AppText>
        </AppCard>
      ) : null}

      <AppSheet
        visible={originalOpen}
        onDismiss={() => setOriginalOpen(false)}
        title={strings.scan.viewOriginal}
        testID="scan-original-sheet"
      >
        <View style={styles.original}>
          {previewUri ? <AppZoomableImage uri={previewUri} testID="scan-original-image" /> : null}
        </View>
      </AppSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  // A fixed height gives the pinch-zoom canvas something to fill; the sheet gives it much more.
  preview: { height: 200, backgroundColor: '#FFFFFF', borderRadius: 8, overflow: 'hidden' },
  original: { height: 420, backgroundColor: '#FFFFFF', borderRadius: 8, overflow: 'hidden' },
});
