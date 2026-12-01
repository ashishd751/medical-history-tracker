import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppThemeProvider, strings } from '@/ui';

import { ScanReviewSection } from './ScanReviewSection';
import { syntheticExtraction } from './testing/scanFixtures';

// The pinch-zoom canvas needs Reanimated's worklets, which the Jest stand-in does not implement.
// Its gestures are exercised on devices; here only the mounting and the buttons matter.
jest.mock('@/ui', () => {
  const actual = jest.requireActual('@/ui');
  return { ...actual, AppZoomableImage: () => null };
});

const extraction = syntheticExtraction();

async function renderSection(
  overrides: Partial<React.ComponentProps<typeof ScanReviewSection>> = {},
) {
  const onConfirm = jest.fn();
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <AppThemeProvider scheme="light">
        <ScanReviewSection
          extraction={extraction}
          previewUri="file:///docs/preview.jpg"
          pending={['patientName']}
          onConfirm={onConfirm}
          {...overrides}
        />
      </AppThemeProvider>
    </SafeAreaProvider>,
  );
  return { onConfirm };
}

describe('ScanReviewSection', () => {
  it('pins the original, shows the persistent banner and opens the original full screen', async () => {
    await renderSection();

    expect(screen.getByTestId('scan-preview')).toBeOnTheScreen();
    expect(screen.getByText(strings.scan.banner)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('scan-view-original'));
    await waitFor(() => expect(screen.getByTestId('scan-original-sheet')).toBeOnTheScreen());
  });

  it('shows the vitals the document printed, with their own Check chips', async () => {
    await renderSection({
      extraction: syntheticExtraction({
        vitals: {
          systolic: { value: 130, confidence: 0.9, status: 'confident' },
          diastolic: { value: 80, confidence: 0.9, status: 'confident' },
          pulse: { value: 72, confidence: 0.7, status: 'check' },
          weightKg: null,
          heightCm: null,
        },
      }),
      pending: ['vital.pulse'],
    });

    expect(screen.getByTestId('scan-vitals')).toBeOnTheScreen();
    expect(screen.getByText('130/80')).toBeOnTheScreen();
    // Only the doubtful pulse carries a chip.
    expect(screen.getByTestId('scan-vital-pulse-check')).toBeOnTheScreen();
    expect(screen.queryByTestId('scan-vital-bp-check')).toBeNull();
  });

  it('shows a Check chip only for a key that is still pending', async () => {
    await renderSection({ pending: ['patientName', 'date'] });

    expect(screen.getByTestId('scan-row-patient-check')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-row-date-check')).toBeOnTheScreen();
    expect(screen.queryByTestId('scan-row-doctor-check')).toBeNull();
    expect(screen.queryByTestId('scan-row-blood-check')).toBeNull();
  });

  it('reports the key when its chip is tapped', async () => {
    const { onConfirm } = await renderSection({ pending: ['doctorName'] });

    fireEvent.press(screen.getByTestId('scan-row-doctor-check'));
    expect(onConfirm).toHaveBeenCalledWith(['doctorName']);
  });

  it('says so where a value could not be read, and dates are shown day first', async () => {
    await renderSection();

    expect(screen.getByText(strings.scan.couldNotRead)).toBeOnTheScreen();
    expect(screen.getByText('02/11/2026')).toBeOnTheScreen();
    // Never a raw ISO date in the UI (ADR-017).
    expect(screen.queryByText('2026-11-02')).toBeNull();
  });

  it('keeps the recognised text collapsed until it is asked for', async () => {
    await renderSection();

    expect(screen.queryByTestId('scan-text')).toBeNull();
    fireEvent.press(screen.getByTestId('scan-toggle-text'));
    await waitFor(() => expect(screen.getByTestId('scan-text')).toBeOnTheScreen());
    expect(screen.getByText(extraction.text)).toBeOnTheScreen();
  });

  it('lays the five general facts out as tiles that share the row', async () => {
    // jest-expo reports fontScale 2, where the grid intentionally collapses to one column; a phone
    // at default text gets two. Either way each fact is a grid cell taking its share of the width,
    // which is what stops the old full-width rows from wasting half the card (ADR-068).
    jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width: 360, height: 800, scale: 2, fontScale: 1 });
    try {
      await renderSection();

      for (const testID of [
        'scan-row-patient',
        'scan-row-date',
        'scan-row-doctor',
        'scan-row-facility',
        'scan-row-blood',
      ]) {
        expect(screen.getByTestId(testID)).toHaveStyle({ width: '50%' });
      }
    } finally {
      jest.restoreAllMocks();
    }
  });
});
