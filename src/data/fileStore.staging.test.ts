/**
 * The Phase 5 additions to the file store: reading text back and renaming a directory.
 *
 * A restore reads `manifest.json`/`data.json` out of a staging folder and swaps `attachments/` into
 * place with a directory rename, so both operations have to be real — and both have to fail as a
 * `Result`, never as a throw (ADR-030).
 */
import { createFileStore } from './fileStore';
import { createMemoryFileSystem } from './testing/memoryFileSystem';

describe('FileStore.readText', () => {
  it('reads back what writeText wrote', () => {
    const port = createMemoryFileSystem();
    const store = createFileStore(port);
    expect(store.writeText('staging/x/manifest.json', '{"formatVersion":1}').ok).toBe(true);
    const read = store.readText('staging/x/manifest.json');
    expect(read.ok && read.value).toBe('{"formatVersion":1}');
  });

  it('returns a friendly error for a missing file', () => {
    const store = createFileStore(createMemoryFileSystem());
    const read = store.readText('staging/x/nope.json');
    expect(read.ok).toBe(false);
    if (!read.ok) expect(read.error.code).toBe('FILE_NOT_FOUND');
  });
});

describe('FileStore.moveDir', () => {
  it('moves every file of a directory tree and leaves nothing behind', async () => {
    const port = createMemoryFileSystem();
    port.seed('attachments/p1/r1/a1.jpg', 'one');
    port.seed('attachments/p1/r2/a2.pdf', 'two');
    const store = createFileStore(port);

    const moved = await store.moveDir('attachments', 'staging/restore-1/old/attachments');
    expect(moved.ok).toBe(true);
    expect(port.paths()).toEqual([
      'staging/restore-1/old/attachments/p1/r1/a1.jpg',
      'staging/restore-1/old/attachments/p1/r2/a2.pdf',
    ]);
    const read = store.readText('staging/restore-1/old/attachments/p1/r2/a2.pdf');
    expect(read.ok && read.value).toBe('two');
  });

  it('refuses a destination that already exists, so a swap cannot merge two folders', async () => {
    const port = createMemoryFileSystem();
    port.seed('attachments/a.jpg', 'new');
    port.seed('staging/restore-1/attachments/b.jpg', 'old');
    const store = createFileStore(port);

    const moved = await store.moveDir('staging/restore-1/attachments', 'attachments');
    expect(moved.ok).toBe(false);
    if (!moved.ok) expect(moved.error.code).toBe('FILE_WRITE_FAILED');
    expect(port.paths()).toEqual(['attachments/a.jpg', 'staging/restore-1/attachments/b.jpg']);
  });

  it('reports a missing source as an error rather than silently doing nothing', async () => {
    const store = createFileStore(createMemoryFileSystem());
    const moved = await store.moveDir('attachments', 'staging/restore-1/attachments');
    expect(moved.ok).toBe(false);
  });
});
