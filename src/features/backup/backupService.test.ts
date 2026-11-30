/**
 * The backup service, against real repositories and an in-memory file system.
 *
 * What a backup must guarantee: the archive holds every row, every file that exists and a manifest
 * that describes both; a file that has gone missing is recorded rather than silently dropped; the
 * staging copy is removed; and a failure leaves no half-written state behind.
 */
import { createFileStore } from '@/data/fileStore';
import { createMemoryFileSystem, MEMORY_DOCUMENTS_URI } from '@/data/testing/memoryFileSystem';
import { createRepositoryFixture } from '@/data/testing/repositoryFixture';
import type { BackupManifest } from '@/domain';
import {
  createFakeBackupFiles,
  createFakeFileSharer,
  createFakeZipArchiver,
} from '@/platform/testing/fakes';

import { createBackup } from './backupService';

const DOCS = MEMORY_DOCUMENTS_URI;
const relOf = (uri: string) => uri.slice(DOCS.length + 1);
const NOW = new Date(2026, 10, 29, 14, 32).getTime();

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

const recordRow = {
  id: 'r1',
  person_id: 'p1',
  date: '2026-11-02',
  kind: 'other',
  title: 'Synthetic visit',
  symptoms: '[]',
  condition: '',
  doctor_id: null,
  facility: '',
  prescription_text: '',
  comments: '',
  follow_up_on: null,
  created_at: 1,
  updated_at: 1,
};

function attachmentRow(id: string, relPath: string, thumb: string | null) {
  return {
    id,
    record_id: 'r1',
    role: 'other',
    mime: 'image/jpeg',
    rel_path: relPath,
    thumb_rel_path: thumb,
    bytes: 11,
    sha256: 'c'.repeat(64),
    ocr_text: null,
    handwriting_likely: null,
    created_at: 1,
  };
}

function setup() {
  const port = createMemoryFileSystem();
  port.seed('attachments/p1/r1/a1.jpg', 'image-bytes');
  port.seed('thumbs/a1.jpg', 'thumb-bytes');
  const files = createFileStore(port);

  const fixture = createRepositoryFixture();
  fixture.repos.backup.replaceAll({
    person: [personRow],
    record: [recordRow],
    attachment: [
      attachmentRow('a1', 'attachments/p1/r1/a1.jpg', 'thumbs/a1.jpg'),
      // The row is here, the file is not: the backup must say so.
      attachmentRow('a2', 'attachments/p1/r1/gone.pdf', null),
    ],
  });

  const archiver = createFakeZipArchiver();
  archiver.listSource = (directoryUri) =>
    port.listFiles(relOf(directoryUri)).map((entry) => `${DOCS}/${entry.relPath}`);
  archiver.readSource = (uri) => port.contents(relOf(uri));

  const backups = createFakeBackupFiles();
  const sharer = createFakeFileSharer();

  const deps = {
    repositories: { backup: fixture.repos.backup, settings: fixture.repos.settings },
    files,
    archiver,
    backups,
    sharer,
    appVersion: '0.1.0',
    now: () => NOW,
    newId: () => 'b1',
  };
  return { port, files, fixture, archiver, backups, sharer, deps };
}

function manifestOf(
  archiver: ReturnType<typeof createFakeZipArchiver>,
  uri: string,
): BackupManifest {
  const entries = archiver.contentsOf(uri);
  if (!entries) throw new Error('the fake archiver holds no archive');
  const text = entries.get('manifest.json');
  if (!text) throw new Error('the archive has no manifest.json');
  return JSON.parse(new TextDecoder().decode(text)) as BackupManifest;
}

describe('createBackup', () => {
  it('writes a named archive with the manifest, the rows and every file that exists', async () => {
    const { archiver, deps, port, fixture } = setup();

    const result = await createBackup(deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.fileName).toBe('medical-history-backup-20261129-1432.zip');
    expect(result.value.shared).toBe(true);
    expect(result.value.summary).toMatchObject({ people: 1, records: 1, attachments: 2, files: 2 });

    const entries = archiver.contentsOf(result.value.uri);
    expect([...(entries?.keys() ?? [])].sort()).toEqual([
      'attachments/p1/r1/a1.jpg',
      'data.json',
      'manifest.json',
      'thumbs/a1.jpg',
    ]);

    const manifest = manifestOf(archiver, result.value.uri);
    expect(manifest.formatVersion).toBe(1);
    expect(manifest.schemaVersion).toBe(3);
    expect(manifest.appVersion).toBe('0.1.0');
    expect(manifest.encrypted).toBe(false);
    expect(manifest.counts).toMatchObject({ person: 1, record: 1, attachment: 2 });
    expect(manifest.dataSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(manifest.files.map((file) => file.path).sort()).toEqual([
      'attachments/p1/r1/a1.jpg',
      'thumbs/a1.jpg',
    ]);

    // The missing file is recorded, not invented and not silently dropped.
    expect(manifest.missingFiles).toEqual([
      { path: 'attachments/p1/r1/gone.pdf', table: 'attachment', id: 'a2' },
    ]);

    // The data file parses and still carries the row that lost its file.
    const dataText = entries?.get('data.json');
    const data = JSON.parse(new TextDecoder().decode(dataText)) as { attachment: unknown[] };
    expect(data.attachment).toHaveLength(2);

    // Nothing is left staged.
    expect(port.paths().filter((path) => path.startsWith('staging/'))).toEqual([]);
    fixture.close();
  });

  it('records the moment the archive was created and hands it to the share sheet', async () => {
    const { deps, sharer, fixture } = setup();

    const result = await createBackup(deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(fixture.repos.settings.getSettings().lastBackupAt).toBe(NOW);
    expect(result.value.lastBackupAt).toBe(NOW);
    expect(sharer.calls).toEqual([
      {
        uri: 'file:///fake/cache/backups/medical-history-backup-20261129-1432.zip',
        mimeType: 'application/zip',
      },
    ]);
    fixture.close();
  });

  it('clears an older archive before writing the new one', async () => {
    const { deps, backups, fixture } = setup();
    backups.files.push('medical-history-backup-20260101-0900.zip');

    await createBackup(deps);

    expect(backups.cleared).toBe(1);
    fixture.close();
  });

  it('passes a passphrase through and marks the manifest encrypted', async () => {
    const { deps, archiver, fixture } = setup();

    const result = await createBackup(deps, { passphrase: 'synthetic-passphrase' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(archiver.created[0]?.password).toBe('synthetic-passphrase');
    expect(manifestOf(archiver, result.value.uri).encrypted).toBe(true);
    fixture.close();
  });

  it('reports a share sheet that is not available without losing the archive', async () => {
    const { deps, sharer, fixture } = setup();
    sharer.available = false;

    const result = await createBackup(deps);
    expect(result.ok && result.value.shared).toBe(false);
    expect(fixture.repos.settings.getSettings().lastBackupAt).toBe(NOW);
    fixture.close();
  });

  it('cleans up and reports a friendly error when the archive cannot be written', async () => {
    const { deps, archiver, port, fixture } = setup();
    archiver.failNext('create', 'ENOSPC: no space left on device');

    const result = await createBackup(deps);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('STORAGE_FULL');

    expect(port.paths().filter((path) => path.startsWith('staging/'))).toEqual([]);
    expect(fixture.repos.settings.getSettings().lastBackupAt).toBeNull();
    fixture.close();
  });
});
