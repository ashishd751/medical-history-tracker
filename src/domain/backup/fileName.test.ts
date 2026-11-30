import { buildBackupFileName, looksLikeBackupFileName } from './fileName';

describe('buildBackupFileName', () => {
  it('stamps local date and time, zero-padded', () => {
    expect(buildBackupFileName(new Date(2026, 10, 29, 14, 32))).toBe(
      'medical-history-backup-20261129-1432.zip',
    );
  });

  it('pads single-digit months, days, hours and minutes', () => {
    expect(buildBackupFileName(new Date(2026, 0, 5, 9, 7))).toBe(
      'medical-history-backup-20260105-0907.zip',
    );
  });

  it('uses the local calendar, not UTC', () => {
    // 23:30 local on 31 December stays on 31 December whatever the timezone offset is.
    const local = new Date(2026, 11, 31, 23, 30);
    expect(buildBackupFileName(local)).toContain('20261231-2330');
  });
});

describe('looksLikeBackupFileName', () => {
  it('accepts a zip whatever the case', () => {
    expect(looksLikeBackupFileName('medical-history-backup-20261129-1432.zip')).toBe(true);
    expect(looksLikeBackupFileName('BACKUP.ZIP')).toBe(true);
  });

  it('rejects anything else, including a renamed PDF', () => {
    expect(looksLikeBackupFileName('report.pdf')).toBe(false);
    expect(looksLikeBackupFileName('report.zip.pdf')).toBe(false);
  });
});
