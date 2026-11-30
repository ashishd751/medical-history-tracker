import { StyleSheet, View } from 'react-native';

import { spacing } from '../tokens';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';

export interface AppReminderCardProps {
  readonly title: string;
  readonly message: string;
  readonly actionLabel: string;
  readonly onAction: () => void;
  readonly dismissLabel: string;
  readonly onDismiss: () => void;
  readonly testID?: string;
}

/**
 * A quiet card that asks for one maintenance action (Phase 5's backup reminder).
 *
 * In-app only: there are no OS notifications in this app, so a reminder is a card with a button and
 * a "later" that hides it for the session. Presentational — the caller decides whether to show it.
 */
export function AppReminderCard({
  title,
  message,
  actionLabel,
  onAction,
  dismissLabel,
  onDismiss,
  testID,
}: AppReminderCardProps) {
  return (
    <AppCard variant="quiet" testID={testID}>
      <View style={styles.body}>
        <AppText variant="subtitle">{title}</AppText>
        <AppText variant="body" color="muted">
          {message}
        </AppText>
        <View style={styles.actions}>
          <AppButton
            label={actionLabel}
            onPress={onAction}
            testID={testID ? `${testID}-action` : undefined}
          />
          <AppButton
            label={dismissLabel}
            variant="quiet"
            onPress={onDismiss}
            testID={testID ? `${testID}-dismiss` : undefined}
          />
        </View>
      </View>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
