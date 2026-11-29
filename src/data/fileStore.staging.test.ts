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

describe('FileStore.copy', () => {
  it('copies a stored file, keeping the original, and reports bytes and hash', async () => {
    const port = createMemoryFileSystem();
    port.seed('attachments/p1/r1/a1.jpg', 'image-bytes');
    const store = createFileStore(port);

    const copied = await store.copy(
      'attachments/p1/r1/a1.jpg',
      'staging/b1/attachments/p1/r1/a1.jpg',
    );
    expect(copied.ok).toBe(true);
    if (!copied.ok) return;
    expect(copied.value.bytes).toBe('image-bytes'.length);
    expect(copied.value.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(port.paths()).toEqual([
      'attachments/p1/r1/a1.jpg',
      'staging/b1/attachments/p1/r1/a1.jpg',
    ]);
  });

  it('fails with a Result when the source is missing', async () => {
    const store = createFileStore(createMemoryFileSystem());
    const copied = await store.copy('attachments/none.jpg', 'staging/b1/attachments/none.jpg');
    expect(copied.ok).toBe(false);
    if (!copied.ok) expect(copied.error.code).toBe('FILE_WRITE_FAILED');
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
