/**
 * Fixtures for the restore tests (Phase 5).
 *
 * A store, an archiver wired to it in both directions, a real SQLite fixture, and a way to publish a
 * **valid but semantically broken** archive so the failure paths can be tested without hand-writing
 * a manifest.
 */
import { createHash } from 'node:crypto';

import { createFileStore, type FileStore } from '@/data/fileStore';
import { createMemoryFileSystem, MEMORY_DOCUMENTS_URI } from '@/data/testing/memoryFileSystem';
import { createRepositoryFixture } from '@/data/testing/repositoryFixture';
import { BACKUP_FORMAT_VERSION, type BackupManifest, type BackupRows, countRows } from '@/domain';
import { appError } from '@/lib/errors';
import { err } from '@/lib/result';
import { createFakeZipArchiver } from '@/platform/testing/fakes';

const DOCS = MEMORY_DOCUMENTS_URI;
const relOf = (uri: string) => uri.slice(DOCS.length + 1);
const sha256 = (bytes: Uint8Array | string) =>
  createHash('sha256')
    .update(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes)
    .digest('hex');

export function personRow(id: string, name = 'Synthetic Person') {
  return {
    id,
    name,
    dob: '1990-01-01',
    sex: 'female',
    blood_type: null,
    allergies: null,
    chronic_conditions: null,
    created_at: 1,
    updated_at: 1,
  };
}

export function recordRow(id: string, personId: string, title = 'Synthetic visit') {
  return {
    id,
    person_id: personId,
    date: '2026-11-02',
    kind: 'other',
    title,
    symptoms: '["synthetic headache"]',
    condition: '',
    doctor_id: null,
    facility: '',
    prescription_text: '',
    comments: '',
    follow_up_on: null,
    created_at: 1,
    updated_at: 1,
  };
}

export function attachmentRow(id: string, recordId: string, relPath: string, thumb: string | null) {
  return {
    id,
    record_id: recordId,
    role: 'other',
    mime: 'image/jpeg',
    rel_path: relPath,
    thumb_rel_path: thumb,
    bytes: 4,
    sha256: 'e'.repeat(64),
    ocr_text: null,
    handwriting_likely: null,
    created_at: 1,
  };
}

/** A store, an archiver wired to it both ways, and a fixture database. */
export function setup() {
  const port = createMemoryFileSystem();
  const files = createFileStore(port);
  const archiver = createFakeZipArchiver();
  archiver.listSource = (directoryUri) =>
    port.listFiles(relOf(directoryUri)).map((entry) => `${DOCS}/${entry.relPath}`);
  archiver.readSource = (uri) => port.contents(relOf(uri));
  archiver.writeFile = (uri, bytes) => port.seed(relOf(uri), bytes);

  const fixture = createRepositoryFixture();
  const deps = {
    repositories: {
      backup: fixture.repos.backup,
      settings: fixture.repos.settings,
      attachments: fixture.repos.attachments,
      people: fixture.repos.people,
    },
    files,
    archiver,
    now: () => 1_800_000_000_000,
    newId: () => String(nextId++),
  };
  return { port, files, archiver, fixture, deps };
}

let nextId = 1;

/**
 * Publishes a valid archive with the given rows and files, computing the manifest the way the
 * backup service does, so a test can build an archive that is valid but semantically broken.
 */
export function craftArchive(
  archiver: ReturnType<typeof createFakeZipArchiver>,
  archiveUri: string,
  rows: BackupRows,
  files: Record<string, string> = {},
  overrides: Partial<BackupManifest> = {},
) {
  const dataText = JSON.stringify(rows);
  const entries: Record<string, string> = {
    'manifest.json': '',
    'data.json': dataText,
    ...files,
  };
  const manifest: BackupManifest = {
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: '0.1.0',
    schemaVersion: 3,
    createdAt: 1_700_000_000_000,
    encrypted: false,
    counts: countRows(rows),
    files: Object.entries(files).map(([path, text]) => ({
      path,
      bytes: new TextEncoder().encode(text).length,
      sha256: sha256(text),
    })),
    dataSha256: sha256(dataText),
    missingFiles: [],
    ...overrides,
  };
  entries['manifest.json'] = JSON.stringify(manifest);
  archiver.addArchive(archiveUri, entries);
  return manifest;
}

/** A store whose directory rename fails on the nth call, for the rollback path. */
export function failingFiles(store: FileStore, failOnCall: number): FileStore {
  let calls = 0;
  return {
    ...store,
    async moveDir(from, to) {
      calls += 1;
      if (calls === failOnCall)
        return err(appError('FILE_WRITE_FAILED', 'synthetic rename failure'));
      return store.moveDir(from, to);
    },
  };
}
