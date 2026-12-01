import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppThemeProvider } from '../index';
import { AppDialog } from './AppDialog';

async function renderDialog(props: Partial<Parameters<typeof AppDialog>[0]> = {}) {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  // RNTL 14's `render` is async: awaiting it flushes the mount, which is what publishes `screen`.
  await render(
    <AppThemeProvider scheme="light">
      <AppDialog
        visible
        title="Synthetic question"
        message="Synthetic body"
        confirmLabel="Yes"
        cancelLabel="No"
        onConfirm={onConfirm}
        onCancel={onCancel}
        testID="synthetic-dialog"
        {...props}
      />
    </AppThemeProvider>,
  );
  return { onConfirm, onCancel };
}

/**
 * Paper renders the scrim as a pressable behind the dialog surface, and routes both it and the
 * Android back button through the same `onDismiss`. Pressing it is therefore the closest a test can
 * get to "the user tapped outside" — and it is the path that must never fire a cancel handler that
 * actually does something irreversible.
 */
async function pressScrim() {
  await fireEvent.press(screen.getByTestId('synthetic-dialog-backdrop'));
}

describe('AppDialog dismissal', () => {
  it('treats a tap outside as cancel by default, so existing callers keep their behaviour', async () => {
    const { onConfirm, onCancel } = await renderDialog();

    await pressScrim();

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('uses an explicit onDismiss instead, when the cancel button is not "nothing happened"', async () => {
    const onDismiss = jest.fn();
    const { onConfirm, onCancel } = await renderDialog({ onDismiss });

    await pressScrim();

    expect(onDismiss).toHaveBeenCalledTimes(1);
    // The cancel button is a real choice here, so a dismissal must not trigger it.
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
