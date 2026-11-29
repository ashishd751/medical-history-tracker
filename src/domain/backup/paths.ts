/**
 * Zip entry safety (Phase 5, ADR-055).
 *
 * A backup is a file a user can be sent, so every path inside it is hostile input. Nothing from an
 * archive is ever joined onto a directory before it has passed this check: `../../etc/passwd`,
 * an absolute POSIX path, a Windows drive letter and an encoded traversal are all rejected, and the
 * caller only ever writes to a path this module has approved.
 *
 * The rule is a whitelist rather than a blacklist: every path the app itself produces
 * (`attachments/<uuid>/<uuid>/<uuid>.<ext>`, `thumbs/<uuid>.jpg`) matches
 * `[A-Za-z0-9._-]+` per segment, so anything else is treated as malformed.
 */

export const MAX_ARCHIVE_PATH_LENGTH = 512;
export const MAX_ARCHIVE_PATH_SEGMENTS = 12;

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;

/** True when `path` is a relative, plain, traversal-free path of safe characters. */
export function isSafeArchivePath(path: unknown): path is string {
  if (typeof path !== 'string') return false;
  if (path.length === 0 || path.length > MAX_ARCHIVE_PATH_LENGTH) return false;
  if (path.startsWith('/') || path.endsWith('/')) return false;
  if (path.includes('\\') || path.includes(':')) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  // `%2e%2e` and friends only become dangerous if some later layer decodes them; refuse now.
  if (/%2e|%2f|%5c/i.test(path)) return false;

  const segments = path.split('/');
  if (segments.length > MAX_ARCHIVE_PATH_SEGMENTS) return false;
  return segments.every(
    (segment) =>
      segment.length > 0 &&
      segment !== '.' &&
      segment !== '..' &&
      SAFE_SEGMENT.test(segment) &&
      // A segment of only dots is `..` spelled differently once trailing characters are stripped
      // by a careless layer; there is no legitimate file the app writes with that name.
      !/^\.+$/.test(segment),
  );
}

/** The first segment of a safe path, used to decide whether it is an attachment or a thumbnail. */
export function archiveRootOf(path: string): string {
  const slash = path.indexOf('/');
  return slash === -1 ? path : path.slice(0, slash);
}
