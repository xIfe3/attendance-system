import type { CourseReport, StudentReportRow } from '@app/shared';

export interface EnrolledStudent {
  studentId: string;
  matricNo: string | null;
  fullName: string;
}

export interface SessionAttendance {
  sessionId: string;
  studentId: string;
}

export function buildCourseReport(
  courseId: string,
  threshold: number,
  closedSessionIds: string[],
  enrolledStudents: EnrolledStudent[],
  records: SessionAttendance[],
): CourseReport {
  const closedSessions = new Set(closedSessionIds);
  const attendedByStudent = new Map<string, Set<string>>();

  for (const record of records) {
    if (!closedSessions.has(record.sessionId)) {
      continue;
    }
    const attendedSessions =
      attendedByStudent.get(record.studentId) ?? new Set<string>();
    attendedSessions.add(record.sessionId);
    attendedByStudent.set(record.studentId, attendedSessions);
  }

  const totalSessions = closedSessions.size;
  const rows: StudentReportRow[] = enrolledStudents.map((student) => {
    const attended = attendedByStudent.get(student.studentId)?.size ?? 0;
    const percentage = totalSessions
      ? Math.round((attended / totalSessions) * 1000) / 10
      : 0;
    return {
      studentId: student.studentId,
      matricNo: student.matricNo ?? '',
      fullName: student.fullName,
      attended,
      totalSessions,
      percentage,
      atRisk: totalSessions > 0 && percentage < threshold,
    };
  });

  return { courseId, threshold, totalSessions, rows };
}

function csvCell(value: string | number | boolean): string {
  let text = String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function courseReportCsv(report: CourseReport): string {
  const headers = [
    'matric_no',
    'full_name',
    'attended',
    'total_sessions',
    'percentage',
    'at_risk',
  ];
  const rows = report.rows.map((row) =>
    [
      row.matricNo,
      row.fullName,
      row.attended,
      row.totalSessions,
      row.percentage,
      row.atRisk,
    ]
      .map(csvCell)
      .join(','),
  );
  return [headers.map(csvCell).join(','), ...rows].join('\r\n');
}
