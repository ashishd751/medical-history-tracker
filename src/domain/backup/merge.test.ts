import type { BackupRows } from './manifest';
import { planMerge } from './merge';

const person = (id: string) => ({
  id,
  name: `Synthetic ${id}`,
  dob: '1990-01-01',
  sex: 'female',
  blood_type: null,
  allergies: null,
  chronic_conditions: null,
  created_at: 1,
  updated_at: 1,
});

const attachment = (id: string, relPath: string) => ({
  id,
  record_id: 'rec-1',
  role: 'other',
  mime: 'image/jpeg',
  rel_path: relPath,
  thumb_rel_path: relPath.replace('attachments', 'thumbs'),
  bytes: 10,
  sha256: 'a'.repeat(64),
  ocr_text: null,
  handwriting_likely: null,
  created_at: 1,
});

const data: BackupRows = {
  person: [person('p1'), person('p2')],
  attachment: [
    attachment('a1', 'attachments/p1/rec-1/a1.jpg'),
    attachment('a2', 'attachments/p1/rec-1/a2.jpg'),
  ],
};

describe('planMerge', () => {
  it('adds rows whose id is unknown and skips the ones already present', () => {
    const plan = planMerge(data, {
      person: new Set(['p1']),
      attachment: new Set(['a2']),
    });

    const people = plan.tables.find((table) => table.table === 'person');
    expect(people?.insert.map((row) => row.id)).toEqual(['p2']);
    expect(people?.skipped).toEqual(['p1']);

    const attachments = plan.tables.find((table) => table.table === 'attachment');
    expect(attachments?.insert.map((row) => row.id)).toEqual(['a1']);
    expect(attachments?.skipped).toEqual(['a2']);
  });

  it('counts added and skipped rows across tables', () => {
    const plan = planMerge(data, { person: new Set(['p1', 'p2']), attachment: new Set(['a1']) });
    expect(plan.addedRows).toBe(1);
    expect(plan.skippedRows).toBe(3);
  });

  it('treats an absent local table as empty', () => {
    const plan = planMerge(data, {});
    expect(plan.addedRows).toBe(4);
    expect(plan.skippedRows).toBe(0);
  });

  it('keeps the tables in foreign-key-safe order, parents first', () => {
    const plan = planMerge(data, {});
    const order = plan.tables.map((table) => table.table);
    expect(order.indexOf('person')).toBeLessThan(order.indexOf('record'));
    expect(order.indexOf('record')).toBeLessThan(order.indexOf('attachment'));
  });

  it('includes every known table so an empty archive still clears nothing by accident', () => {
    const plan = planMerge({}, {});
    expect(plan.tables).toHaveLength(8);
    expect(plan.addedRows).toBe(0);
  });
});
