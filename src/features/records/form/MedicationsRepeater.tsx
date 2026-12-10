import { type Control, Controller, useFieldArray, useFormState } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import {
  AppButton,
  AppCard,
  AppChip,
  AppDateField,
  AppField,
  AppText,
  spacing,
  strings,
} from '@/ui';

import type { RecordFormValues } from '../recordFormSchema';

export interface MedicationsRepeaterProps {
  control: Control<RecordFormValues>;
  /** Whether a scanned row still needs a human look; tapping the chip confirms the row. */
  checks?: (index: number) => boolean;
  onConfirmCheck?: (index: number) => void;
  /** Called when the user edits a row, so its chip clears without waiting for a save. */
  onRowEdited?: (index: number) => void;
  /** Replaces the name with a chosen candidate (ADR-076); the caller also confirms the row. */
  onPickName?: (index: number, name: string) => void;
}

/** Add/remove rows of medication. Blank names are dropped by the repository on save. */
export function MedicationsRepeater({
  control,
  checks,
  onConfirmCheck,
  onRowEdited,
  onPickName,
}: MedicationsRepeaterProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'medications' });
  const { errors } = useFormState({ control });

  const edited = (index: number, change: (value: string) => void) => (value: string) => {
    change(value);
    onRowEdited?.(index);
  };

  /** A testID that survives spaces and capitals in a drug name. */
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  return (
    <View style={styles.root}>
      <AppText variant="subtitle" accessibilityRole="header">
        {strings.recordForm.medications}
      </AppText>

      {fields.map((field, index) => (
        <AppCard key={field.id} variant="quiet">
          {checks?.(index) ? (
            <View style={styles.chipRow}>
              <AppChip
                label={strings.scan.checkChip}
                tone="check"
                onPress={() => onConfirmCheck?.(index)}
                testID={`check-medication-${index}`}
              />
            </View>
          ) : null}
          <Controller
            control={control}
            name={`medications.${index}.name`}
            render={({ field: input }) => (
              <AppField
                label={strings.recordForm.medicationName}
                value={input.value}
                onChangeText={edited(index, input.onChange)}
                testID={`medication-name-${index}`}
              />
            )}
          />
          {/*
            What the formulary offered (ADR-076). A confident correction already replaced the name,
            so "As read" is the way back to the literal token; a doubtful one left the token in place,
            so the candidates are the way forward. Either way the tap is a confirmation, and it clears
            the row's Check chip.
          */}
          {(field.nameCandidates?.length ?? 0) > 0 || field.readAs ? (
            <View style={styles.candidates} testID={`candidates-${index}`}>
              <AppText variant="caption" color="muted">
                {strings.recordForm.candidateHint}
              </AppText>
              <View style={styles.chipRow}>
                {(field.nameCandidates ?? []).map((candidate) => (
                  <AppChip
                    key={candidate}
                    label={candidate}
                    onPress={() => onPickName?.(index, candidate)}
                    testID={`candidate-${index}-${slug(candidate)}`}
                  />
                ))}
                {field.readAs ? (
                  <AppChip
                    label={strings.recordForm.readAs(field.readAs)}
                    onPress={() => onPickName?.(index, field.readAs ?? '')}
                    testID={`as-read-${index}`}
                  />
                ) : null}
              </View>
            </View>
          ) : null}
          <View style={styles.row}>
            <View style={styles.half}>
              <Controller
                control={control}
                name={`medications.${index}.dose`}
                render={({ field: input }) => (
                  <AppField
                    label={strings.recordForm.dose}
                    value={input.value}
                    onChangeText={edited(index, input.onChange)}
                    testID={`medication-dose-${index}`}
                  />
                )}
              />
            </View>
            <View style={styles.half}>
              <Controller
                control={control}
                name={`medications.${index}.frequency`}
                render={({ field: input }) => (
                  <AppField
                    label={strings.recordForm.frequency}
                    value={input.value}
                    onChangeText={edited(index, input.onChange)}
                    testID={`medication-frequency-${index}`}
                  />
                )}
              />
            </View>
          </View>
          <Controller
            control={control}
            name={`medications.${index}.duration`}
            render={({ field: input }) => (
              <AppField
                label={strings.recordForm.duration}
                value={input.value}
                onChangeText={edited(index, input.onChange)}
                testID={`medication-duration-${index}`}
              />
            )}
          />
          {/* Optional end date (P7): the day the course stops, DD/MM/YYYY like every other date. */}
          <Controller
            control={control}
            name={`medications.${index}.endOn`}
            render={({ field: input }) => (
              <AppDateField
                label={strings.recordForm.endDate}
                value={input.value}
                onChange={(isoDate) => {
                  input.onChange(isoDate);
                  onRowEdited?.(index);
                }}
                testID={`medication-end-${index}`}
              />
            )}
          />
          {errors.medications?.[index]?.endOn?.message ? (
            <AppText variant="caption" color="danger">
              {errors.medications[index]?.endOn?.message}
            </AppText>
          ) : null}
          <AppButton
            label={strings.common.remove}
            variant="quiet"
            onPress={() => remove(index)}
            testID={`remove-medication-${index}`}
          />
        </AppCard>
      ))}

      <AppButton
        label={strings.recordForm.addMedication}
        variant="secondary"
        onPress={() => append({ name: '', dose: '', frequency: '', duration: '', endOn: '' })}
        testID="add-medication"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  chipRow: { alignItems: 'flex-start', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  candidates: { gap: spacing.xs },
});
