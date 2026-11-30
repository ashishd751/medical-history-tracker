/**
 * `backupRepository` against real SQLite (ADR-019).
 *
 * These tests prove the two promises a backup makes: reading every row with its SQL column names,
 * and writing them back — whole or not at all.
 */
import type { BackupRows } from '../../domain';
import { createRepositoryFixture } from '../testing/repositoryFixture';
import { SETTING_KEYS } from './settingsRepository';

const HASH = 'b'.repeat(64);

const personRow = {
  id: 'p1',
  name: 'Synthetic Person',
  dob: '1990-01-01',
  sex: 'female',
  blood_type: 'O+',
  allergies: null,
  chronic_conditions: 'Synthetic condition',
  created_at: 1,
  updated_at: 2,
};

const recordRow = {
  id: 'r1',
  person_id: 'p1',
  date: '2026-11-02',
  kind: 'lab_test',
  title: 'Synthetic blood panel',
  symptoms: '["synthetic headache"]',
  condition: 'Synthetic condition',
  doctor_id: null,
  facility: 'Synthetic Clinic',
  prescription_text: '',
  comments: 'Synthetic comment',
  follow_up_on: null,
  created_at: 1,
  updated_at: 2,
};

const attachmentRow = {
  id: 'a1',
  record_id: 'r1',
  role: 'lab_report',
  mime: 'application/pdf',
  rel_path: 'attachments/p1/r1/a1.pdf',
  thumb_rel_path: null,
  bytes: 128,
  sha256: HASH,
  ocr_text: null,
  handwriting_likely: null,
  created_at: 1,
};

const rows: BackupRows = {
  person: [personRow],
  record: [recordRow],
  attachment: [attachmentRow],
  app_setting: [
    { key: SETTING_KEYS.unitSystem, value: '"imperial"' },
    { key: SETTING_KEYS.onboardedAt, value: '1764000000000' },
  ],
};

describe('backupRepository', () => {
  it('reads every table with SQL column names and the allowed settings only', () => {
    const fixture = createRepositoryFixture();
    // Device state that must never leave the phone.
    fixture.repos.settings.saveRecordDraft('{"title":"half typed"}');
    fixture.repos.settings.updateSettings({
      activePersonId: fixture.personId,
      unitSystem: 'imperial',
      bmiPreset: 'asian',
    });

    const read = fixture.repos.backup.readAll();

    expect(read.person).toHaveLength(1);
    expect(Object.keys(read.person?.[0] ?? {}).sort()).toEqual(
      [
        'id',
        'name',
        'dob',
        'sex',
        'blood_type',
        'allergies',
        'chronic_conditions',
        'created_at',
        'updated_at',
      ].sort(),
    );

    const settingKeys = (read.app_setting ?? []).map((row) => row.key);
    expect(settingKeys).toContain(SETTING_KEYS.unitSystem);
    expect(settingKeys).toContain(SETTING_KEYS.bmiPreset);
    expect(settingKeys).not.toContain(SETTING_KEYS.recordDraft);
    expect(settingKeys).not.toContain(SETTING_KEYS.activePersonId);

    fixture.close();
  });

  it('reports the schema version the migrations left behind', () => {
    const fixture = createRepositoryFixture();
    expect(fixture.repos.backup.schemaVersion()).toBe(3);
    fixture.close();
  });

  it('reports counts and existing ids per table', () => {
    const fixture = createRepositoryFixture();
    const created = fixture.repos.records.create(fixture.personId, {
      date: '2026-11-02',
      kind: 'doctor_visit',
      title: 'Synthetic check-up',
      symptoms: [],
      condition: '',
      facility: '',
      prescriptionText: '',
      comments: '',
    });
    if (!created.ok) throw new Error('record fixture failed');

    expect(fixture.repos.backup.counts().record).toBe(1);
    expect(fixture.repos.backup.existingIds().record?.has(created.value)).toBe(true);
    expect(fixture.repos.backup.existingIds().person?.has(fixture.personId)).toBe(true);
    fixture.close();
  });

  it('round-trips a snapshot: replace with an empty database, then put it back', () => {
    const fixture = createRepositoryFixture();
    expect(fixture.repos.backup.replaceAll(rows).ok).toBe(true);

    const snapshot = fixture.repos.backup.readAll();
    expect(snapshot.person).toEqual([personRow]);
    expect(snapshot.record).toEqual([recordRow]);
    expect(snapshot.attachment).toEqual([attachmentRow]);

    expect(fixture.repos.backup.replaceAll({}).ok).toBe(true);
    expect(fixture.repos.backup.counts().person).toBe(0);
    expect(fixture.repos.backup.counts().record).toBe(0);

    expect(fixture.repos.backup.replaceAll(snapshot).ok).toBe(true);
    expect(fixture.repos.backup.readAll().record).toEqual([recordRow]);
    fixture.close();
  });

  it('leaves the database untouched when an insert violates a foreign key', () => {
    const fixture = createRepositoryFixture();
    fixture.repos.backup.replaceAll(rows);

    const broken: BackupRows = {
      person: [personRow],
      record: [{ ...recordRow, person_id: 'no-such-person' }],
    };
    const failed = fixture.repos.backup.replaceAll(broken);

    expect(failed.ok).toBe(false);
    // Both halves of the promise: the rollback restored the old rows, and the old record survived
    // the DELETE that ran before the failing INSERT.
    expect(fixture.repos.backup.counts().person).toBe(1);
    expect(fixture.repos.backup.readAll().record).toEqual([recordRow]);
    fixture.close();
  });

  it('rebuilds the search index so a mid-word symptom still matches after a restore', () => {
    const fixture = createRepositoryFixture();
    fixture.repos.backup.replaceAll(rows);

    expect(fixture.repos.records.listSummaries('p1', { search: 'heada' })).toHaveLength(1);
    expect(fixture.repos.records.listSummaries('p1', { search: 'blood pan' })).toHaveLength(1);
    fixture.close();
  });

  it('merges only the rows it is given', () => {
    const fixture = createRepositoryFixture();
    fixture.repos.backup.replaceAll(rows);

    const merged = fixture.repos.backup.mergeAll({
      record: [{ ...recordRow, id: 'r2', title: 'Synthetic second visit', date: '2026-11-03' }],
    });

    expect(merged.ok).toBe(true);
    expect(fixture.repos.backup.counts().record).toBe(2);
    expect(fixture.repos.backup.readAll().record?.map((row) => row.id)).toEqual(['r1', 'r2']);
    fixture.close();
  });

  it('rolls a merge back when a row cannot be inserted', () => {
    const fixture = createRepositoryFixture();
    fixture.repos.backup.replaceAll(rows);

    const failed = fixture.repos.backup.mergeAll({
      record: [{ ...recordRow, id: 'r2' }],
      attachment: [{ ...attachmentRow, id: 'a2', record_id: 'missing-record' }],
    });

    expect(failed.ok).toBe(false);
    expect(fixture.repos.backup.counts().record).toBe(1);
    expect(fixture.repos.backup.counts().attachment).toBe(1);
    fixture.close();
  });
});
