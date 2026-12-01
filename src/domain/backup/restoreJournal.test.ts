/**
 * @jest-environment node
 */
import {
  decideRestoreRecovery,
  parseRestoreJournal,
  readRestoreMarker,
  type RestoreJournal,
  restoreJournalRelPath,
  serializeRestoreJournal,
} from './restoreJournal';

const journal: RestoreJournal = {
  restoreId: 'restore-1',
  dirs: ['attachments', 'thumbs'],
  archiveDirs: ['attachments'],
  startedAt: 1_800_000_000_000,
};

describe('the restore journal', () => {
  it('lives inside the staging folder it belongs to', () => {
    expect(restoreJournalRelPath('staging/restore-1')).toBe(
      'staging/restore-1/restore-journal.json',
    );
  });

  it('round-trips', () => {
    expect(parseRestoreJournal(serializeRestoreJournal(journal))).toEqual(journal);
  });

  it('is null for anything that is not a journal', () => {
    expect(parseRestoreJournal(null)).toBeNull();
    expect(parseRestoreJournal('')).toBeNull();
    expect(parseRestoreJournal('{')).toBeNull();
    expect(parseRestoreJournal('null')).toBeNull();
    expect(parseRestoreJournal(JSON.stringify({ ...journal, restoreId: '' }))).toBeNull();
    expect(parseRestoreJournal(JSON.stringify({ ...journal, dirs: [] }))).toBeNull();
  });

  it('refuses a folder name that is a path', () => {
    expect(
      parseRestoreJournal(JSON.stringify({ ...journal, dirs: ['../attachments'] })),
    ).toBeNull();
    expect(parseRestoreJournal(JSON.stringify({ ...journal, dirs: ['a/b'] }))).toBeNull();
    expect(parseRestoreJournal(JSON.stringify({ ...journal, dirs: ['..'] }))).toBeNull();
  });
});

describe('decideRestoreRecovery', () => {
  it('rolls forward when this restore is the one that committed', () => {
    expect(decideRestoreRecovery(journal, 'restore-1')).toBe('roll-forward');
  });

  it('rolls back when nothing committed', () => {
    expect(decideRestoreRecovery(journal, null)).toBe('roll-back');
  });

  it('rolls back when another restore committed', () => {
    expect(decideRestoreRecovery(journal, 'restore-0')).toBe('roll-back');
  });
});

describe('readRestoreMarker', () => {
  it('reads a value the settings repository wrote', () => {
    expect(readRestoreMarker(JSON.stringify('restore-1'))).toBe('restore-1');
  });

  it('accepts a bare id, in case an older build wrote one', () => {
    expect(readRestoreMarker('restore-1')).toBe('restore-1');
  });

  it('treats an absent, empty or non-string value as no marker', () => {
    expect(readRestoreMarker(null)).toBeNull();
    expect(readRestoreMarker('')).toBeNull();
    expect(readRestoreMarker('null')).toBeNull();
    expect(readRestoreMarker('42')).toBeNull();
  });
});
