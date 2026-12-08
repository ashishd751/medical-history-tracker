/**
 * The medication end date (P7).
 *
 * The rule under test is the one the user meets: a course may end on or after the day the record
 * says it started (the record's date is what the mapping writes as `start_on`), and an end date
 * earlier than that is refused where it was typed rather than silently dropping the medication from
 * the "current medication" list later.
 */
import { toRecordInput } from './recordFormMapping';
import { createRecordFormSchema, type RecordFormValues } from './recordFormSchema';

const schema = createRecordFormSchema('metric');

function valuesWith(medication: Record<string, unknown>) {
  return {
    date: '2026-03-10',
    kind: 'doctor_visit' as const,
    title: 'Synthetic visit',
    symptoms: [],
    condition: '',
    doctorName: '',
    specialty: '',
    facility: '',
    prescriptionText: '',
    comments: '',
    followUpOn: '',
    medications: [
      { name: 'Synthetic Amoxicillin', dose: '', frequency: '', duration: '', ...medication },
    ],
    readings: [],
    height: '',
    weight: '',
    systolic: '',
    diastolic: '',
    pulse: '',
  };
}

/** The form values after validation, which is what the screen hands to the mapping. */
function parsed(medication: Record<string, unknown>): RecordFormValues {
  const result = schema.safeParse(valuesWith(medication));
  if (!result.success) throw new Error(`expected a valid form: ${result.error.message}`);
  return result.data;
}

describe('medication end date', () => {
  it('accepts a course with no end date', () => {
    expect(schema.safeParse(valuesWith({ endOn: '' })).success).toBe(true);
  });

  it('accepts an end date on the record date and after it', () => {
    expect(schema.safeParse(valuesWith({ endOn: '2026-03-10' })).success).toBe(true);
    expect(schema.safeParse(valuesWith({ endOn: '2026-04-01' })).success).toBe(true);
  });

  it('rejects an end date before the record date, at the field', () => {
    const result = schema.safeParse(valuesWith({ endOn: '2026-03-09' }));
    expect(result.success).toBe(false);
    const issue = result.error?.issues.find((candidate) =>
      candidate.path.join('.').endsWith('endOn'),
    );
    expect(issue?.message).toBe('The end date cannot be before the record date.');
    expect(issue?.path).toEqual(['medications', 0, 'endOn']);
  });

  it('rejects something that is not a date', () => {
    const result = schema.safeParse(valuesWith({ endOn: '31/02/2026' }));
    expect(result.success).toBe(false);
  });
});

describe('medication end date on save', () => {
  it('writes the day, or null when the user left it empty', () => {
    const withDate = toRecordInput(parsed({ endOn: '2026-04-01' }), 'metric');
    expect(withDate.medications?.[0]?.endOn).toBe('2026-04-01');

    const withoutDate = toRecordInput(parsed({ endOn: '' }), 'metric');
    expect(withoutDate.medications?.[0]?.endOn).toBeNull();
    // The record's date is still the start of the course.
    expect(withoutDate.medications?.[0]?.startOn).toBe('2026-03-10');
  });
});
