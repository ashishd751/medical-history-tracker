/**
 * @jest-environment node
 */
import { createRepositoryFixture, recordInput } from '../testing/repositoryFixture';

describe('markReviewed', () => {
  function seeded() {
    const fixture = createRepositoryFixture();
    const created = fixture.repos.records.create(
      fixture.personId,
      recordInput({
        id: 'r1',
        medications: [
          { name: 'Syntheticmed', dose: '5 mg', source: 'ocr', reviewedAt: null },
          { name: 'Syntheticmed two', dose: '5 mg', source: 'ocr', reviewedAt: null },
        ],
        readings: [
          {
            name: 'Synthetic analyte',
            value: '10',
            unit: 'g/dL',
            source: 'ocr',
            reviewedAt: null,
          },
        ],
      }),
    );
    if (!created.ok)
      throw new Error(`fixture could not create its record: ${created.error.detail}`);
    const detail = fixture.repos.records.getDetail(fixture.personId, 'r1');
    if (!detail) throw new Error('fixture did not create its record');
    return { fixture, detail };
  }

  it('stamps a scanned medication and a scanned reading that nobody had checked', () => {
    const { fixture, detail } = seeded();
    const medicationId = detail.medications[0]?.id ?? '';
    const readingId = detail.readings[0]?.id ?? '';

    expect(
      fixture.repos.records.markReviewed(fixture.personId, {
        kind: 'medication',
        id: medicationId,
      }),
    ).toMatchObject({ ok: true, value: true });
    expect(
      fixture.repos.records.markReviewed(fixture.personId, { kind: 'reading', id: readingId }),
    ).toMatchObject({ ok: true, value: true });

    const after = fixture.repos.records.getDetail(fixture.personId, 'r1');
    expect(typeof after?.medications[0]?.reviewedAt).toBe('number');
    expect(typeof after?.readings[0]?.reviewedAt).toBe('number');
    // Only the row that was tapped changed; its neighbour is still unreviewed.
    expect(after?.medications[1]?.reviewedAt).toBeNull();
  });

  it('does nothing the second time, and never touches another person’s row (ADR-077)', () => {
    const { fixture, detail } = seeded();
    const medicationId = detail.medications[0]?.id ?? '';
    fixture.repos.records.markReviewed(fixture.personId, { kind: 'medication', id: medicationId });

    expect(
      fixture.repos.records.markReviewed(fixture.personId, {
        kind: 'medication',
        id: medicationId,
      }),
    ).toMatchObject({ ok: true, value: false });

    const stranger = fixture.repos.people.create({
      name: 'Synthetic stranger',
      dob: '1990-04-17',
      sex: 'female',
    });
    if (!stranger.ok) throw new Error('fixture could not add a second person');
    expect(
      fixture.repos.records.markReviewed(stranger.value.id, {
        kind: 'medication',
        id: medicationId,
      }),
    ).toMatchObject({ ok: true, value: false });
    // The original stamp is intact.
    const after = fixture.repos.records.getDetail(fixture.personId, 'r1');
    expect(typeof after?.medications[0]?.reviewedAt).toBe('number');
  });
});
