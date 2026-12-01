import { type Control, Controller } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FACILITY_KINDS, RECORD_KINDS, type RecordKind } from '@/domain';
import {
  AppChip,
  AppChoiceGrid,
  AppDateField,
  AppField,
  AppTagInput,
  AppText,
  recordKindLabel,
  spacing,
  strings,
} from '@/ui';

import type { RecordFormValues } from '../recordFormSchema';

/** The header fields a scan can pre-fill and that live on this part of the form. */
export type BasicsCheckKey = 'date' | 'doctorName' | 'facility';

const KIND_OPTIONS = RECORD_KINDS.map((kind) => ({ value: kind, label: recordKindLabel(kind) }));

export interface RecordBasicsFieldsProps {
  control: Control<RecordFormValues>;
  kind: RecordKind;
  onChangeKind: (kind: RecordKind) => void;
  doctorSuggestions?: readonly string[] | undefined;
  /** Keys still marked Check; the chip clears on edit here or on a tap (ADR-065). */
  checks?: Partial<Record<BasicsCheckKey, boolean>>;
  onConfirmCheck?: (key: BasicsCheckKey) => void;
  /** Called when the user edits a field, so its chip can clear without waiting for a save. */
  onFieldEdited?: (key: BasicsCheckKey) => void;
}

/**
 * Date, type, title, symptoms, doctor and place.
 *
 * Facility only appears for doctor visits and procedures — the field is hidden for the other
 * kinds, and the form clears it so a value cannot hide behind an invisible input.
 */
export function RecordBasicsFields({
  control,
  kind,
  onChangeKind,
  doctorSuggestions,
  checks,
  onConfirmCheck,
  onFieldEdited,
}: RecordBasicsFieldsProps) {
  const check = (key: BasicsCheckKey) =>
    checks?.[key] && onConfirmCheck ? (
      <AppChip
        label={strings.scan.checkChip}
        tone="check"
        onPress={() => onConfirmCheck(key)}
        testID={`check-${key}`}
      />
    ) : null;

  return (
    <View style={styles.root}>
      <Controller
        control={control}
        name="date"
        render={({ field, fieldState }) => (
          <View style={styles.fieldAndCheck}>
            <AppDateField
              label={strings.recordForm.date}
              value={field.value}
              onChange={(value) => {
                field.onChange(value);
                onFieldEdited?.('date');
              }}
              testID="form-date"
            />
            {check('date') ? <View style={styles.chipRow}>{check('date')}</View> : null}
            {fieldState.error ? (
              <AppText variant="caption" color="danger">
                {fieldState.error.message}
              </AppText>
            ) : null}
          </View>
        )}
      />

      <View>
        <AppText variant="caption" color="muted">
          {strings.recordForm.kind}
        </AppText>
        <AppChoiceGrid
          options={KIND_OPTIONS}
          selected={kind}
          onSelect={onChangeKind}
          columns={3}
          testIDPrefix="form-kind"
        />
      </View>

      <Controller
        control={control}
        name="title"
        render={({ field, fieldState }) => (
          <AppField
            label={strings.recordForm.titleLabel}
            value={field.value}
            onChangeText={field.onChange}
            placeholder={strings.recordForm.titlePlaceholder}
            error={fieldState.error !== undefined}
            helperText={fieldState.error ? strings.recordForm.invalid : undefined}
            testID="form-title"
          />
        )}
      />

      <Controller
        control={control}
        name="symptoms"
        render={({ field }) => (
          <AppTagInput
            label={strings.recordForm.symptoms}
            values={field.value}
            onChange={field.onChange}
            placeholder={strings.recordForm.symptomsPlaceholder}
            testID="form-symptoms"
          />
        )}
      />

      <Controller
        control={control}
        name="doctorName"
        render={({ field }) => (
          <View style={styles.fieldAndCheck}>
            <AppField
              label={strings.recordForm.doctor}
              value={field.value}
              onChangeText={(value) => {
                field.onChange(value);
                onFieldEdited?.('doctorName');
              }}
              placeholder={strings.recordForm.doctorPlaceholder}
              helperText={doctorSuggestions?.join(' · ')}
              testID="form-doctor"
            />
            {check('doctorName') ? <View style={styles.chipRow}>{check('doctorName')}</View> : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="specialty"
        render={({ field }) => (
          <AppField
            label={strings.recordForm.specialty}
            value={field.value}
            onChangeText={field.onChange}
            testID="form-specialty"
          />
        )}
      />

      {FACILITY_KINDS.includes(kind) ? (
        <Controller
          control={control}
          name="facility"
          render={({ field }) => (
            <View style={styles.fieldAndCheck}>
              <AppField
                label={strings.recordForm.facility}
                value={field.value}
                onChangeText={(value) => {
                  field.onChange(value);
                  onFieldEdited?.('facility');
                }}
                testID="form-facility"
              />
              {check('facility') ? <View style={styles.chipRow}>{check('facility')}</View> : null}
            </View>
          )}
        />
      ) : null}

      <Controller
        control={control}
        name="condition"
        render={({ field }) => (
          <AppField
            label={strings.recordForm.condition}
            value={field.value}
            onChangeText={field.onChange}
            testID="form-condition"
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  // Full width for the field; only the chip shrinks to its own size. Stretching the wrapper's
  // children to `flex-start` collapsed Paper's text fields into tall, empty boxes (device QA).
  fieldAndCheck: { gap: spacing.xs },
  chipRow: { alignItems: 'flex-start' },
});
