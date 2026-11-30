/**
 * The `data.json` half of `manifest.ts`: row validation, older-schema upgrades and path safety.
 * Split from `manifest.test.ts` only to keep both files readable.
 */
import { parseBackupData } from './manifest';

const CURRENT = { formatVersion: 1, schemaVersion: 3 };
const HASH = 'a'.repeat(64);

const personRow = {
  id: 'p1',
  name: 'Synthetic Person',
  dob: '1990-01-01',
  sex: 'female',
  blood_type: null,
  allergies: null,
  chronic_conditions: null,
  created_at: 1,
  updated_at: 1,
};

const attachmentRow = {
  id: 'a1',
  record_id: 'r1',
  role: 'other',
  mime: 'image/jpeg',
  rel_path: 'attachments/p1/r1/a1.jpg',
  thumb_rel_path: 'thumbs/a1.jpg',
  bytes: 12,
  sha256: HASH,
  ocr_text: null,
  handwriting_likely: null,
  created_at: 1,
};

describe('parseBackupData', () => {
  it('accepts rows with database column names', () => {
    const parsed = parseBackupData({ person: [personRow], attachment: [attachmentRow] }, CURRENT, {
      formatVersion: 1,
      schemaVersion: 3,
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.person?.[0]?.name).toBe('Synthetic Person');
  });

  it('defaults profile_excluded for a schema v2 archive that predates the column', () => {
    const older = {
      medication: [
        {
          id: 'm1',
          person_id: 'p1',
          record_id: null,
          name: 'Synthetic drug',
          dose: '5 mg',
          frequency: 'daily',
          duration: '',
          start_on: '2026-01-01',
          end_on: null,
          status: 'ongoing',
          notes: '',
          source: 'manual',
          reviewed_at: null,
        },
      ],
      measurement: [
        {
          id: 'v1',
          person_id: 'p1',
          record_id: null,
          kind: 'weight',
          v1: 70,
          v2: null,
          measured_on: '2026-01-01',
          created_at: 1,
        },
      ],
    };

    const parsed = parseBackupData(older, CURRENT, { formatVersion: 1, schemaVersion: 2 });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.medication?.[0]?.profile_excluded).toBe(0);
      expect(parsed.value.measurement?.[0]?.profile_excluded).toBe(0);
    }
  });

  it('refuses a NOT NULL column that neither exists nor has a default', () => {
    const { name: _omitted, ...withoutName } = personRow;
    const parsed = parseBackupData({ person: [withoutName] }, CURRENT, {
      formatVersion: 1,
      schemaVersion: 3,
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problem.code).toBe('data-invalid');
  });

  it('strips a column this build does not know instead of failing the import', () => {
    const parsed = parseBackupData({ person: [{ ...personRow, future_column: 'x' }] }, CURRENT, {
      formatVersion: 1,
      schemaVersion: 3,
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.person?.[0]).not.toHaveProperty('future_column');
  });

  it('refuses a newer schema before reading any row', () => {
    const parsed = parseBackupData({ person: [personRow] }, CURRENT, {
      formatVersion: 1,
      schemaVersion: 4,
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problem.code).toBe('schema-newer');
  });

  it('refuses an attachment whose relative path escapes the store', () => {
    const parsed = parseBackupData(
      { attachment: [{ ...attachmentRow, rel_path: '../../evil.jpg' }] },
      CURRENT,
      { formatVersion: 1, schemaVersion: 3 },
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problem.code).toBe('path-unsafe');
  });

  it('refuses a thumbnail path that escapes the store', () => {
    const parsed = parseBackupData(
      { attachment: [{ ...attachmentRow, thumb_rel_path: '/tmp/evil.jpg' }] },
      CURRENT,
      { formatVersion: 1, schemaVersion: 3 },
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problem.code).toBe('path-unsafe');
  });

  it('treats an absent table as empty rather than invalid', () => {
    const parsed = parseBackupData({ person: [personRow] }, CURRENT, {
      formatVersion: 1,
      schemaVersion: 3,
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.attachment).toEqual([]);
  });
});
