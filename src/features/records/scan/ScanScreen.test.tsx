import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, type SessionState } from '@/lib/session';
import { AppThemeProvider, strings } from '@/ui';

import { ScanScreen } from './ScanScreen';
import type { ScanOutcome } from './scanService';
import { syntheticExtraction } from './testing/scanFixtures';

const mockSaveDraft = jest.fn((_json: string) => ({ ok: true as const }));
jest.mock('@/data', () => ({
  requireRepositories: () => ({
    settings: { saveRecordDraft: mockSaveDraft },
  }),
}));

const mockDiscardDraft = jest.fn(async () => undefined);
jest.mock('./scanDeps', () => ({
  createScanDeps: () => ({
    attachments: { discardDraft: mockDiscardDraft },
    engine: {
      engine: 'apple-vision',
      prepare: async () => undefined,
      recognizePage: async () => ({ lines: [] }),
    },
    pdf: {},
    files: {},
  }),
}));

const mockScanDocument = jest.fn<Promise<ScanOutcome>, [unknown, unknown]>();
jest.mock('./scanService', () => ({
  scanDocument: (deps: unknown, request: unknown) => mockScanDocument(deps, request),
}));

const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockPush = jest.fn();
// One stable object, like the real `useRouter()`: a fresh object per call would re-run the effect.
const mockRouter = { replace: mockReplace, back: mockBack, push: mockPush };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
}));

const session: SessionState = {
  ready: true,
  error: null,
  personId: 'p1',
  personName: 'Synthetic Person',
  unitSystem: 'metric',
  bmiPreset: 'who',
  onboarded: true,
  refresh: jest.fn(),
};

const staged = {
  id: 'a1',
  draftId: 'd1',
  role: 'other' as const,
  mime: 'image/jpeg' as const,
  sha256: 'a'.repeat(64),
  bytes: 100,
  stagedRelPath: 'staging/d1/a1.jpg',
  stagedThumbRelPath: 'staging/d1/thumbs/a1.jpg',
};

const extraction = syntheticExtraction();

async function renderScreen() {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 47, left: 0, right: 0, bottom: 34 },
      }}
    >
      <AppThemeProvider scheme="light">
        <SessionProvider value={session}>
          <ScanScreen source="library" kind={null} />
        </SessionProvider>
      </AppThemeProvider>
    </SafeAreaProvider>,
  );
  // The scan is started from an effect; this lets its promise settle inside act, so the state
  // update is applied here rather than being deferred to whatever act happens next.
  await act(async () => {
    await Promise.resolve();
  });
}

async function press(testID: string) {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('ScanScreen', () => {
  it('asks for a null kind, wires progress and cancellation, and keeps the prefill in the draft', async () => {
    mockScanDocument.mockResolvedValue({
      status: 'scanned',
      extraction,
      kind: 'lab_report',
      previewUri: 'file:///cache/page1.jpg',
      staged: [staged],
    });

    await renderScreen();
    // Leaving `/scan` first and opening the form a beat later is what iOS needs (see ScanScreen).
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/record/new'), { timeout: 3000 });

    const [deps, request] = mockScanDocument.mock.calls[0] ?? [];
    expect(request).toMatchObject({
      source: 'library',
      personId: 'p1',
      kind: null,
      existingAttachments: 0,
    });
    expect(typeof (deps as { onProgress?: unknown }).onProgress).toBe('function');
    expect(typeof (deps as { isCancelled?: unknown }).isCancelled).toBe('function');

    const draft = JSON.parse(String(mockSaveDraft.mock.calls[0]?.[0]));
    expect(draft.scan).toMatchObject({
      stagedId: 'a1',
      // A relative path, never the absolute cache URI (ADR-065).
      previewRelPath: 'staging/d1/a1.jpg',
    });
    expect(draft.attachments).toHaveLength(1);
    expect(draft.values.title).toBe('Lab test');
  });

  it('leaves the scan screen before the form is opened, and opens it once (iOS blank screen)', async () => {
    // ADR-079: on iOS a push straight from `/scan` after a picker left the root view blank, so the
    // form is opened from the tab screen one beat later. This pins the order and the single push;
    // the delay itself is `RECORD_FORM_OPEN_DELAY_MS`.
    mockScanDocument.mockResolvedValue({
      status: 'scanned',
      extraction,
      kind: 'lab_report',
      previewUri: 'file:///cache/page1.jpg',
      staged: [staged],
    });

    await renderScreen();
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/record/new'), { timeout: 3000 });

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockBack).toHaveBeenCalledTimes(1);
    // `back()` must happen first: pushing from `/scan` is the combination that went blank.
    expect(mockBack.mock.invocationCallOrder[0] ?? 0).toBeLessThan(
      mockPush.mock.invocationCallOrder[0] ?? Number.MAX_SAFE_INTEGER,
    );
  });

  it('offers to attach the file and fill in manually when the read fails', async () => {
    mockScanDocument.mockResolvedValue({
      status: 'error',
      error: { code: 'RECOGNITION_NO_TEXT', detail: 'none' },
      staged: [staged],
    });

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId('scan-failure')).toBeOnTheScreen());
    expect(screen.getByText(strings.errors.recognitionNoText)).toBeOnTheScreen();

    await press('scan-attach');
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/record/new'), { timeout: 3000 });

    const draft = JSON.parse(String(mockSaveDraft.mock.calls[0]?.[0]));
    expect(draft.scan).toBeNull();
    expect(draft.attachments).toHaveLength(1);
  });

  it('discards the staged file when the user cancels a failed read', async () => {
    mockScanDocument.mockResolvedValue({
      status: 'error',
      error: { code: 'RECOGNITION_FAILED', detail: 'none' },
      staged: [staged],
    });

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId('scan-failure')).toBeOnTheScreen());

    await press('scan-cancel');
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockDiscardDraft).toHaveBeenCalledWith(expect.any(String));
  });

  it('has nothing to attach when the picker refused the file', async () => {
    mockScanDocument.mockResolvedValue({
      status: 'failed',
      problem: {
        error: { code: 'UNSUPPORTED_FILE_TYPE', detail: 'no' },
        message: strings.attachments.unsupportedType,
      },
    });

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId('scan-failure')).toBeOnTheScreen());
    expect(screen.queryByTestId('scan-attach')).toBeNull();
    expect(screen.getByTestId('scan-cancel')).toBeOnTheScreen();
  });
});
