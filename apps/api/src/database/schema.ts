import {
  boolean,
  customType,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', [
  'student',
  'lecturer',
  'admin',
]);
export const accountStatusEnum = pgEnum('account_status', [
  'unclaimed',
  'pending',
  'active',
  'rejected',
]);
export const sessionStatusEnum = pgEnum('session_status', [
  'draft',
  'open',
  'closed',
]);
export const attendanceMethodEnum = pgEnum('attendance_method', [
  'qr',
  'manual',
]);

const bytea = customType<{ data: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  matricNo: varchar('matric_no').unique(),
  email: varchar('email').unique(),
  fullName: varchar('full_name').notNull(),
  passwordHash: varchar('password_hash').notNull(),
  role: userRoleEnum('role').notNull(),
  accountStatus: accountStatusEnum('account_status')
    .notNull()
    .default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const courses = pgTable('courses', {
  id: uuid('id').primaryKey().defaultRandom(),
  courseCode: varchar('course_code').notNull().unique(),
  title: varchar('title').notNull(),
  lecturerId: uuid('lecturer_id').references(() => users.id),
});

export const enrollments = pgTable(
  'enrollments',
  {
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => users.id),
  },
  (table) => [primaryKey({ columns: [table.courseId, table.studentId] })],
);

export const classSessions = pgTable('class_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  courseId: uuid('course_id')
    .notNull()
    .references(() => courses.id),
  secret: bytea('secret').notNull(),
  status: sessionStatusEnum('status').notNull(),
  opensAt: timestamp('opens_at', { withTimezone: true }),
  closesAt: timestamp('closes_at', { withTimezone: true }),
  windowSeconds: integer('window_seconds').default(10),
});

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    fingerprint: varchar('fingerprint').notNull(),
    approved: boolean('approved').default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex('devices_user_fingerprint_unique').on(
      table.userId,
      table.fingerprint,
    ),
  ],
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => classSessions.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => users.id),
    deviceId: uuid('device_id').references(() => devices.id),
    method: attendanceMethodEnum('method').notNull(),
    scannedAt: timestamp('scanned_at', { withTimezone: true }).notNull(),
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    ipAddress: varchar('ip_address'),
    flagged: boolean('flagged').default(false),
    flagReason: varchar('flag_reason'),
  },
  (table) => [
    uniqueIndex('attendance_session_student_unique').on(
      table.sessionId,
      table.studentId,
    ),
  ],
);

export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorId: uuid('actor_id').references(() => users.id),
  action: varchar('action').notNull(),
  targetType: varchar('target_type'),
  targetId: uuid('target_id'),
  meta: jsonb('meta'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});
