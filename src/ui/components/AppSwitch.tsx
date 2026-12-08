import { StyleSheet, View } from 'react-native';
import { Switch } from 'react-native-paper';

import { useAppTheme } from '../ThemeProvider';
import { minTouchTarget, spacing } from '../tokens';
import { AppText } from './AppText';

export interface AppSwitchProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  /** One line under the label, for what the switch actually does. */
  hint?: string;
  disabled?: boolean;
  testID?: string;
}

/**
 * A labelled on/off control, with the label as part of the tap target.
 *
 * Paper's `Switch` alone is a 40 dp track with no text a thumb can aim at, and the label is what
 * makes the meaning clear to a screen reader ("Handwritten, switch, on"). Everything outside `src/ui`
 * consumes this rather than `react-native-paper` (AGENTS.md).
 */
export function AppSwitch({
  label,
  value,
  onValueChange,
  hint,
  disabled = false,
  testID,
}: AppSwitchProps) {
  const { colors } = useAppTheme();

  return (
    <View style={styles.root}>
      <View style={styles.text}>
        <AppText variant="label">{label}</AppText>
        {hint ? (
          <AppText variant="caption" color="muted">
            {hint}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        testID={testID}
        accessibilityLabel={label}
        accessibilityRole="switch"
        accessibilityState={{ checked: value, disabled }}
        color={colors.primary}
        style={styles.switch}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: minTouchTarget,
  },
  text: { flex: 1, gap: 2 },
  // The track is small; this keeps the row tall enough for a thumb without stretching the control.
  switch: { minHeight: minTouchTarget },
});
