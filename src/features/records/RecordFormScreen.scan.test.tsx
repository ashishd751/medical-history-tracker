import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { AppRepositories, PersonRow } from '@/data';
import { SessionProvider, type SessionState } from '@/lib/session';
import { AppThemeProvider, strings } from '@/ui';

import { RecordFormScreen } from './RecordFormScreen';
import {
  SYNTHETIC_DRAFT_ID,
  SYNTHETIC_STAGED_ID,
  syntheticScanDraft,
} from './scan/testing/scanFixtures';

// The pinch-zoom canvas needs Reanimated's worklets, which the Jest stand-in does not implement.
jest.mock('@/ui', () => {
  const actual = jest.requireActual('@/ui');
  return { ...actual, AppZoomableImage: () => null };
});

const mockDraft = { value: syntheticScanDraft() as string | null };
const mockSaveRecordDraft = jest.fn(() => ({ ok: true as const }));
const mockClearRecordDraft = jest.fn(() => ({ ok: true as const }));

/** The fields these tests inspect; the real input is wider. */
interface SavedInput {
  medications: { source?: string; reviewedAt?: number | null }[];
  readings: { source?: string; reviewedAt?: number | null }[];
  attachments: { id: string; ocrText?: string | null }[];
}

const mockCreate = jest.fn((_personId: string, _input: SavedInput) => ({
  ok: true as const,
  value: 'r1',
}));
const mockUpdate = jest.fn((_personId: string, _id: string, _input: SavedInput) => ({
  ok: true as const,
  value: 'r1',
}));
const mockPersonUpdate = jest.fn(() => ({ ok: true as const, value: null }));

const person: PersonRow = {
  id: 'p1',
  name: 'Synthetic Person',
  dob: '1990-04-17',
  sex: 'female',
  bloodType: 'O+',
  allergies: null,
  chronicConditions: null,
  createdAt: 1,
  updatedAt: 1,
};

function mockRepositories(): Partial<AppRepositories> {
  return {
    settings: {
      getRecordDraft: () => mockDraft.value,
      saveRecordDraft: mockSaveRecordDraft,
      clearRecordDraft: mockClearRecordDraft,
    } as unknown as AppRepositories['settings'],
    doctors: {
      list: () => [],
      getById: () => null,
      ensure: () => ({ ok: true, value: { id: 'doc1' } }),
    } as unknown as AppRepositories['doctors'],
    people: {
      getById: () => person,
      update: mockPersonUpdate,
    } as unknown as AppRepositories['people'],
    records: {
      create: mockCreate,
      update: mockUpdate,
      getDetail: () => null,
    } as unknown as AppRepositories['records'],
    profile: { snapshot: () => null } as unknown as AppRepositories['profile'],
  };
}

jest.mock('@/data', () => ({
  attachmentPathsOf: (row: { relPath: string; thumbRelPath: string | null }) =>
    row.thumbRelPath ? [row.relPath, row.thumbRelPath] : [row.relPath],
  getFileStore: () => ({
    exists: () => true,
    toUri: (path: string) => `file:///docs/${path}`,
  }),
  requireRepositories: () => mockRepositories(),
}));

const mockDiscardDraft = jest.fn(async () => undefined);
const mockMoveIntoPlace = jest.fn(async () => ({
  ok: true as const,
  inputs: [
    {
      id: SYNTHETIC_STAGED_ID,
      role: 'other' as const,
      mime: 'image/jpeg',
      relPath: `attachments/p1/r1/${SYNTHETIC_STAGED_ID}.jpg`,
      thumbRelPath: `thumbs/${SYNTHETIC_STAGED_ID}.jpg`,
      bytes: 100,
      sha256: 'a'.repeat(64),
    },
  ],
}));

jest.mock('./attachments/attachmentDeps', () => ({
  getAttachmentService: () => ({
    discardDraft: mockDiscardDraft,
    moveIntoPlace: mockMoveIntoPlace,
    rollbackToStaging: jest.fn(async () => undefined),
    removeStaged: jest.fn(async () => undefined),
    deleteFiles: jest.fn(async () => undefined),
  }),
}));

const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, back: mockBack, push: jest.fn() }),
}));

const refresh = jest.fn();
const session: SessionState = {
  ready: true,
  error: null,
  personId: 'p1',
  personName: 'Synthetic Person',
  unitSystem: 'metric',
  bmiPreset: 'who',
  onboarded: true,
  refresh,
};

async function renderForm() {
  // `gcTime: Infinity` keeps the query cache from scheduling a five-minute timer, which would keep
  // the Jest process alive long after the assertions finished.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  await render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        <AppThemeProvider scheme="light">
          <SessionProvider value={session}>
            <RecordFormScreen />
          </SessionProvider>
        </AppThemeProvider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
}

async function press(testID: string) {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID));
  });
}

async function pressText(text: string) {
  await act(async () => {
    await fireEvent.press(screen.getByText(text));
  });
}

async function edit(testID: string, text: string) {
  await act(async () => {
    await fireEvent.changeText(screen.getByTestId(testID), text);
  });
}

/** Clears every chip the synthetic document leaves behind. */
async function confirmEverything() {
  await press('scan-row-patient-check');
  await press('check-medication-0');
  await press('check-reading-1');
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDraft.value = syntheticScanDraft();
  person.bloodType = 'O+';
});

describe('RecordFormScreen in scan review', () => {
  it('shows the banner, pins the original and chips only the fields the scan doubted', async () => {
    await renderForm();

    expect(screen.getByTestId('scan-banner')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-preview')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-row-patient-check')).toBeOnTheScreen();
    // Hemoglobin was read confidently; platelets were not.
    expect(screen.queryByTestId('check-reading-0')).toBeNull();
    expect(screen.getByTestId('check-reading-1')).toBeOnTheScreen();
    expect(screen.getByTestId('check-medication-0')).toBeOnTheScreen();
    // A confident doctor and date carry no chip at all.
    expect(screen.queryByTestId('check-doctorName')).toBeNull();
    expect(screen.queryByTestId('check-date')).toBeNull();
  });

  it('clears a chip the user taps', async () => {
    await renderForm();

    await press('check-reading-1');
    expect(screen.queryByTestId('check-reading-1')).toBeNull();
    // The other chips are untouched.
    expect(screen.getByTestId('check-medication-0')).toBeOnTheScreen();
  });

  it('clears the medication chip when its row is edited', async () => {
    await renderForm();

    await edit('medication-name-0', 'Syntheticmed X');
    // The input really did take the text; if this fails the event never reached the field.
    expect(screen.getByTestId('medication-name-0')).toHaveDisplayValue('Syntheticmed X');
    expect(screen.queryByTestId('check-medication-0')).toBeNull();
    expect(screen.getByTestId('check-reading-1')).toBeOnTheScreen();
  });

  it('gates Save while a chip remains, and Review returns to the form', async () => {
    await renderForm();

    await press('save-record');
    expect(screen.getByText(strings.scan.saveGateTitle)).toBeOnTheScreen();

    await pressText(strings.scan.review);
    await waitFor(() => expect(screen.queryByText(strings.scan.saveGateTitle)).toBeNull());
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('saves anyway, with provenance, when the user chooses to', async () => {
    await renderForm();

    await press('save-record');
    await pressText(strings.scan.saveAnyway);

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const input = mockCreate.mock.calls[0]?.[1];
    expect(input).toBeDefined();
    if (!input) return;

    expect(input.medications[0]).toMatchObject({ source: 'ocr', reviewedAt: null });
    expect(input.readings[0]).toMatchObject({ source: 'ocr', reviewedAt: null });
    expect(input.readings[1]).toMatchObject({ source: 'ocr', reviewedAt: null });
    // The original carries what the engine read, capped by the domain.
    expect(input.attachments[0]).toMatchObject({
      id: SYNTHETIC_STAGED_ID,
      ocrText: expect.stringContaining('Synthetic Diagnostics Laboratory'),
    });
    expect(mockReplace).toHaveBeenCalledWith(expect.stringMatching(/^\/record\/.+/));
  });

  it('stamps reviewed_at only on rows the user actually checked', async () => {
    await renderForm();

    await press('check-reading-1');
    await press('save-record');
    await pressText(strings.scan.saveAnyway);

    const input = mockCreate.mock.calls[0]?.[1];
    expect(input).toBeDefined();
    if (!input) return;
    expect(typeof input.readings[1]?.reviewedAt).toBe('number');
    // A confident value nobody looked at stays unreviewed, which is what it is.
    expect(input.readings[0]?.reviewedAt).toBeNull();
    expect(input.medications[0]?.reviewedAt).toBeNull();
  });

  it('asks before discarding the scan and deletes its staged file on confirm', async () => {
    await renderForm();

    await pressText('Back');
    expect(screen.getByText(strings.scan.discardTitle)).toBeOnTheScreen();

    await pressText(strings.scan.discard);
    expect(mockDiscardDraft).toHaveBeenCalledWith(SYNTHETIC_DRAFT_ID);
    expect(mockClearRecordDraft).toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it('keeps editing when the discard question is declined', async () => {
    await renderForm();

    await pressText('Back');
    await pressText(strings.scan.keepEditing);
    await waitFor(() => expect(screen.queryByText(strings.scan.discardTitle)).toBeNull());
    expect(mockDiscardDraft).not.toHaveBeenCalled();
  });

  it('asks about a scanned blood group that differs, and keeps the stored one on Cancel', async () => {
    person.bloodType = 'A+';
    await renderForm();

    await confirmEverything();
    await press('save-record');
    expect(screen.getByText(strings.profile.bloodTypeChangeTitle)).toBeOnTheScreen();

    await pressText(strings.common.cancel);
    expect(mockPersonUpdate).not.toHaveBeenCalled();
    // The record still saves: only the profile value is left alone.
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('changes the profile blood group when the user confirms', async () => {
    person.bloodType = 'A+';
    await renderForm();

    await confirmEverything();
    await press('save-record');
    await pressText(strings.profile.bloodTypeChangeConfirm);

    expect(mockPersonUpdate).toHaveBeenCalledWith('p1', { bloodType: 'O+' });
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('saves straight through when nothing was left marked Check', async () => {
    await renderForm();

    await confirmEverything();
    await press('save-record');

    expect(screen.queryByText(strings.scan.saveGateTitle)).toBeNull();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
