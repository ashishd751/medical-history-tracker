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
  AppSwitch,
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
  /** True when the page is treated as handwritten right now (detector or the user's switch). */
  readonly handwriting: boolean;
  /** True once the user has tapped "I've checked everything"; the strong banner never returns. */
  readonly handwritingAcknowledged: boolean;
  readonly onToggleHandwriting: (value: boolean) => void;
  readonly onAcknowledgeHandwriting: () => void;
}

/** The strong warning's words, which differ for a prescription and a lab report (HW-4). */
function handwritingWarning(kind: ExtractionResult['kind']): { title: string; body: string } {
  if (kind === 'prescription') {
    return {
      title: strings.scan.handwritingTitlePrescription,
      body: strings.scan.handwritingBodyPrescription,
    };
  }
  if (kind === 'lab_report') {
    return {
      title: strings.scan.handwritingTitleReport,
      body: strings.scan.handwritingBodyReport,
    };
  }
  return { title: strings.scan.handwritingTitleReport, body: strings.scan.handwritingBodyOther };
}

export function ScanReviewSection({
  extraction,
  previewUri,
  pending,
  onConfirm,
  handwriting,
  handwritingAcknowledged,
  onToggleHandwriting,
  onAcknowledgeHandwriting,
}: ScanReviewSectionProps) {
  const [originalOpen, setOriginalOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const has = (key: string) => pending.includes(key);
  const warning = handwritingWarning(extraction.kind);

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

  /**
   * Vitals the document printed, in the same tiles and with the same chips as the general facts
   * (ADR-070). Storage units (kg, cm, mmHg, bpm) are shown as-is: the form converts to the user's
   * display units, and a review card that silently changed units would be a second place to get it
   * wrong.
   */
  const vitals = extraction.vitals;
  const vitalFacts: AppFact[] = [];
  if (vitals) {
    if (vitals.weightKg) {
      vitalFacts.push({
        label: `${strings.onboarding.weight} (${strings.units.kg})`,
        value: String(vitals.weightKg.value),
        accessory: checkChip('vital.weight', 'scan-vital-weight'),
        testID: 'scan-vital-weight',
      });
    }
    if (vitals.heightCm) {
      vitalFacts.push({
        label: `${strings.onboarding.height} (${strings.units.cm})`,
        value: String(vitals.heightCm.value),
        accessory: checkChip('vital.height', 'scan-vital-height'),
        testID: 'scan-vital-height',
      });
    }
    if (vitals.systolic && vitals.diastolic) {
      vitalFacts.push({
        label: `${strings.labels.measurement.bp} (${strings.units.mmHg})`,
        value: `${vitals.systolic.value}/${vitals.diastolic.value}`,
        accessory: checkChip('vital.systolic', 'scan-vital-bp'),
        testID: 'scan-vital-bp',
      });
    }
    if (vitals.pulse) {
      vitalFacts.push({
        label: `${strings.onboarding.pulse} (${strings.units.bpm})`,
        value: String(vitals.pulse.value),
        accessory: checkChip('vital.pulse', 'scan-vital-pulse'),
        testID: 'scan-vital-pulse',
      });
    }
  }

  return (
    <View style={styles.root} testID="scan-review">
      {/*
        The strong handwriting warning (HW-4). It sits above everything, including the general
        banner, and has no dismiss affordance: the user leaves it by tapping "I've checked
        everything", which is a claim about the page, not a way to make the warning go away (ADR-074).
      */}
      {handwriting && !handwritingAcknowledged ? (
        <AppBanner
          tone="danger"
          title={warning.title}
          message={warning.body}
          testID="scan-handwriting-banner"
          actions={
            <>
              {previewUri ? (
                <AppButton
                  label={strings.scan.viewOriginal}
                  variant="secondary"
                  onPress={() => setOriginalOpen(true)}
                  testID="scan-handwriting-view-original"
                />
              ) : null}
              <AppButton
                label={strings.scan.handwritingAcknowledge}
                onPress={onAcknowledgeHandwriting}
                testID="scan-handwriting-acknowledge"
              />
            </>
          }
        />
      ) : null}

      <View style={styles.toggle} testID="scan-handwriting-row">
        <AppSwitch
          label={strings.scan.handwritingToggle}
          hint={
            handwriting
              ? strings.scan.handwritingToggleHintOn
              : strings.scan.handwritingToggleHintOff
          }
          value={handwriting}
          onValueChange={onToggleHandwriting}
          testID="scan-handwriting-toggle"
        />
      </View>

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

      {vitalFacts.length > 0 ? (
        <AppCard variant="quiet" testID="scan-vitals">
          <AppFactGrid facts={vitalFacts} columns={2} />
        </AppCard>
      ) : null}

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
  // The switch keeps its own row so the label and its hint wrap rather than squeezing the track.
  toggle: { paddingHorizontal: spacing.xs },
  // A fixed height gives the pinch-zoom canvas something to fill; the sheet gives it much more.
  preview: { height: 200, backgroundColor: '#FFFFFF', borderRadius: 8, overflow: 'hidden' },
  original: { height: 420, backgroundColor: '#FFFFFF', borderRadius: 8, overflow: 'hidden' },
});
