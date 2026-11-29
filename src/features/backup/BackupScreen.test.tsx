/**
 * The Backup screen (Phase 5): what it shows before a backup, and that pressing the button runs the
 * service and reports the result — including the friendly error.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, type SessionState } from '@/lib/session';
import { AppThemeProvider, strings } from '@/ui';

import { BackupScreen } from './BackupScreen';

const mockCreate = jest.fn();
const mockPreview = jest.fn(() => ({
  summary: { people: 2, records: 142, attachments: 318, files: 350, totalBytes: 4_200_000 },
  lastBackupAt: null,
}));

jest.mock('./backupService', () => ({
  previewBackup: () => mockPreview(),
  createBackup: (deps: unknown, options: unknown) => mockCreate(deps, options),
}));

jest.mock('./backupDeps', () => ({
  createBackupServiceDeps: () => ({
    repositories: {},
    files: {},
    archiver: {},
    backups: {},
    sharer: {},
    appVersion: '0.1.0',
  }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

const session: SessionState = {
  ready: true,
  error: null,
  onboarded: true,
  personId: 'p1',
  personName: 'Synthetic Person',
  unitSystem: 'metric',
  bmiPreset: 'asian',
  refresh: jest.fn(),
};

const safeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={safeAreaMetrics}>
      <AppThemeProvider scheme="light">
        <SessionProvider value={session}>
          <BackupScreen />
        </SessionProvider>
      </AppThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('BackupScreen', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    mockPreview.mockClear();
  });

  it('shows what the backup will contain and when the last one was made', async () => {
    await renderScreen();
    expect(screen.getByTestId('backup-facts')).toBeTruthy();
    expect(screen.getByText('142')).toBeTruthy();
    expect(screen.getByText('318')).toBeTruthy();
    expect(screen.getByText(strings.backup.neverBackedUp)).toBeTruthy();
    expect(screen.getByTestId('backup-create')).toBeTruthy();
  });

  it('creates a backup and reports the file name', async () => {
    mockCreate.mockResolvedValue({
      ok: true,
      value: {
        fileName: 'medical-history-backup-20261129-1432.zip',
        uri: 'file:///cache/backups/medical-history-backup-20261129-1432.zip',
        summary: { people: 1, records: 2, attachments: 0, files: 0, totalBytes: 0 },
        lastBackupAt: Date.now(),
        shared: true,
        elapsedMs: 120,
      },
    });

    await renderScreen();
    fireEvent.press(screen.getByTestId('backup-create'));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('backup-created')).toBeTruthy();
    expect(
      screen.getByText(strings.backup.created('medical-history-backup-20261129-1432.zip')),
    ).toBeTruthy();
  });

  it('shows the friendly message when the archive cannot be written', async () => {
    mockCreate.mockResolvedValue({
      ok: false,
      error: { code: 'STORAGE_FULL', detail: 'ENOSPC' },
    });

    await renderScreen();
    fireEvent.press(screen.getByTestId('backup-create'));

    await waitFor(() => expect(screen.getByTestId('backup-error')).toBeTruthy());
    expect(screen.getByText(strings.errors.storageFull)).toBeTruthy();
  });
});
