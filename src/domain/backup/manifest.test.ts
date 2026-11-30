import { parseBackupManifest, verifyBackupCounts, verifyManifestPaths } from './manifest';

const HASH = 'a'.repeat(64);

const manifest = {
  formatVersion: 1,
  appVersion: '0.1.0',
  schemaVersion: 3,
  createdAt: 1_764_000_000_000,
  encrypted: false,
  counts: { person: 1, attachment: 1 },
  files: [{ path: 'attachments/p1/r1/a1.jpg', bytes: 12, sha256: HASH }],
  dataSha256: HASH,
  missingFiles: [],
};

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

describe('parseBackupManifest', () => {
  it('accepts a manifest this build wrote', () => {
    const parsed = parseBackupManifest(manifest);
    expect(parsed.ok).toBe(true);
  });

  it('normalises an upper-case hash so a comparison cannot fail on case', () => {
    const parsed = parseBackupManifest({ ...manifest, dataSha256: HASH.toUpperCase() });
    expect(parsed.ok && parsed.value.dataSha256).toBe(HASH);
  });

  it('fills a missing missingFiles list with an empty one', () => {
    const { missingFiles: _omitted, ...withoutMissing } = manifest;
    const parsed = parseBackupManifest(withoutMissing);
    expect(parsed.ok && parsed.value.missingFiles).toEqual([]);
  });

  it.each([
    ['a missing formatVersion', { ...manifest, formatVersion: undefined }],
    ['a non-hex checksum', { ...manifest, dataSha256: 'not-a-hash' }],
    ['a negative count', { ...manifest, counts: { person: -1 } }],
    ['a file entry without a path', { ...manifest, files: [{ bytes: 1, sha256: HASH }] }],
    ['a string where a number belongs', { ...manifest, schemaVersion: '3' }],
  ])('rejects %s', (_label, value) => {
    const parsed = parseBackupManifest(value);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.problem.code).toBe('manifest-invalid');
  });
});

describe('verifyBackupCounts', () => {
  it('accepts counts that match the rows', () => {
    const parsed = parseBackupManifest(manifest);
    if (!parsed.ok) throw new Error('fixture manifest must parse');
    expect(
      verifyBackupCounts(parsed.value, { person: [personRow], attachment: [attachmentRow] }),
    ).toEqual({ ok: true, value: true });
  });

  it('names the table whose count disagrees', () => {
    const parsed = parseBackupManifest(manifest);
    if (!parsed.ok) throw new Error('fixture manifest must parse');
    const checked = verifyBackupCounts(parsed.value, { person: [], attachment: [attachmentRow] });
    expect(checked.ok).toBe(false);
    if (!checked.ok) {
      expect(checked.problem.code).toBe('count-mismatch');
      expect(checked.problem.detail).toContain('person');
    }
  });
});

describe('verifyManifestPaths', () => {
  it('accepts the paths the app writes', () => {
    const parsed = parseBackupManifest(manifest);
    if (!parsed.ok) throw new Error('fixture manifest must parse');
    expect(verifyManifestPaths(parsed.value)).toEqual({ ok: true, value: true });
  });

  it('rejects a manifest entry that escapes the store', () => {
    const parsed = parseBackupManifest({
      ...manifest,
      files: [{ path: '../evil.jpg', bytes: 1, sha256: HASH }],
    });
    if (!parsed.ok) throw new Error('fixture manifest must parse');
    const checked = verifyManifestPaths(parsed.value);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.problem.code).toBe('path-unsafe');
  });
});
