import { StyleSheet, View } from 'react-native';

import { AppChip, spacing, strings } from '@/ui';

export interface UnreviewedTagProps {
  /** Marks the row as checked; the caller does the write and then re-reads the record. */
  onPress: () => void;
  testID: string;
}

/**
 * "Read from a scan, not checked" (D9, ADR-077).
 *
 * Small and quiet on purpose: it is a footnote on a value, not a warning. It is shown only for a row
 * that came from a scan and that nobody has confirmed — either the chip was never cleared, or the
 * scan was saved with "Save anyway" — and tapping it is the user saying "I have now looked at this".
 */
export function UnreviewedTag({ onPress, testID }: UnreviewedTagProps) {
  return (
    <View style={styles.tag}>
      <AppChip label={strings.recordDetail.notChecked} onPress={onPress} testID={testID} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Wraps under the value rather than pushing it, and never grows to a full-width button.
  tag: { alignSelf: 'flex-start', marginTop: spacing.xs },
});
