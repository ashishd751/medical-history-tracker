import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { AppThemeProvider, strings } from '@/ui';

import { AddSheetContent } from './AddSheetContent';

async function renderSheet() {
  const onManual = jest.fn();
  const onUpload = jest.fn();
  await render(
    <AppThemeProvider scheme="light">
      <AddSheetContent onManual={onManual} onUpload={onUpload} />
    </AppThemeProvider>,
  );
  return { onManual, onUpload };
}

/** Flushes the state update a press causes before the next assertion. */
async function press(testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
}

describe('AddSheetContent', () => {
  it('leaves the classifier to decide by default, for either picker', async () => {
    const { onUpload } = await renderSheet();

    // "Not sure" is the preselected kind, so the scan service gets `null` (ADR-064).
    await press('add-upload-photo');
    expect(onUpload).toHaveBeenCalledWith({ source: 'library', kind: null });

    await press('add-upload-file');
    expect(onUpload).toHaveBeenLastCalledWith({ source: 'files', kind: null });
  });

  it('sends the kind the user chose, from the file picker', async () => {
    const { onUpload } = await renderSheet();

    await press('scan-kind-prescription');
    await press('add-upload-file');
    expect(onUpload).toHaveBeenCalledWith({ source: 'files', kind: 'prescription' });
  });

  it('still offers manual entry, and says what uploading does', async () => {
    const { onManual } = await renderSheet();

    expect(screen.getByText(strings.addSheet.uploadHint)).toBeOnTheScreen();
    expect(screen.queryByText(strings.common.comingSoon)).toBeNull();

    await press('add-manual');
    expect(onManual).toHaveBeenCalled();
  });
});
