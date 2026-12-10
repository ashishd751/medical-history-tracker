/**
 * @jest-environment node
 */
/**
 * Erasing everything (P10).
 *
 * The two things that can go wrong are tested here: a row left behind (the tables must all be empty
 * and the search index must have no matches), and a file folder left behind (the service asks the
 * app-data capability to delete every directory, and reports the file count it saw).
 */
import { eraseAllRows } from '@/data/erase';
import type { FileStore } from '@/data/fileStore';
import { createRepositoryFixture, recordInput } from '@/data/testing/repositoryFixture';

import { createEraseDataService } from './eraseDataService';

function countRows(fixture: ReturnType<typeof createRepositoryFixture>): Record<string, number> {
  const tables = [
    'person',
    'record',
    'medication',
    'test_result',
    'measurement',
    'doctor',
    'attachment',
    'app_setting',
  ];
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const row = fixture.database.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
    counts[table] = Number(row?.n ?? -1);
  }
  return counts;
}

function ftsMatches(fixture: ReturnType<typeof createRepositoryFixture>, term: string): number {
  const row = fixture.database.raw
    .prepare('SELECT COUNT(*) AS n FROM record_fts WHERE record_fts MATCH ?')
    .get(term);
  return Number(row?.n ?? -1);
}

describe('eraseAllRows', () => {
  it('empties every table and the search index', () => {
    const fixture = createRepositoryFixture();
    fixture.repos.records.create(
      fixture.personId,
      recordInput({ symptoms: ['synthetic headache'], title: 'Synthetic visit' }),
    );
    expect(ftsMatches(fixture, 'headache')).toBe(1);

    eraseAllRows(fixture.database.db);

    expect(countRows(fixture)).toEqual({
      person: 0,
      record: 0,
      medication: 0,
      test_result: 0,
      measurement: 0,
      doctor: 0,
      attachment: 0,
      app_setting: 0,
    });
    // The index is rebuilt rather than left with rows pointing at rowids that no longer exist.
    expect(ftsMatches(fixture, 'headache')).toBe(0);
  });
});

describe('createEraseDataService', () => {
  function deps(overrides: Partial<Parameters<typeof createEraseDataService>[0]> = {}) {
    const files = {
      listFiles: (dir: string) =>
        dir === 'attachments' ? [{ name: 'a.webp' }, { name: 'b.webp' }] : [],
    } as unknown as FileStore;
    return {
      eraseRows: jest.fn(),
      files,
      appData: { eraseAll: jest.fn(async () => ['attachments']) },
      onErased: jest.fn(),
      ...overrides,
    };
  }

  it('erases the rows, removes the files, reports the file count and refreshes the session', () => {
    const input = deps();
    const service = createEraseDataService(input);

    const result = service.eraseAll();

    expect(result.ok).toBe(true);
    expect(result.ok && result.value.removedFiles).toBe(2);
    expect(input.eraseRows).toHaveBeenCalledTimes(1);
    expect(input.appData.eraseAll).toHaveBeenCalledTimes(1);
    expect(input.onErased).toHaveBeenCalledTimes(1);
  });

  it('leaves the files alone when the transaction fails', () => {
    const input = deps({
      eraseRows: jest.fn(() => {
        throw new Error('disk full');
      }),
    });
    const service = createEraseDataService(input);

    const result = service.eraseAll();

    expect(result.ok).toBe(false);
    expect(input.appData.eraseAll).not.toHaveBeenCalled();
    expect(input.onErased).not.toHaveBeenCalled();
  });
});
