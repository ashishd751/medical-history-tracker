import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { AppRepositories, PersonRow } from '@/data';
import type { ExtractionResult } from '@/domain';
import { SessionProvider, type SessionState } from '@/lib/session';
import { AppThemeProvider, strings } from '@/ui';

import { RecordFormScreen } from './RecordFormScreen';
import {
  SYNTHETIC_DRAFT_ID,
  SYNTHETIC_STAGED_ID,
  syntheticExtraction,
  syntheticReadings,
  syntheticScanDraft,
} from './scan/testing/scanFixtures';

// The pinch-zoom canvas needs Reanimated's worklets, which the Jest stand-in does not implement.
jest.mock('@/ui', () => {
  const actual = jest.requireActual('@/ui');
  return { ...actual, AppZoomableImage: () => null };
});

const mockDraft = { value: syntheticScanDraft() as string | null };
const mockSaveRecordDraft = jest.fn((_raw: string) => ({ ok: true as const }));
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

  it('saves nothing when the gate is dismissed with a tap outside it', async () => {
    await renderForm();

    await press('save-record');
    expect(screen.getByText(strings.scan.saveGateTitle)).toBeOnTheScreen();

    // Paper draws the scrim as a pressable and routes it to `onDismiss`. "Save anyway" is the
    // cancel button of this dialog, so before the fix this press saved the record.
    await press('scan-save-gate-backdrop');

    await waitFor(() => expect(screen.queryByText(strings.scan.saveGateTitle)).toBeNull());
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('saves nothing when Android back closes the gate', async () => {
    // Paper's Modal registers its own hardware-back handler and routes the press to `onDismiss`.
    // The screen registers one at mount, so the dialog's is the last one captured here.
    const handlers: (() => boolean | null | undefined)[] = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((
      _event: string,
      handler: () => boolean | null | undefined,
    ) => {
      handlers.push(handler);
      return { remove: jest.fn() };
    }) as unknown as typeof BackHandler.addEventListener);

    try {
      await renderForm();
      await press('save-record');
      expect(screen.getByText(strings.scan.saveGateTitle)).toBeOnTheScreen();

      expect(handlers.length).toBeGreaterThan(1);
      const dismiss = handlers[handlers.length - 1];
      await act(async () => {
        dismiss?.();
      });

      await waitFor(() => expect(screen.queryByText(strings.scan.saveGateTitle)).toBeNull());
      expect(mockCreate).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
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

  it('offers the formulary candidates and the literal reading under a scanned name (D6)', async () => {
    await renderForm();

    expect(screen.getByTestId('candidates-0')).toBeOnTheScreen();
    expect(screen.getByTestId('candidate-0-syntheticmed-a')).toBeOnTheScreen();
    expect(screen.getByTestId('candidate-0-syntheticmed-b')).toBeOnTheScreen();
    expect(screen.getByText(strings.recordForm.readAs('Syntheticrned'))).toBeOnTheScreen();
    // The row starts chipped, because the matcher was not sure.
    expect(screen.getByTestId('check-medication-0')).toBeOnTheScreen();
  });

  it('takes a chosen candidate as the name and as a confirmation', async () => {
    await renderForm();

    await press('candidate-0-syntheticmed-a');

    expect(screen.getByTestId('medication-name-0')).toHaveDisplayValue('Syntheticmed A');
    // Choosing is more than the Check chip asks for, so the chip goes (ADR-076).
    expect(screen.queryByTestId('check-medication-0')).toBeNull();

    await press('as-read-0');
    expect(screen.getByTestId('medication-name-0')).toHaveDisplayValue('Syntheticrned');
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

  it('writes the scanned blood group when the profile has none (A5)', async () => {
    // Nothing to confirm against, so no question — and, before the A5 walk-through, no write
    // either: the first group read off a page was silently dropped.
    person.bloodType = null;
    await renderForm();

    await confirmEverything();
    await press('save-record');

    expect(screen.queryByText(strings.profile.bloodTypeChangeTitle)).toBeNull();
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

/** Drops the row keys, as a draft written before ADR-066 has them. */
function withoutScanKeys(raw: string): string {
  const draft = JSON.parse(raw) as {
    values: { medications: { scanKey?: string }[]; readings: { scanKey?: string }[] };
  };
  for (const row of draft.values.medications) delete row.scanKey;
  for (const row of draft.values.readings) delete row.scanKey;
  return JSON.stringify(draft);
}

/** A page the detector (or the user's switch) calls handwritten. */
function handwrittenExtraction(overrides: Partial<ExtractionResult> = {}): ExtractionResult {
  return syntheticExtraction({
    handwriting: { likely: true, score: 0.9, reasons: ['dictionary'] },
    ...overrides,
  });
}

/** Presses every Check chip the handwriting policy puts on the synthetic document. */
async function confirmEveryValue() {
  for (const testID of [
    'scan-row-patient-check',
    'scan-row-date-check',
    'scan-row-doctor-check',
    'scan-row-blood-check',
    'check-medication-0',
    'check-reading-0',
    'check-reading-1',
  ]) {
    if (screen.queryByTestId(testID)) await press(testID);
  }
}

/** Flips the Handwritten switch, which reports through `onValueChange`, not a press. */
async function setHandwritingSwitch(value: boolean) {
  await act(async () => {
    fireEvent(screen.getByTestId('scan-handwriting-toggle'), 'valueChange', value);
  });
}

describe('RecordFormScreen with a handwritten page', () => {
  it('shows the strong warning and chips every value, even the ones the engine was sure of', async () => {
    mockDraft.value = syntheticScanDraft(handwrittenExtraction());
    await renderForm();

    expect(screen.getByTestId('scan-handwriting-banner')).toBeOnTheScreen();
    expect(screen.getByText(strings.scan.handwritingTitleReport)).toBeOnTheScreen();

    // D4: no value is confident on a handwritten page. The date, the doctor, the blood group and the
    // confidently read hemoglobin all carry a chip that a printed page would not have.
    for (const testID of [
      'scan-row-date-check',
      'scan-row-doctor-check',
      'scan-row-blood-check',
      'check-reading-0',
    ]) {
      expect(screen.getByTestId(testID)).toBeOnTheScreen();
    }
  });

  it('gates a save on the warning alone once every chip is confirmed (D5)', async () => {
    mockDraft.value = syntheticScanDraft(handwrittenExtraction());
    await renderForm();

    await confirmEveryValue();
    await press('save-record');

    // Every chip is gone, so the only thing left to gate on is the unacknowledged warning.
    expect(screen.getByText(strings.scan.saveGateHandwritingTitle)).toBeOnTheScreen();
    expect(mockCreate).not.toHaveBeenCalled();

    // Review closes it, and the acknowledgement is what lets the save through.
    await pressText(strings.scan.review);
    await press('scan-handwriting-acknowledge');
    expect(screen.queryByTestId('scan-handwriting-banner')).toBeNull();

    await press('save-record');
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('keeps the chips when the switch is turned off, so nothing is laundered (D2)', async () => {
    mockDraft.value = syntheticScanDraft(handwrittenExtraction(), { acknowledged: true });
    await renderForm();

    // Acknowledged, so the warning is gone; the chips are what is left.
    expect(screen.queryByTestId('scan-handwriting-banner')).toBeNull();
    expect(screen.getByTestId('scan-row-doctor-check')).toBeOnTheScreen();

    await setHandwritingSwitch(false);

    expect(screen.queryByTestId('scan-handwriting-banner')).toBeNull();
    expect(screen.getByTestId('scan-row-doctor-check')).toBeOnTheScreen();

    await press('save-record');
    // Back to the ordinary chip gate, still blocking.
    expect(screen.getByText(strings.scan.saveGateTitle)).toBeOnTheScreen();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('turns the warning on for a printed page and chips everything, then back off', async () => {
    await renderForm();
    // The synthetic printed page: no strong warning, and the confident fields are unchipped.
    expect(screen.queryByTestId('scan-handwriting-banner')).toBeNull();
    expect(screen.queryByTestId('scan-row-doctor-check')).toBeNull();

    await setHandwritingSwitch(true);

    expect(screen.getByTestId('scan-handwriting-banner')).toBeOnTheScreen();
    expect(screen.getByTestId('scan-row-doctor-check')).toBeOnTheScreen();
    expect(screen.getByTestId('check-reading-0')).toBeOnTheScreen();

    await setHandwritingSwitch(false);
    expect(screen.queryByTestId('scan-handwriting-banner')).toBeNull();
    // The chips stay: the reader said printed, but the user's earlier claim still has to be honoured.
    expect(screen.getByTestId('scan-row-doctor-check')).toBeOnTheScreen();
  });

  it('saves the switch and the acknowledgement into the draft, so a kill keeps them', async () => {
    mockDraft.value = syntheticScanDraft(handwrittenExtraction());
    await renderForm();

    await press('scan-handwriting-acknowledge');

    // The draft is written on a 400 ms debounce; the last write is the one a relaunch would restore.
    await waitFor(() => expect(mockSaveRecordDraft).toHaveBeenCalled(), { timeout: 2000 });
    const raw = mockSaveRecordDraft.mock.calls.at(-1)?.[0];
    expect(typeof raw).toBe('string');
    const saved = JSON.parse(String(raw)) as {
      scan?: { handwritingOverride: boolean | null; handwritingAcknowledged: boolean };
    };
    expect(saved.scan?.handwritingAcknowledged).toBe(true);
    expect(saved.scan?.handwritingOverride).toBeNull();
  });
});

describe('RecordFormScreen after deleting a scanned row', () => {
  it('drops the deleted row’s chip from the gate instead of counting a field nobody can see', async () => {
    // Only the first reading was uncertain, so deleting it must leave no reading chips at all.
    mockDraft.value = syntheticScanDraft(
      syntheticExtraction({ readings: syntheticReadings(0.7, 0.94, 0.94) }),
    );
    await renderForm();
    expect(screen.getByTestId('check-reading-0')).toBeOnTheScreen();

    await press('remove-reading-0');

    // The chip went with the row; it must not land on the row that moved up into its place.
    expect(screen.queryByTestId('check-reading-0')).toBeNull();

    // Patient name plus the two uncertain medication fields; the reading key is gone.
    await press('save-record');
    expect(screen.getByText(strings.scan.saveGateBody(3))).toBeOnTheScreen();
  });

  it('keeps a surviving row’s chip on that row after a neighbour is deleted', async () => {
    mockDraft.value = syntheticScanDraft(
      syntheticExtraction({ readings: syntheticReadings(0.94, 0.7, 0.7) }),
    );
    await renderForm();
    expect(screen.getByTestId('check-reading-1')).toBeOnTheScreen();
    expect(screen.getByTestId('check-reading-2')).toBeOnTheScreen();

    await press('remove-reading-1');

    // Two chipped readings became one, on the row that is now second; the values moved with it.
    expect(screen.getByTestId('reading-name-1')).toHaveDisplayValue('Synthetic analyte 3');
    expect(screen.getByTestId('check-reading-1')).toBeOnTheScreen();
    expect(screen.queryByTestId('check-reading-2')).toBeNull();

    await press('save-record');
    // Patient name + two medication fields + the one reading still on screen.
    expect(screen.getByText(strings.scan.saveGateBody(4))).toBeOnTheScreen();
  });

  it('keeps a moved-up row confirmable, and stamps only that row', async () => {
    // The chipped row is second; deleting the first moves it to the top, away from its index.
    mockDraft.value = syntheticScanDraft(
      syntheticExtraction({ readings: syntheticReadings(0.94, 0.7) }),
    );
    await renderForm();
    expect(screen.queryByTestId('check-reading-0')).toBeNull();
    expect(screen.getByTestId('check-reading-1')).toBeOnTheScreen();

    await press('remove-reading-0');

    // The chip travelled with the row, so the user can still confirm it.
    expect(screen.getByTestId('check-reading-0')).toBeOnTheScreen();
    await press('check-reading-0');
    await press('save-record');
    await pressText(strings.scan.saveAnyway);

    const input = mockCreate.mock.calls[0]?.[1];
    expect(input).toBeDefined();
    if (!input) return;
    expect(input.readings).toHaveLength(1);
    // Confirming the row the user actually saw is what stamps `reviewed_at`.
    expect(typeof input.readings[0]?.reviewedAt).toBe('number');
  });

  it('still gates a restored draft written before rows carried their keys', async () => {
    mockDraft.value = withoutScanKeys(syntheticScanDraft());
    await renderForm();

    // Patient name + two medication fields + the uncertain platelets reading.
    await press('save-record');
    expect(screen.getByText(strings.scan.saveGateBody(4))).toBeOnTheScreen();
  });
});
