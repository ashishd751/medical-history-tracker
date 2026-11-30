/**
 * The review card at the top of the scanned record (ADR-065).
 *
 * It holds the things a form field cannot: the original (pinned and zoomable), the persistent
 * banner, the two values the profile owns (`patientName`, `bloodType`), and the recognised text.
 * Rows whose value the gate rejected say so instead of rendering an empty field — blank beats wrong.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ExtractionResult } from '@/domain';
import { formatDisplayDate } from '@/lib/dates';
import {
  AppBanner,
  AppButton,
  AppCard,
  AppChip,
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

interface ReviewRowProps {
  readonly label: string;
  readonly value: string | null;
  readonly pending: boolean;
  readonly onConfirm: () => void;
  readonly testID: string;
}

function ReviewRow({ label, value, pending, onConfirm, testID }: ReviewRowProps) {
  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.rowText}>
        <AppText variant="caption" color="muted">
          {label}
        </AppText>
        <AppText variant="body" color={value ? 'default' : 'muted'}>
          {value ?? strings.scan.couldNotRead}
        </AppText>
      </View>
      {pending ? (
        <AppChip
          label={strings.scan.checkChip}
          tone="check"
          onPress={onConfirm}
          testID={`${testID}-check`}
        />
      ) : null}
    </View>
  );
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
        <ReviewRow
          label={strings.scan.patientLabel}
          value={extraction.patientName?.value ?? null}
          pending={has('patientName')}
          onConfirm={() => onConfirm(['patientName'])}
          testID="scan-row-patient"
        />
        <ReviewRow
          label={strings.recordForm.date}
          value={extraction.date ? formatDisplayDate(extraction.date.value) : null}
          pending={has('date')}
          onConfirm={() => onConfirm(['date'])}
          testID="scan-row-date"
        />
        <ReviewRow
          label={strings.recordForm.doctor}
          value={extraction.doctorName?.value ?? null}
          pending={has('doctorName')}
          onConfirm={() => onConfirm(['doctorName'])}
          testID="scan-row-doctor"
        />
        <ReviewRow
          label={strings.recordForm.facility}
          value={extraction.facility?.value ?? null}
          pending={has('facility')}
          onConfirm={() => onConfirm(['facility'])}
          testID="scan-row-facility"
        />
        <ReviewRow
          label={strings.onboarding.bloodType}
          value={extraction.bloodType ? bloodTypeLabel(extraction.bloodType.value) : null}
          pending={has('bloodType')}
          onConfirm={() => onConfirm(['bloodType'])}
          testID="scan-row-blood"
        />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowText: { flex: 1 },
});
