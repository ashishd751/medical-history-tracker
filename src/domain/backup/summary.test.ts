import { countRows, summarizeBackup } from './summary';

const HASH = 'a'.repeat(64);

describe('summarizeBackup', () => {
  it('reports people, records and attachments with the real file count and size', () => {
    const summary = summarizeBackup({ person: 2, record: 142, attachment: 318 }, [
      { path: 'attachments/a.jpg', bytes: 1000, sha256: HASH },
      { path: 'thumbs/a.jpg', bytes: 24, sha256: HASH },
      { path: 'attachments/b.pdf', bytes: 99, sha256: HASH },
    ]);
    expect(summary).toEqual({
      people: 2,
      records: 142,
      attachments: 318,
      files: 3,
      totalBytes: 1123,
    });
  });

  it('is all zeros for an empty database', () => {
    expect(summarizeBackup({}, [])).toEqual({
      people: 0,
      records: 0,
      attachments: 0,
      files: 0,
      totalBytes: 0,
    });
  });
});

describe('countRows', () => {
  it('counts each table that is present', () => {
    expect(countRows({ person: [{}, {}], record: [{}], attachment: [] })).toEqual({
      person: 2,
      record: 1,
      attachment: 0,
    });
  });
});
