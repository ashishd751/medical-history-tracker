import { BACKUP_FORMAT_VERSION, checkBackupCompatibility, needsSchemaUpgrade } from './format';

const CURRENT = { formatVersion: BACKUP_FORMAT_VERSION, schemaVersion: 3 };

describe('checkBackupCompatibility', () => {
  it('accepts an archive at the same format and schema', () => {
    expect(checkBackupCompatibility({ formatVersion: 1, schemaVersion: 3 }, CURRENT)).toEqual({
      ok: true,
    });
  });

  it('accepts an older schema, which is upgraded by filling new columns', () => {
    expect(checkBackupCompatibility({ formatVersion: 1, schemaVersion: 2 }, CURRENT)).toEqual({
      ok: true,
    });
  });

  it('refuses a newer schema so the user updates the app instead of losing rows', () => {
    expect(checkBackupCompatibility({ formatVersion: 1, schemaVersion: 4 }, CURRENT)).toEqual({
      ok: false,
      reason: 'schema-newer',
    });
  });

  it('refuses a newer container even when the schema looks familiar', () => {
    expect(checkBackupCompatibility({ formatVersion: 2, schemaVersion: 3 }, CURRENT)).toEqual({
      ok: false,
      reason: 'format-newer',
    });
  });

  it('refuses an older or nonsensical container format', () => {
    expect(checkBackupCompatibility({ formatVersion: 0, schemaVersion: 3 }, CURRENT)).toEqual({
      ok: false,
      reason: 'format-invalid',
    });
  });
});

describe('needsSchemaUpgrade', () => {
  it('is true only for an older schema', () => {
    expect(needsSchemaUpgrade(2, 3)).toBe(true);
    expect(needsSchemaUpgrade(3, 3)).toBe(false);
  });
});
