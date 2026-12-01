/**
 * @jest-environment node
 */

/**
 * Killing a restore at every stage, then letting the next launch recover (ADR-061).
 *
 * `applyRestore` is run against a file store that stops the **whole process** at the chosen
 * operation: from that moment every call throws, so no rollback code can run — exactly what a
 * force-stop does. Recovery then runs on a clean store, as `sweepAttachmentsAtStartup` does before
 * the sweeper, and the end state must be entirely the old phone or entirely the archive.
 */
import type { FileStore } from '@/data/fileStore';
import { recoverInterruptedRestore } from '@/data/restoreRecovery';
import { RESTORE_COMPLETED_SETTING_KEY } from '@/domain';

import { applyRestore } from './restoreApply';
import { inspectBackup } from './restoreService';
import {
  attachmentRow,
  craftArchive,
  personRow,
  recordRow,
  setup,
} from './testing/restoreFixtures';

const ARCHIVE = 'file:///cache/pick/backup.zip';

/** The archive's rows: one person, one record, one attachment. */
const newRows = {
  person: [personRow('p1')],
  record: [recordRow('r1', 'p1')],
  attachment: [attachmentRow('a1', 'r1', 'attachments/p1/r1/a1.jpg', 'thumbs/a1.jpg')],
};

const archiveFiles = {
  'attachments/p1/r1/a1.jpg': 'new-bytes',
  'thumbs/a1.jpg': 'new-thumb',
};

const oldPaths = ['attachments/old/a1.jpg', 'thumbs/a1.jpg'];

class CrashSignal extends Error {}

interface Breaker {
  readonly op: string;
  readonly index: number;
}

/**
 * A store that dies at the `index`-th call of `op`. After the crash every call throws, so the old
 * process cannot clean anything up.
 */
function crashOn(store: FileStore, breaker: Breaker): FileStore {
  let dead = false;
  const counts = new Map<string, number>();

  const trip = (op: string): void => {
    if (dead) throw new CrashSignal(`the process is dead (${op})`);
    const count = (counts.get(op) ?? 0) + 1;
    counts.set(op, count);
    if (op === breaker.op && count === breaker.index) {
      dead = true;
      throw new CrashSignal(`killed at ${op} #${count}`);
    }
  };

  return new Proxy(store, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      const name = String(prop);
      return (...args: unknown[]) => {
        trip(name);
        return (value as (...inner: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

/** The phone before the import: old rows and old files, both folders present. */
function phoneWithOldFiles() {
  const env = setup();
  env.port.seed('attachments/old/a1.jpg', 'old-bytes');
  env.port.seed('thumbs/a1.jpg', 'old-thumb');
  env.fixture.repos.backup.replaceAll({ person: [personRow('old')] });
  craftArchive(env.archiver, ARCHIVE, newRows, archiveFiles);
  return env;
}

async function staged(env: ReturnType<typeof setup>) {
  const inspected = await inspectBackup(env.deps, { archiveUri: ARCHIVE });
  if (!inspected.ok) throw new Error(`inspection failed: ${inspected.error.code}`);
  return inspected.value;
}

/** Recovers with a clean store and a clean repository, as the next launch would. */
function recover(env: ReturnType<typeof setup>) {
  return recoverInterruptedRestore({ files: env.files, settings: env.fixture.repos.settings });
}

function expectOldPhone(env: ReturnType<typeof setup>) {
  expect(env.port.paths()).toEqual(oldPaths);
  expect(env.port.contents('attachments/old/a1.jpg')).not.toBeNull();
  expect(env.port.contents('thumbs/a1.jpg')).not.toBeNull();
  expect(env.fixture.repos.backup.readAll().person?.map((row) => row.id)).toEqual(['old']);
  expect(env.port.paths().some((path) => path.startsWith('staging/'))).toBe(false);
}

describe('a restore killed before its commit', () => {
  it('recovers the old files when the kill lands before the first rename', async () => {
    const env = phoneWithOldFiles();
    const inspected = await staged(env);

    // Nothing moved yet: the journal is down, the staging folder still holds the archive.
    await expect(
      applyRestore(
        { ...env.deps, files: crashOn(env.files, { op: 'moveDir', index: 1 }) },
        inspected,
        'replace',
      ),
    ).rejects.toBeInstanceOf(CrashSignal);
    expect(env.port.exists(`staging/restore-${inspected.restoreId}/restore-journal.json`)).toBe(
      true,
    );
    expect(env.fixture.repos.settings.getRaw(RESTORE_COMPLETED_SETTING_KEY)).toBeNull();

    const recovery = await recover(env);
    expect(recovery).toMatchObject({ examined: 1, rolledBack: 1, rolledForward: 0 });
    expectOldPhone(env);
    env.fixture.close();
  });

  it('recovers the old files when the phone’s folders had already moved aside', async () => {
    const env = phoneWithOldFiles();
    const inspected = await staged(env);

    // Third rename: both folders are parked in `old/`, neither archive folder is in place.
    await expect(
      applyRestore(
        { ...env.deps, files: crashOn(env.files, { op: 'moveDir', index: 3 }) },
        inspected,
        'replace',
      ),
    ).rejects.toBeInstanceOf(CrashSignal);

    await recover(env);
    expectOldPhone(env);
    env.fixture.close();
  });

  it('discards the archive’s folders when the kill lands mid-swap', async () => {
    const env = phoneWithOldFiles();
    const inspected = await staged(env);

    // Fourth rename: `attachments/` now holds the archive's copy, `thumbs/` has not moved yet.
    await expect(
      applyRestore(
        { ...env.deps, files: crashOn(env.files, { op: 'moveDir', index: 4 }) },
        inspected,
        'replace',
      ),
    ).rejects.toBeInstanceOf(CrashSignal);

    await recover(env);
    expectOldPhone(env);
    env.fixture.close();
  });

  it('recovers the old files when the transaction never committed', async () => {
    const env = phoneWithOldFiles();
    const inspected = await staged(env);

    // The swap finished; the process dies on the first statement of the import.
    const deps = {
      ...env.deps,
      repositories: {
        ...env.deps.repositories,
        backup: {
          ...env.deps.repositories.backup,
          replaceAll: () => {
            throw new CrashSignal('killed while writing rows');
          },
        },
      },
    };

    await expect(applyRestore(deps, inspected, 'replace')).rejects.toBeInstanceOf(CrashSignal);

    // The folders are the archive's, the rows are still the phone's, and nothing says "done".
    expect(env.port.exists('attachments/p1/r1/a1.jpg')).toBe(true);
    expect(env.fixture.repos.settings.getRaw(RESTORE_COMPLETED_SETTING_KEY)).toBeNull();

    await recover(env);
    expectOldPhone(env);
    env.fixture.close();
  });
});

describe('a restore killed after its commit', () => {
  it('keeps the new files and drops the saved ones when the marker matches', async () => {
    const env = phoneWithOldFiles();
    const inspected = await staged(env);

    // Every rename and the commit succeed; the process dies before the staging folder is cleared.
    await expect(
      applyRestore(
        { ...env.deps, files: crashOn(env.files, { op: 'removeDir', index: 1 }) },
        inspected,
        'replace',
      ),
    ).rejects.toBeInstanceOf(CrashSignal);

    expect(env.fixture.repos.settings.getRaw(RESTORE_COMPLETED_SETTING_KEY)).toContain(
      inspected.restoreId,
    );

    const recovery = await recover(env);
    expect(recovery).toMatchObject({ examined: 1, rolledForward: 1, rolledBack: 0 });

    expect(env.port.paths()).toEqual(['attachments/p1/r1/a1.jpg', 'thumbs/a1.jpg']);
    expect(new TextDecoder().decode(env.port.contents('thumbs/a1.jpg') ?? new Uint8Array())).toBe(
      'new-thumb',
    );
    expect(env.fixture.repos.backup.readAll().person?.map((row) => row.id)).toEqual(['p1']);
    env.fixture.close();
  });
});

describe('recovery when there is nothing to recover', () => {
  it('leaves a staging folder with no journal to the sweeper', async () => {
    const env = setup();
    env.port.seed('staging/restore-9/attachments/p1/r1/a1.jpg', 'leftover');

    const recovery = await recover(env);
    expect(recovery).toEqual({ examined: 0, rolledForward: 0, rolledBack: 0, leftInPlace: 0 });
    expect(env.port.exists('staging/restore-9/attachments/p1/r1/a1.jpg')).toBe(true);
    env.fixture.close();
  });

  it('keeps a folder whose journal cannot be parsed', async () => {
    const env = setup();
    env.port.seed('staging/restore-9/restore-journal.json', '{ not json');
    env.port.seed('staging/restore-9/old/attachments/old/a1.jpg', 'old-bytes');

    const recovery = await recover(env);
    expect(recovery).toMatchObject({ examined: 1, leftInPlace: 1 });
    expect(env.port.exists('staging/restore-9/old/attachments/old/a1.jpg')).toBe(true);
    env.fixture.close();
  });

  it('rolls back when the marker belongs to another restore', async () => {
    const env = phoneWithOldFiles();
    const inspected = await staged(env);
    await expect(
      applyRestore(
        { ...env.deps, files: crashOn(env.files, { op: 'moveDir', index: 3 }) },
        inspected,
        'replace',
      ),
    ).rejects.toBeInstanceOf(CrashSignal);

    env.fixture.repos.settings.setRaw(
      RESTORE_COMPLETED_SETTING_KEY,
      JSON.stringify('restore-older'),
    );

    const recovery = await recover(env);
    expect(recovery.rolledBack).toBe(1);
    expectOldPhone(env);
    env.fixture.close();
  });
});
