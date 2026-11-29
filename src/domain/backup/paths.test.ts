import { archiveRootOf, isSafeArchivePath } from './paths';

describe('isSafeArchivePath', () => {
  it.each([
    'attachments/0190a1b2-0000-7000-8000-000000000001/0190a1b2-0000-7000-8000-000000000002/scan.pdf',
    'thumbs/0190a1b2-0000-7000-8000-000000000002.jpg',
    'data.json',
    'manifest.json',
  ])('accepts the paths the app itself writes: %s', (path) => {
    expect(isSafeArchivePath(path)).toBe(true);
  });

  it.each([
    ['../evil', 'a parent segment'],
    ['attachments/../../etc/passwd', 'a traversal in the middle'],
    ['/etc/passwd', 'an absolute POSIX path'],
    ['C:\\Windows\\system.ini', 'a Windows drive letter'],
    ['attachments\\..\\evil.pdf', 'a backslash separator'],
    ['', 'an empty path'],
    ['attachments//file.pdf', 'an empty segment'],
    ['./attachments/file.pdf', 'a leading dot segment'],
    ['attachments/./file.pdf', 'a dot segment'],
    ['attachments/', 'a directory entry'],
    ['.', 'the current directory'],
    ['..', 'the parent directory'],
    ['...', 'a segment of only dots'],
    ['attachments/file.pdf\u0000', 'a null byte'],
    ['attachments/%2e%2e/evil.pdf', 'an encoded traversal'],
    ['attachments/file name.pdf', 'a space outside the whitelist'],
  ])('rejects %s (%s)', (path) => {
    expect(isSafeArchivePath(path)).toBe(false);
  });

  it('rejects non-strings and over-long paths', () => {
    expect(isSafeArchivePath(undefined)).toBe(false);
    expect(isSafeArchivePath(42)).toBe(false);
    expect(isSafeArchivePath(`attachments/${'a'.repeat(600)}.pdf`)).toBe(false);
  });

  it('rejects a path with too many segments', () => {
    const deep = Array.from({ length: 13 }, (_, index) => `d${index}`).join('/');
    expect(isSafeArchivePath(deep)).toBe(false);
  });

  it('names the first segment', () => {
    expect(archiveRootOf('attachments/a/b.pdf')).toBe('attachments');
    expect(archiveRootOf('manifest.json')).toBe('manifest.json');
  });
});
