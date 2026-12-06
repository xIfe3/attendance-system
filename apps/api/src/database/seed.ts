import { randomBytes, scryptSync } from 'node:crypto';
import { eq, sql as drizzleSql } from 'drizzle-orm';
import { db, sql } from './client';
import { courses, enrollments, users } from './schema';

const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';
const studentNames = [
  'Adaeze Okafor',
  'Chinedu Nwosu',
  'Ifeoma Okeke',
  'Emeka Eze',
  'Amara Nnamani',
  'Somtochukwu Oji',
  'Uchechi Obi',
  'Kelechi Madu',
  'Chika Ude',
  'Obinna Ekwueme',
  'Nneka Anozie',
  'Ebube Chukwu',
  'Chioma Nwachukwu',
  'Ogechi Nwankwo',
  'Ikenna Okoro',
  'Ngozi Ezeani',
  'Chisom Nwosu',
  'Nkemdilim Umeh',
  'Amarachi Mba',
  'Chukwudi Onah',
  'Zainab Musa',
  'Amina Bello',
  'Ibrahim Abdullahi',
  'Fatima Yusuf',
  'Tunde Adeyemi',
  'Adeola Balogun',
  'Ayomide Akinola',
  'Nneoma Okafor',
  'Olamide Fashola',
  'Hassan Ibrahim',
  'Samuel Okorie',
  'Grace Ezenwa',
  'Favour Nwafor',
  'Daniel Onoh',
  'Esther Ndukwe',
  'David Nnamdi',
  'Blessing Amadi',
  'Kelvin Udeh',
  'Vivian Ugwu',
  'Michael Onwudiwe',
  'Chiamaka Eneh',
  'Adaobi Ibe',
  'Joshua Mbanefo',
  'Precious Okorie',
  'Oluchi Nwafor',
  'Benjamin Eze',
  'Nkiru Obasi',
  'Josephine Anya',
  'Nnedi Ugo',
  'Onyekachi Anene',
  'Aisha Abubakar',
  'Maryam Umar',
  'Peter Nwachukwu',
  'Chisara Mbah',
  'Emmanuel Ogbonna',
  'Rita Nnebe',
  'Tobiloba Adebayo',
  'Nnamdi Eze',
  'Rose Iroegbu',
  'Chukwuemeka Alozie',
];

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const key = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${key}`;
}

async function main() {
  if (SEED_PASSWORD.length < 12) {
    throw new Error('SEED_PASSWORD must be at least 12 characters.');
  }

  const passwordHash = hashPassword(SEED_PASSWORD);

  await db.transaction(async (tx) => {
    const lecturerRows = [
      { email: 'lecturer1@gouni.edu.ng', fullName: 'Dr Ada Okafor' },
      { email: 'lecturer2@gouni.edu.ng', fullName: 'Prof Emeka Nwosu' },
    ];

    await tx
      .insert(users)
      .values(
        lecturerRows.map((lecturer) => ({
          ...lecturer,
          matricNo: null,
          passwordHash,
          role: 'lecturer' as const,
        })),
      )
      .onConflictDoNothing();

    const lecturerIds = await Promise.all(
      ['lecturer1@gouni.edu.ng', 'lecturer2@gouni.edu.ng'].map(
        async (email) => {
          const [lecturer] = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, email));
          return lecturer.id;
        },
      ),
    );

    await tx
      .insert(users)
      .values({
        email: 'admin@gouni.edu.ng',
        fullName: 'System Administrator',
        matricNo: null,
        passwordHash,
        role: 'admin',
      })
      .onConflictDoNothing();

    const courseRows = [
      {
        courseCode: 'CSC201',
        title: 'Data Structures',
        lecturerId: lecturerIds[0],
      },
      {
        courseCode: 'CSC301',
        title: 'Database Systems',
        lecturerId: lecturerIds[1],
      },
      {
        courseCode: 'CSC401',
        title: 'Software Engineering',
        lecturerId: lecturerIds[0],
      },
    ];

    await tx.insert(courses).values(courseRows).onConflictDoNothing();

    const courseIds = await Promise.all(
      courseRows.map(async (course) => {
        const [row] = await tx
          .select({ id: courses.id })
          .from(courses)
          .where(eq(courses.courseCode, course.courseCode));
        return row.id;
      }),
    );

    const students: Array<{
      matricNo: string;
      email: string;
      fullName: string;
      passwordHash: string;
      role: 'student';
    }> = [];
    for (let index = 1; index <= 60; index += 1) {
      const matricNo = `GO/${String(index).padStart(5, '0')}/CSC`;
      students.push({
        matricNo,
        email: `${matricNo.replaceAll('/', '.').toLowerCase()}@student.gouni.edu.ng`,
        fullName: studentNames[index - 1],
        passwordHash,
        role: 'student' as const,
      });
    }

    await tx
      .insert(users)
      .values(students)
      .onConflictDoUpdate({
        target: users.matricNo,
        set: { fullName: drizzleSql`excluded.full_name` },
      });

    for (let index = 1; index <= 60; index += 1) {
      const matricNo = `GO/${String(index).padStart(5, '0')}/CSC`;
      const [student] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.matricNo, matricNo));

      const courseIndex = (index - 1) % 3;
      await tx
        .insert(enrollments)
        .values({ courseId: courseIds[courseIndex], studentId: student.id })
        .onConflictDoNothing();
    }
  });

  await sql.end();
  console.log('Seeded 3 courses, 60 students, 2 lecturers, and 1 admin.');
}

main().catch((error) => {
  void sql.end();
  console.error('Database seed failed:', error);
  process.exitCode = 1;
});
