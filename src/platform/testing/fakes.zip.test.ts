/**
 * The fake archiver, tested as a test double must be: it has to model a real zip closely enough that
 * a service test proves something. Nothing here loads a native module.
 */
import { createFakeZipArchiver } from './fakes';

describe('createFakeZipArchiver', () => {
  it('lists the entries of an archive a test published', async () => {
    const fake = createFakeZipArchiver();
    fake.addArchive('file:///cache/pick/backup.zip', {
      'manifest.json': '{"formatVersion":1}',
      'data.json': '{"person":[]}',
      'attachments/p1/r1/a1.jpg': new Uint8Array([1, 2, 3]),
    });

    const entries = await fake.list('file:///cache/pick/backup.zip');
    expect(entries.map((entry) => entry.path).sort()).toEqual([
      'attachments/p1/r1/a1.jpg',
      'data.json',
      'manifest.json',
    ]);
    expect(entries.find((entry) => entry.path === 'data.json')?.bytes).toBe('{"person":[]}'.length);
    expect(await fake.isEncrypted('file:///cache/pick/backup.zip')).toBe(false);
  });

  it('writes extracted entries through the injected file writer', async () => {
    const written: { uri: string; bytes: Uint8Array }[] = [];
    const fake = createFakeZipArchiver();
    fake.writeFile = (uri, bytes) => written.push({ uri, bytes });
    fake.addArchive('file:///cache/pick/backup.zip', { 'manifest.json': '{"a":1}' });

    await fake.extractAll('file:///cache/pick/backup.zip', 'file:///docs/staging/restore-1');

    expect(written).toHaveLength(1);
    expect(written[0]?.uri).toBe('file:///docs/staging/restore-1/manifest.json');
    expect(new TextDecoder().decode(written[0]?.bytes)).toBe('{"a":1}');
  });

  it('builds an archive from the source directory it is given', async () => {
    const files = new Map([
      ['file:///docs/staging/b1/manifest.json', new TextEncoder().encode('{}')],
      ['file:///docs/staging/b1/attachments/p1/r1/a1.jpg', new Uint8Array([9])],
    ]);
    const fake = createFakeZipArchiver();
    fake.listSource = (directoryUri) =>
      [...files.keys()].filter((uri) => uri.startsWith(`${directoryUri}/`));
    fake.readSource = (uri) => files.get(uri) ?? null;

    await fake.create('file:///cache/backups/out.zip', 'file:///docs/staging/b1');

    expect([...(fake.contentsOf('file:///cache/backups/out.zip')?.keys() ?? [])].sort()).toEqual([
      'attachments/p1/r1/a1.jpg',
      'manifest.json',
    ]);
    expect(fake.created).toEqual([
      {
        archiveUri: 'file:///cache/backups/out.zip',
        sourceDirectoryUri: 'file:///docs/staging/b1',
      },
    ]);
  });

  it('records a password so the encrypted path can be asserted', async () => {
    const fake = createFakeZipArchiver();
    await fake.create('file:///cache/backups/out.zip', 'file:///docs/staging/b1', {
      password: 'synthetic-passphrase',
    });
    expect(fake.created[0]?.password).toBe('synthetic-passphrase');
    expect(await fake.isEncrypted('file:///cache/backups/out.zip')).toBe(true);
  });

  it('fails the next call on demand, once', async () => {
    const fake = createFakeZipArchiver();
    fake.addArchive('file:///cache/pick/backup.zip', { 'manifest.json': '{}' });
    fake.failNext('list', 'corrupt archive');

    await expect(fake.list('file:///cache/pick/backup.zip')).rejects.toThrow('corrupt archive');
    await expect(fake.list('file:///cache/pick/backup.zip')).resolves.toHaveLength(1);
  });

  it('rejects a missing archive rather than pretending it is empty', async () => {
    const fake = createFakeZipArchiver();
    await expect(fake.list('file:///cache/pick/none.zip')).rejects.toThrow('No such archive');
  });
});
