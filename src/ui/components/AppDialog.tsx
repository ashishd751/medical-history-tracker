import { Dialog, Portal } from 'react-native-paper';

import { useAppTheme } from '../ThemeProvider';
import { radius } from '../tokens';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

export interface AppDialogProps {
  visible: boolean;
  title: string;
  message?: string | undefined;
  confirmLabel: string;
  cancelLabel?: string;
  /** Renders the confirm action in the danger colour. */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /**
   * What a dismissal outside the buttons means: the scrim, Android's back button, the accessibility
   * escape. Defaults to `onCancel`, which is what every destructive confirmation wants — walking
   * away from "Delete this?" is the same as answering no.
   *
   * A caller whose cancel button means *something* (rather than nothing) must pass this explicitly,
   * or a scrim tap silently becomes that action. The scan save gate needs exactly that distinction:
   * "Save anyway" is its cancel button, and a dismissal must save nothing.
   */
  onDismiss?: () => void;
  testID?: string;
}

/**
 * Confirmation dialog. Used for destructive actions and the unsaved-changes guard; there are
 * no OS-level alerts in this app, and this keeps the wording and layout identical on both
 * platforms.
 */
export function AppDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
  onCancel,
  onDismiss,
  testID,
}: AppDialogProps) {
  const { colors } = useAppTheme();

  return (
    <Portal>
      <Dialog
        visible={visible}
        onDismiss={onDismiss ?? onCancel}
        testID={testID}
        // Paper sets a Material 3 dialog's radius to 7 × theme.roundness. Our roundness token is the
        // 12 pt card radius, so the default would balloon to 84 pt and the title/actions would sit
        // against the curve. Pin the dialog to the card radius instead.
        style={{ backgroundColor: colors.surface, borderRadius: radius.card }}
      >
        <Dialog.Title>
          <AppText variant="subtitle" accessibilityRole="header">
            {title}
          </AppText>
        </Dialog.Title>
        {message ? (
          <Dialog.Content>
            <AppText variant="body" color="muted">
              {message}
            </AppText>
          </Dialog.Content>
        ) : null}
        <Dialog.Actions style={{ gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {cancelLabel ? (
            <AppButton label={cancelLabel} variant="quiet" onPress={onCancel} />
          ) : null}
          <AppButton
            label={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            onPress={onConfirm}
          />
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
