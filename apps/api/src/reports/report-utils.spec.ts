import { buildCourseReport, courseReportCsv } from './report-utils';

describe('buildCourseReport', () => {
  it('calculates attendance percentages and marks only students below threshold at risk', () => {
    const report = buildCourseReport(
      'course-1',
      75,
      ['session-1', 'session-2'],
      [
        {
          studentId: 'student-1',
          matricNo: 'GO/00001/CSC',
          fullName: 'Ada Okafor',
        },
        {
          studentId: 'student-2',
          matricNo: 'GO/00002/CSC',
          fullName: 'Emeka Nwosu',
        },
      ],
      [
        { sessionId: 'session-1', studentId: 'student-1' },
        { sessionId: 'session-2', studentId: 'student-1' },
        { sessionId: 'session-1', studentId: 'student-2' },
      ],
    );

    expect(report.totalSessions).toBe(2);
    expect(report.rows).toEqual([
      expect.objectContaining({ attended: 2, percentage: 100, atRisk: false }),
      expect.objectContaining({ attended: 1, percentage: 50, atRisk: true }),
    ]);
  });

  it('keeps all students out of the at-risk list before any session has closed', () => {
    const report = buildCourseReport(
      'course-1',
      75,
      [],
      [{ studentId: 'student-1', matricNo: null, fullName: 'Ada Okafor' }],
      [],
    );

    expect(report.rows[0]).toMatchObject({
      matricNo: '',
      totalSessions: 0,
      percentage: 0,
      atRisk: false,
    });
  });

  it('deduplicates attendance by student and session', () => {
    const report = buildCourseReport(
      'course-1',
      75,
      ['session-1'],
      [
        {
          studentId: 'student-1',
          matricNo: 'GO/00001/CSC',
          fullName: 'Ada Okafor',
        },
      ],
      [
        { sessionId: 'session-1', studentId: 'student-1' },
        { sessionId: 'session-1', studentId: 'student-1' },
        { sessionId: 'other-session', studentId: 'student-1' },
      ],
    );

    expect(report.rows[0]).toMatchObject({ attended: 1, percentage: 100 });
  });
});

describe('courseReportCsv', () => {
  it('quotes CSV fields and neutralizes spreadsheet formulas', () => {
    const csv = courseReportCsv({
      courseId: 'course-1',
      threshold: 75,
      totalSessions: 1,
      rows: [
        {
          studentId: 'student-1',
          matricNo: 'GO/00001/CSC',
          fullName: '=HYPERLINK("https://example.test","open")',
          attended: 1,
          totalSessions: 1,
          percentage: 100,
          atRisk: false,
        },
      ],
    });

    expect(csv).toContain(
      '"GO/00001/CSC","\'=HYPERLINK(""https://example.test"",""open"")"',
    );
  });
});
