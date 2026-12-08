import { fireEvent, render, screen } from '@testing-library/react-native';

import type { MedicationRow, TestResultRow } from '@/data';
import { AppThemeProvider, strings } from '@/ui';

import { MedicationList } from './MedicationList';
import { ReadingsTable } from './ReadingsTable';

/**
 * Only the fields these components read are given; the rows are cast rather than filled with
 * timestamp columns nobody here looks at.
 */
const medication = (overrides: Partial<MedicationRow>): MedicationRow =>
  ({
    id: 'm1',
    name: 'Syntheticmed',
    dose: '5 mg',
    frequency: 'twice a day',
    duration: '3 days',
    status: 'ongoing',
    source: 'manual',
    reviewedAt: 1,
    ...overrides,
  }) as unknown as MedicationRow;

const reading = (overrides: Partial<TestResultRow>): TestResultRow =>
  ({
    id: 't1',
    name: 'Synthetic analyte',
    value: '10',
    unit: 'g/dL',
    refLow: null,
    refHigh: null,
    flag: 'normal',
    source: 'manual',
    reviewedAt: 1,
    ...overrides,
  }) as unknown as TestResultRow;

async function renderIn(node: React.ReactElement) {
  return render(<AppThemeProvider scheme="light">{node}</AppThemeProvider>);
}

describe('the "not checked" tag (D9, ADR-077)', () => {
  it('marks a scanned medication nobody confirmed, and only that one', async () => {
    const onMarkReviewed = jest.fn();
    await renderIn(
      <MedicationList
        medications={[
          medication({ id: 'm1', source: 'ocr', reviewedAt: null }),
          medication({ id: 'm2', source: 'ocr', reviewedAt: 99 }),
          medication({ id: 'm3', source: 'manual', reviewedAt: 99 }),
        ]}
        onMarkReviewed={onMarkReviewed}
      />,
    );

    expect(screen.getAllByText(strings.recordDetail.notChecked)).toHaveLength(1);
    fireEvent.press(screen.getByTestId('unchecked-medication-m1'));
    expect(onMarkReviewed).toHaveBeenCalledWith('m1');
  });

  it('marks a scanned reading the same way', async () => {
    const onMarkReviewed = jest.fn();
    await renderIn(
      <ReadingsTable
        readings={[
          reading({ id: 't1', source: 'ocr', reviewedAt: null }),
          reading({ id: 't2', source: 'ocr', reviewedAt: 99 }),
        ]}
        onMarkReviewed={onMarkReviewed}
      />,
    );

    expect(screen.getAllByText(strings.recordDetail.notChecked)).toHaveLength(1);
    fireEvent.press(screen.getByTestId('unchecked-reading-t1'));
    expect(onMarkReviewed).toHaveBeenCalledWith('t1');
  });

  it('shows nothing at all when the detail screen does not offer the action', async () => {
    await renderIn(
      <MedicationList medications={[medication({ source: 'ocr', reviewedAt: null })]} />,
    );
    expect(screen.queryByText(strings.recordDetail.notChecked)).toBeNull();
  });
});
