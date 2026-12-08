import { StyleSheet, View } from 'react-native';

import type { MedicationRow } from '@/data';
import { formatDisplayDate } from '@/lib/dates';
import {
  AppBadge,
  AppCard,
  AppSectionHeader,
  AppText,
  medicationStatusLabel,
  spacing,
  strings,
} from '@/ui';

import { UnreviewedTag } from './UnreviewedTag';

export interface MedicationListProps {
  medications: readonly MedicationRow[];
  /** Stamps `reviewed_at` on a row the user has now checked (D9). */
  onMarkReviewed?: (medicationId: string) => void;
}

/** Medications attached to a record, with the dose/frequency line the form collected. */
export function MedicationList({ medications, onMarkReviewed }: MedicationListProps) {
  if (medications.length === 0) return null;

  return (
    <View style={styles.root}>
      <AppSectionHeader title={strings.recordDetail.medications} />
      {medications.map((medication) => (
        <AppCard key={medication.id} variant="quiet">
          <AppText variant="label">{medication.name}</AppText>
          <AppText variant="caption" color="muted">
            {[medication.dose, medication.frequency, medication.duration]
              .filter((part) => part.length > 0)
              .join(' · ') || strings.common.none}
          </AppText>
          {medication.endOn ? (
            <AppText variant="caption" color="muted">
              {strings.recordForm.medicationUntil(formatDisplayDate(medication.endOn))}
            </AppText>
          ) : null}
          <AppBadge label={medicationStatusLabel(medication.status)} tone="neutral" />
          {medication.source === 'ocr' && medication.reviewedAt === null && onMarkReviewed ? (
            <UnreviewedTag
              onPress={() => onMarkReviewed(medication.id)}
              testID={`unchecked-medication-${medication.id}`}
            />
          ) : null}
        </AppCard>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
});
