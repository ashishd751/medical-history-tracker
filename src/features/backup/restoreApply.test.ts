/**
 * Applying an inspected archive: a full round trip, Replace, Merge, and the rollback paths.
 *
 * The promise under test is the one that matters most: after a failed import the database and the
 * files are exactly what they were before.
 */
import { MEMORY_DOCUMENTS_URI } from '@/data/testing/memoryFileSystem';
import { createFakeBackupFiles, createFakeFileSharer } from '@/platform/testing/fakes';

import { createBackup } from './backupService';
import { applyRestore } from './restoreApply';
import { inspectBackup } from './restoreService';
import {
  attachmentRow,
  craftArchive,
  failingFiles,
  personRow,
  recordRow,
  setup,
} from './testing/restoreFixtures';

const ARCHIVE = 'file:///cache/pick/backup.zip';
const NOW = new Date(2026, 10, 29, 14, 32).getTime();

const rows = {
  person: [personRow('p1')],
  record: [recordRow('r1', 'p1')],
  attachment: [attachmentRow('a1', 'r1', 'attachments/p1/r1/a1.jpg', 'thumbs/a1.jpg')],
};

async function inspect(deps: Parameters<typeof inspectBackup>[0], uri = ARCHIVE) {
  const inspected = await inspectBackup(deps, { archiveUri: uri });
  if (!inspected.ok) throw new Error(`inspection failed: ${inspected.error.code}`);
  return inspected.value;
}

describe('a full round trip', () => {
  it('restores every table and every file byte for byte into an empty database', async () => {
    const source = setup();
    source.port.seed('attachments/p1/r1/a1.jpg', 'image-bytes');
    source.port.seed('thumbs/a1.jpg', 'thumb-bytes');
    source.fixture.repos.backup.replaceAll(rows);
    source.fixture.repos.settings.updateSettings({ onboardedAt: 1_700_000_000_000 });

    const created = await createBackup({
      repositories: {
        backup: source.fixture.repos.backup,
        settings: source.fixture.repos.settings,
      },
      files: source.files,
      archiver: source.archiver,
      backups: createFakeBackupFiles(),
      sharer: createFakeFileSharer(),
      appVersion: '0.1.0',
      now: () => NOW,
      newId: () => 'b1',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // A second phone: its own database and its own documents directory.
    const target = setup();
    source.archiver.writeFile = (uri, bytes) =>
      target.port.seed(uri.slice(MEMORY_DOCUMENTS_URI.length + 1), bytes);
    const restoreDeps = { ...target.deps, archiver: source.archiver };

    const inspected = await inspect(restoreDeps, created.value.uri);
    const applied = await applyRestore(restoreDeps, inspected, 'replace');
    expect(applied.ok).toBe(true);

    const before = source.fixture.repos.backup.readAll();
    const after = target.fixture.repos.backup.readAll();
    expect(after).toEqual(before);

    for (const path of source.port.paths()) {
      const [from, to] = [await source.files.hash(path), await target.files.hash(path)];
      expect({ path, hash: to.ok && to.value }).toEqual({ path, hash: from.ok && from.value });
    }

    // And the settings an import owns afterwards.
    const settings = target.fixture.repos.settings.getSettings();
    expect(settings.activePersonId).toBe('p1');
    expect(settings.onboardedAt).toBe(1_700_000_000_000);
    expect(settings.lastBackupAt).toBe(inspected.manifest.createdAt);

    source.fixture.close();
    target.fixture.close();
  });
});

describe('replace', () => {
  it('brings back a record the user deleted after the backup', async () => {
    const { archiver, deps, port, fixture } = setup();
    port.seed('attachments/p1/r1/a1.jpg', 'image-bytes');
    port.seed('thumbs/a1.jpg', 'thumb-bytes');
    craftArchive(archiver, ARCHIVE, rows, {
      'attachments/p1/r1/a1.jpg': 'image-bytes',
      'thumbs/a1.jpg': 'thumb-bytes',
    });

    const second = recordRow('r2', 'p1', 'Synthetic later visit');
    fixture.repos.backup.replaceAll({
      ...rows,
      record: [...rows.record, second],
    });
    expect(fixture.repos.backup.counts().record).toBe(2);

    // The delete the user regrets.
    fixture.repos.backup.replaceAll(rows);
    expect(fixture.repos.backup.counts().record).toBe(1);

    const applied = await applyRestore(deps, await inspect(deps), 'replace');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.mode).toBe('replace');
    expect(fixture.repos.backup.counts().record).toBe(1);
    expect(fixture.repos.backup.readAll().record?.map((row) => row.id)).toEqual(['r1']);

    // The archive's files are in place and the staging folder is gone.
    expect(port.paths().sort()).toEqual(['attachments/p1/r1/a1.jpg', 'thumbs/a1.jpg']);
    fixture.close();
  });

  it('leaves the old database and the old files when an insert fails', async () => {
    const { archiver, deps, port, fixture } = setup();
    port.seed('attachments/old/a1.jpg', 'old-bytes');
    fixture.repos.backup.replaceAll({ person: [personRow('old')] });

    // A record whose person is not in the archive: validation accepts the shape, SQLite refuses the
    // insert, and the whole transaction must unwind.
    craftArchive(
      archiver,
      ARCHIVE,
      {
        person: [personRow('p1')],
        record: [recordRow('r1', 'nowhere')],
      },
      { 'attachments/p1/r1/a1.jpg': 'new-bytes' },
    );

    const applied = await applyRestore(deps, await inspect(deps), 'replace');
    expect(applied.ok).toBe(false);
    if (!applied.ok) expect(applied.error.code).toBe('DB_FAILURE');

    expect(fixture.repos.backup.readAll().person?.map((row) => row.id)).toEqual(['old']);
    expect(port.paths()).toEqual(['attachments/old/a1.jpg']);
    expect(port.contents('attachments/old/a1.jpg')).not.toBeNull();
    fixture.close();
  });

  it('puts the old attachment folders back when a directory rename fails', async () => {
    const { archiver, deps, port, fixture } = setup();
    port.seed('attachments/old/a1.jpg', 'old-bytes');
    fixture.repos.backup.replaceAll({ person: [personRow('old')] });
    craftArchive(archiver, ARCHIVE, rows, { 'attachments/p1/r1/a1.jpg': 'new-bytes' });

    const inspected = await inspect(deps);
    // Fail the second rename: the old folder has moved aside, the new one cannot take its place.
    const applied = await applyRestore(
      { ...deps, files: failingFiles(deps.files, 2) },
      inspected,
      'replace',
    );

    expect(applied.ok).toBe(false);
    expect(fixture.repos.backup.readAll().person?.map((row) => row.id)).toEqual(['old']);
    expect(port.paths()).toEqual(['attachments/old/a1.jpg']);
    fixture.close();
  });
});

describe('merge', () => {
  it('adds only the rows and files the phone does not have', async () => {
    const { archiver, deps, port, fixture } = setup();
    // The phone already holds the person and the first record.
    port.seed('attachments/p1/r1/a1.jpg', 'image-bytes');
    fixture.repos.backup.replaceAll(rows);

    craftArchive(
      archiver,
      ARCHIVE,
      {
        person: [personRow('p1')],
        record: [recordRow('r1', 'p1'), recordRow('r2', 'p1', 'Synthetic second visit')],
        attachment: [
          attachmentRow('a1', 'r1', 'attachments/p1/r1/a1.jpg', null),
          attachmentRow('a2', 'r2', 'attachments/p1/r2/a2.jpg', null),
        ],
      },
      {
        'attachments/p1/r1/a1.jpg': 'image-bytes',
        'attachments/p1/r2/a2.jpg': 'second-bytes',
      },
    );

    const applied = await applyRestore(deps, await inspect(deps), 'merge');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    expect(applied.value).toMatchObject({ mode: 'merge', addedRows: 2, skippedRows: 3 });
    expect(fixture.repos.backup.counts().record).toBe(2);
    expect(fixture.repos.backup.counts().attachment).toBe(2);
    // Only the new row's file was copied; the skipped row kept the file it already had.
    expect(port.paths().sort()).toEqual(['attachments/p1/r1/a1.jpg', 'attachments/p1/r2/a2.jpg']);
    fixture.close();
  });

  it('rolls back the rows and the copied files when the merge fails', async () => {
    const { archiver, deps, port, fixture } = setup();
    fixture.repos.backup.replaceAll({ person: [personRow('old')] });

    craftArchive(
      archiver,
      ARCHIVE,
      {
        person: [personRow('p1')],
        record: [recordRow('r1', 'nowhere')],
        attachment: [attachmentRow('a1', 'nowhere', 'attachments/p1/r1/a1.jpg', null)],
      },
      { 'attachments/p1/r1/a1.jpg': 'new-bytes' },
    );

    const applied = await applyRestore(deps, await inspect(deps), 'merge');
    expect(applied.ok).toBe(false);
    expect(fixture.repos.backup.readAll().person?.map((row) => row.id)).toEqual(['old']);
    expect(port.paths()).toEqual([]);
    fixture.close();
  });
});
