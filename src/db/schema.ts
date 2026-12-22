import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  studentCode: text('student_code'),
  avatarUrl: text('avatar_url'),
  passwordHash: text('password_hash'),
  baseRole: text('base_role').notNull().default('student'), // 'admin' | 'instructor' | 'student'
  activeRole: text('active_role').notNull().default('student'), // 'admin' | 'instructor' | 'student'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  semester: text('semester').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description'),
  studentCount: integer('student_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const courseClasses = pgTable(
  'course_classes',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .references(() => courses.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('course_classes_unique_idx').on(table.courseId, table.classId)],
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: serial('id').primaryKey(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    studentCode: text('student_code').notNull(),
    lastName: text('last_name').notNull(),
    firstName: text('first_name').notNull(),
  },
  (table) => [uniqueIndex('enrollments_class_user_idx').on(table.classId, table.userId)],
);

export const materials = pgTable('materials', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull().default('ai'), // 'source' | 'ai'
  title: text('title').notNull(),
  description: text('description'),
  fileName: text('file_name').notNull(),
  fileSizeLabel: text('file_size_label').notNull(),
  storageKey: text('storage_key'),
  mimeType: text('mime_type'),
  ingestionStatus: text('ingestion_status').notNull().default('uploaded'), // 'uploaded' | 'processing' | 'ready' | 'failed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const assistants = pgTable('assistants', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .references(() => courses.id, { onDelete: 'cascade' })
    .notNull(),
  materialId: integer('material_id').references(() => materials.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').notNull(),
  sortOrder: integer('sort_order').notNull().default(1),
  readingHtml: text('reading_html').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export interface SlidePayload {
  theme?: 'cover' | 'objectives' | 'callout' | 'architecture' | 'comparison' | 'code' | 'video';
  moduleTag?: string;
  sessionTag?: string;
  kicker?: string;
  headline?: string;
  subtitle?: string;
  bullets?: Array<{ num?: string; title: string; detail?: string }>;
  highlightBox?: string;
  videoDuration?: string;
  videoQuote?: string;
  videoSubquote?: string;
  codeSnippet?: string;
  pageTag?: string;
}

export const assistantItems = pgTable('assistant_items', {
  id: serial('id').primaryKey(),
  assistantId: integer('assistant_id')
    .references(() => assistants.id, { onDelete: 'cascade' })
    .notNull(),
  itemType: text('item_type').notNull().default('slide'), // 'slide' | 'video'
  sortOrder: integer('sort_order').notNull(),
  displayLabel: text('display_label').notNull(),
  title: text('title').notNull(),
  slidePayload: jsonb('slide_payload').$type<SlidePayload>().notNull(),
  audioDurationSec: integer('audio_duration_sec').notNull().default(23),
  transcript: text('transcript').notNull(),
});

export const slideProgress = pgTable(
  'slide_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    assistantId: integer('assistant_id')
      .references(() => assistants.id, { onDelete: 'cascade' })
      .notNull(),
    assistantItemId: integer('assistant_item_id')
      .references(() => assistantItems.id, { onDelete: 'cascade' })
      .notNull(),
    completed: boolean('completed').notNull().default(true),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('slide_progress_user_item_idx').on(table.userId, table.assistantItemId)],
);

export interface QuestionOption {
  key: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  assistantId: integer('assistant_id')
    .references(() => assistants.id, { onDelete: 'cascade' })
    .notNull(),
  assistantItemId: integer('assistant_item_id').references(() => assistantItems.id, {
    onDelete: 'set null',
  }),
  questionSetTitle: text('question_set_title').notNull().default('Bộ đề tiêu chuẩn'),
  stem: text('stem').notNull(),
  options: jsonb('options').$type<QuestionOption[]>().notNull(),
  correctOption: text('correct_option').notNull(), // 'A' | 'B' | 'C' | 'D'
  explanation: text('explanation').notNull(),
});

export const quizAttempts = pgTable('quiz_attempts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assistantId: integer('assistant_id')
    .references(() => assistants.id, { onDelete: 'cascade' })
    .notNull(),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'set null' }),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  submittedAt: timestamp('submitted_at'),
  score: real('score').notNull().default(0),
  totalQuestions: integer('total_questions').notNull().default(20),
  correctCount: integer('correct_count').notNull().default(0),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'submitted' | 'aborted'
  answers: jsonb('answers').$type<Record<string, string>>().notNull().default({}),
});

export const coldCallSessions = pgTable('cold_call_sessions', {
  id: serial('id').primaryKey(),
  assistantId: integer('assistant_id')
    .references(() => assistants.id, { onDelete: 'cascade' })
    .notNull(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  questionId: integer('question_id')
    .references(() => questions.id, { onDelete: 'cascade' })
    .notNull(),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetLabel: text('target_label').notNull(),
  durationSec: integer('duration_sec').notNull().default(20),
  totalResponded: integer('total_responded').notNull().default(0),
  correctResponded: integer('correct_responded').notNull().default(0),
  optionCounts: jsonb('option_counts')
    .$type<Record<'A' | 'B' | 'C' | 'D', number>>()
    .notNull()
    .default({ A: 0, B: 0, C: 0, D: 0 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assistantId: integer('assistant_id')
    .references(() => assistants.id, { onDelete: 'cascade' })
    .notNull(),
  assistantItemId: integer('assistant_item_id').references(() => assistantItems.id, {
    onDelete: 'set null',
  }),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatFeedback = pgTable('chat_feedback', {
  id: serial('id').primaryKey(),
  messageId: integer('message_id').references(() => chatMessages.id, { onDelete: 'set null' }),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  classId: integer('class_id').references(() => classes.id, { onDelete: 'set null' }),
  assistantId: integer('assistant_id')
    .references(() => assistants.id, { onDelete: 'cascade' })
    .notNull(),
  assistantItemId: integer('assistant_item_id').references(() => assistantItems.id, {
    onDelete: 'set null',
  }),
  slideLabel: text('slide_label').notNull().default('Slide 1'),
  reasons: jsonb('reasons').$type<string[]>().notNull(),
  comment: text('comment'),
  status: text('status').notNull().default('open'), // 'open' | 'reviewed' | 'resolved'
  handlerName: text('handler_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gradeRecords = pgTable(
  'grade_records',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .references(() => courses.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    selfStudyScore: real('self_study_score').notNull().default(0),
    quizAvgScore: real('quiz_avg_score').notNull().default(0),
    slidesCompleted: integer('slides_completed').notNull().default(0),
    totalSlides: integer('total_slides').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('grade_records_course_class_user_idx').on(
      table.courseId,
      table.classId,
      table.userId,
    ),
  ],
);

export const coursesRelations = relations(courses, ({ many }) => ({
  assistants: many(assistants),
  materials: many(materials),
}));

export const assistantsRelations = relations(assistants, ({ one, many }) => ({
  course: one(courses, {
    fields: [assistants.courseId],
    references: [courses.id],
  }),
  items: many(assistantItems),
  questions: many(questions),
}));
