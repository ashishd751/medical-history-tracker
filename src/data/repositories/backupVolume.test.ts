/**
 * @jest-environment node
 *
 * Volume and timing for a large import (Phase 5, ADR-060).
 *
 * The transaction that writes a backup runs on the JS thread and cannot be interrupted, so the
 * question is not "is it async" but "how long does it block". This measures the two halves — reading
 * everything for a backup, and writing everything for a restore — at 5,000 records with child rows,
 * and asserts a bound generous enough for CI yet tight enough to catch a regression to per-row
 * statements (the statement counter must stay small).
 */
import type { BackupRows } from '../../domain';
import { logger } from '../../lib/logger';
import { createRepositoryFixture } from '../testing/repositoryFixture';

const RECORD_COUNT = 5_000;
const READINGS_PER_RECORD = 1;

function buildRows(): BackupRows {
  const person = {
    id: 'p1',
    name: 'Synthetic Person',
    dob: '1990-01-01',
    sex: 'female',
    blood_type: null,
    allergies: null,
    chronic_conditions: null,
    created_at: 1,
    updated_at: 1,
  };

  const records = Array.from({ length: RECORD_COUNT }, (_, index) => ({
    id: `r${String(index).padStart(6, '0')}`,
    person_id: 'p1',
    date: '2026-11-02',
    kind: 'lab_test',
    title: `Synthetic panel ${index}`,
    symptoms: '["synthetic headache"]',
    condition: 'Synthetic condition',
    doctor_id: null,
    facility: 'Synthetic Clinic',
    prescription_text: '',
    comments: 'Synthetic comment',
    follow_up_on: null,
    created_at: 1,
    updated_at: 1,
  }));

  const readings = records.flatMap((record, index) =>
    Array.from({ length: READINGS_PER_RECORD }, (_, offset) => ({
      id: `t${String(index).padStart(6, '0')}-${offset}`,
      record_id: record.id,
      name: `Synthetic marker ${offset}`,
      value: '5.4',
      numeric_value: 5.4,
      unit: 'mg/dL',
      ref_low: 1,
      ref_high: 10,
      flag: 'normal',
      source: 'manual',
      reviewed_at: null,
    })),
  );

  return { person: [person], record: records, test_result: readings };
}

describe('a 5,000-record backup', () => {
  it('reads and restores inside the accepted block time', () => {
    const rows = buildRows();
    const fixture = createRepositoryFixture();
    const before = fixture.database.statementCount();

    const writeStart = performance.now();
    const written = fixture.repos.backup.replaceAll(rows);
    const writeMs = performance.now() - writeStart;
    expect(written.ok).toBe(true);
    const writeStatements = fixture.database.statementCount() - before;

    const readStart = performance.now();
    const read = fixture.repos.backup.readAll();
    const readMs = performance.now() - readStart;

    expect(read.record).toHaveLength(RECORD_COUNT);
    expect(read.test_result).toHaveLength(RECORD_COUNT * READINGS_PER_RECORD);

    // Batched inserts: ~200 rows per statement, so a few dozen statements, never thousands.
    expect(writeStatements).toBeLessThan(200);
    expect(writeMs).toBeLessThan(10_000);
    expect(readMs).toBeLessThan(5_000);

    // Recorded so a run of the suite leaves the measured numbers in the log (ADR-060).
    logger.info('Backup volume measured', {
      records: RECORD_COUNT,
      writeMs: Math.round(writeMs),
      readMs: Math.round(readMs),
      statements: writeStatements,
    });

    fixture.close();
  });
});
