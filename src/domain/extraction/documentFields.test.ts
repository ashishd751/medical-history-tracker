/**
 * @jest-environment node
 */
import {
  isBareFacilityWord,
  parseFacility,
  parsePatientName,
  readBloodGroup,
  readDate,
  readDoctorName,
  readFacilityName,
  readPatientName,
} from './documentFields';

describe('readDate', () => {
  it('prefers day-first for an ambiguous numeric date', () => {
    expect(readDate('Date : 07/03/2025')).toBe('2025-03-07');
    expect(readDate('05-11-2026')).toBe('2026-11-05');
  });

  it('accepts month-first when the first number cannot be a day', () => {
    expect(readDate('11/25/2026')).toBe('2026-11-25');
  });

  it('reads ISO and named months', () => {
    expect(readDate('Reported 2026-11-02')).toBe('2026-11-02');
    expect(readDate('02 Nov 2026')).toBe('2026-11-02');
    expect(readDate('Nov 2, 2026')).toBe('2026-11-02');
  });

  it('reads the day-first named-month form laboratories print', () => {
    // Laboratories print "Collected : 14/Mar/2025 09:20"; the collection time used to defeat the read.
    expect(readDate('Collected : 14/Mar/2025 09:20')).toBe('2025-03-14');
    expect(readDate('02-Nov-2026')).toBe('2026-11-02');
  });

  it('rejects a date the calendar does not have', () => {
    expect(readDate('31/02/2026')).toBeNull();
    expect(readDate('2026-13-02')).toBeNull();
  });

  it('is null when there is no date', () => {
    expect(readDate('Hemoglobin 13.5 g/dL')).toBeNull();
  });
});

describe('readBloodGroup', () => {
  it('reads the printed spellings', () => {
    expect(readBloodGroup('Blood Group : O Positive')).toBe('O+');
    expect(readBloodGroup('Blood group O +ve')).toBe('O+');
    expect(readBloodGroup('BLOOD TYPE AB-')).toBe('AB-');
    expect(readBloodGroup('Blood group A negative')).toBe('A-');
  });

  it('needs the words "blood group", so a random O does not become one', () => {
    expect(readBloodGroup('Group O')).toBeNull();
    expect(readBloodGroup('Vitamin O 5 mg')).toBeNull();
  });

  it('needs a sign, because a group without one is not a type', () => {
    expect(readBloodGroup('Blood Group : O')).toBeNull();
  });
});

describe('readDoctorName', () => {
  it('keeps the Dr prefix and drops credentials', () => {
    expect(readDoctorName('Dr. A. Synthetic, MD')).toBe('Dr. A. Synthetic');
    expect(readDoctorName('Dr B Synthetic MBBS')).toBe('Dr. B Synthetic');
  });

  it('does not invent a doctor from another line', () => {
    expect(readDoctorName('Synthetic Diagnostics Laboratory')).toBeNull();
    expect(readDoctorName('Doctor advised rest')).toBeNull();
  });
});

describe('readFacilityName', () => {
  it('reads a letterhead and drops the address', () => {
    expect(readFacilityName('Synthetic Diagnostics Laboratory, 1 Example Road')).toBe(
      'Synthetic Diagnostics Laboratory',
    );
    expect(readFacilityName('Example City Hospital')).toBe('Example City Hospital');
  });

  it('ignores a line that only mentions a laboratory', () => {
    expect(readFacilityName('Reference range as per laboratory method')).toBeNull();
    expect(readFacilityName('Lab')).toBeNull();
  });
});

describe('readPatientName', () => {
  it('reads the patient line and stops at the next column', () => {
    expect(readPatientName('Patient Name : Synthetic Person')).toBe('Synthetic Person');
    expect(readPatientName('Patient Name : Synthetic Person   Age/Sex : 42/F')).toBe(
      'Synthetic Person',
    );
  });

  it('never captures the doctor', () => {
    expect(readPatientName('Dr. A. Synthetic')).toBeNull();
  });

  it('never captures the employer or the test name printed beside it', () => {
    expect(readPatientName('Client Name : Synthetic Employer')).toBeNull();
    expect(readPatientName('Test Name : Synthetic Marker')).toBeNull();
  });
});

describe('the header fields a real letterhead splits over two lines', () => {
  it('reads the name from the line under a bare `Name` label', () => {
    const lines = [
      { text: 'Patient Information', page: 1, confidence: 0.95, bounds: null },
      { text: 'Name', page: 1, confidence: 0.95, bounds: null },
      { text: ': Mr. Synthetic Person', page: 1, confidence: 0.95, bounds: null },
    ];
    expect(parsePatientName(lines, 'apple-vision')?.value).toBe('Synthetic Person');
  });

  it('rejects a bare `DIAGNOSTICS®` instead of showing it as the facility', () => {
    expect(readFacilityName('DIAGNOSTICS®')).toBeNull();
    expect(isBareFacilityWord('DIAGNOSTICS®')).toBe(true);
  });

  it('joins a letterhead the engine split in two, and drops the trademark sign', () => {
    const lines = [
      { text: 'SYNTHETIC', page: 1, confidence: 0.95, bounds: null },
      { text: 'DIAGNOSTICS®', page: 1, confidence: 0.95, bounds: null },
    ];
    expect(parseFacility(lines, 'apple-vision')?.value).toBe('SYNTHETIC DIAGNOSTICS');
  });

  it('does not join a bare word to the previous line unless it is a name', () => {
    const lines = [
      { text: 'Result', page: 1, confidence: 0.95, bounds: null },
      { text: 'Laboratory', page: 1, confidence: 0.95, bounds: null },
    ];
    // "Result Laboratory" is not a letterhead; leaving it blank beats inventing one.
    expect(parseFacility(lines, 'apple-vision')).toBeNull();
  });

  it('rejects a corporate registration footer that happens to contain a keyword', () => {
    expect(
      readFacilityName('Reg. & Corp. Office: Synthetic Diagnostics Limited), 3rd Floor'),
    ).toBeNull();
  });

  it('rejects the laboratory’s placeholder reference doctor', () => {
    expect(readDoctorName('Dr.SELF')).toBeNull();
    expect(readDoctorName('Dr. A. Synthetic')).toBe('Dr. A. Synthetic');
  });
});
