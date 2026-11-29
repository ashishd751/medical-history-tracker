/**
 * Inspection: what the wizard knows before the user chooses Replace or Merge, and what it refuses.
 *
 * Every refusal must leave the app untouched — the staging folder is gone and the database was never
 * opened for writing.
 */
import { inspectBackup } from './restoreService';
import { craftArchive, personRow, recordRow, setup } from './testing/restoreFixtures';

const ARCHIVE = 'file:///cache/pick/backup.zip';

const rows = {
  person: [personRow('p1')],
  record: [recordRow('r1', 'p1')],
};

describe('inspectBackup', () => {
  it('describes a valid archive and stages it', async () => {
    const { archiver, deps, port, fixture } = setup();
    const manifest = craftArchive(archiver, ARCHIVE, rows, {
      'attachments/p1/r1/a1.jpg': 'image-bytes',
    });

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;

    expect(inspected.value.summary).toMatchObject({ people: 1, records: 1, files: 1 });
    expect(inspected.value.manifest.createdAt).toBe(manifest.createdAt);
    expect(inspected.value.olderSchema).toBe(false);
    expect(inspected.value.merge).toEqual({ addedRows: 2, skippedRows: 0 });
    expect(inspected.value.missingFiles).toBe(0);
    // The archive is unpacked into a staging folder, ready for the apply step.
    expect(port.paths().some((path) => path.startsWith(inspected.value.stagingRelPath))).toBe(true);
    fixture.close();
  });

  it('counts what a merge would skip on a phone that already has the rows', async () => {
    const { archiver, deps, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows);
    fixture.repos.backup.replaceAll(rows);

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok && inspected.value.merge).toEqual({ addedRows: 0, skippedRows: 2 });
    fixture.close();
  });

  it('refuses an archive that needs a password, without extracting it', async () => {
    const { archiver, deps, port, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows);
    const entries = archiver.contentsOf(ARCHIVE);
    // Mark every entry as encrypted, as a real AES archive reports it.
    archiver.addArchive(ARCHIVE, Object.fromEntries(entries ?? []), true);

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('BACKUP_LOCKED');
    expect(port.paths()).toEqual([]);
    fixture.close();
  });

  it('reports a wrong password as such', async () => {
    const { archiver, deps, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows);
    archiver.failNext('extractAll', 'ERR_WRONG_PASSWORD');

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE, passphrase: 'wrong' });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('BACKUP_PASSPHRASE');
    fixture.close();
  });

  it('refuses an archive with an entry that escapes the store, before writing anything', async () => {
    const { archiver, deps, port, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows);
    archiver.contentsOf(ARCHIVE)?.set('../evil.jpg', new TextEncoder().encode('x'));

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('IMPORT_INVALID');
    expect(port.paths()).toEqual([]);
    fixture.close();
  });

  it('refuses a data.json that does not match the manifest checksum', async () => {
    const { archiver, deps, port, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows);
    archiver
      .contentsOf(ARCHIVE)
      ?.set('data.json', new TextEncoder().encode(JSON.stringify({ person: [] })));

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('BACKUP_CHECKSUM');
    expect(port.paths()).toEqual([]);
    fixture.close();
  });

  it('refuses malformed JSON in the manifest', async () => {
    const { archiver, deps, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows);
    archiver.contentsOf(ARCHIVE)?.set('manifest.json', new TextEncoder().encode('{'));

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('IMPORT_INVALID');
    fixture.close();
  });

  it('refuses an archive from a newer schema with the update-the-app message', async () => {
    const { archiver, deps, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows, {}, { schemaVersion: 4 });

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('IMPORT_INVALID');
    fixture.close();
  });

  it('refuses a file whose bytes changed after the manifest was written', async () => {
    const { archiver, deps, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows, { 'attachments/p1/r1/a1.jpg': 'image-bytes' });
    archiver
      .contentsOf(ARCHIVE)
      ?.set('attachments/p1/r1/a1.jpg', new TextEncoder().encode('tampered'));

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('BACKUP_CHECKSUM');
    fixture.close();
  });

  it('refuses a file the manifest promises but the archive does not carry', async () => {
    const { archiver, deps, fixture } = setup();
    craftArchive(archiver, ARCHIVE, rows, { 'attachments/p1/r1/a1.jpg': 'image-bytes' });
    archiver.contentsOf(ARCHIVE)?.delete('attachments/p1/r1/a1.jpg');

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(false);
    if (!inspected.ok) expect(inspected.error.code).toBe('BACKUP_CHECKSUM');
    fixture.close();
  });

  it('upgrades and accepts an archive written before schema v3', async () => {
    const { archiver, deps, fixture } = setup();
    const older = {
      person: [personRow('p1')],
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
    craftArchive(archiver, ARCHIVE, older, {}, { schemaVersion: 2 });

    const inspected = await inspectBackup(deps, { archiveUri: ARCHIVE });
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    expect(inspected.value.olderSchema).toBe(true);
    fixture.close();
  });
});
