import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  assistantItems,
  assistants,
  chatFeedback,
  chatMessages,
  classes,
  coldCallSessions,
  courseClasses,
  courses,
  enrollments,
  gradeRecords,
  materials,
  questions,
  quizAttempts,
  slideProgress,
  users,
} from './schema.ts';

export function sanitizeUser<T extends { passwordHash?: string | null }>(
  user: T,
): Omit<T, 'passwordHash'> {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export async function getOrCreateUser(uid: string, email: string, fullName?: string, avatarUrl?: string) {
  try {
    const safeEmail = (email || `${uid}@trogiang.local`).trim().toLowerCase();
    const safeName = fullName?.trim() || safeEmail.split('@')[0] || 'Người dùng';

    // First check by uid
    const byUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (byUid[0]) {
      const updated = await db
        .update(users)
        .set({
          email: safeEmail,
          fullName: fullName?.trim() || byUid[0].fullName,
          avatarUrl: avatarUrl ?? byUid[0].avatarUrl,
        })
        .where(eq(users.id, byUid[0].id))
        .returning();
      return sanitizeUser(updated[0]);
    }

    // Check if user shares the same email
    const byEmail = await db.select().from(users).where(eq(users.email, safeEmail)).limit(1);
    if (byEmail[0]) {
      const updated = await db
        .update(users)
        .set({
          uid,
          fullName: fullName?.trim() || byEmail[0].fullName,
          avatarUrl: avatarUrl ?? byEmail[0].avatarUrl,
        })
        .where(eq(users.id, byEmail[0].id))
        .returning();
      return sanitizeUser(updated[0]);
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email: safeEmail,
        fullName: safeName,
        avatarUrl: avatarUrl ?? null,
        baseRole: 'student',
        activeRole: 'student',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: safeEmail, fullName: safeName },
      })
      .returning();
    return sanitizeUser(result[0]);
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Không thể đồng bộ thông tin tài khoản.', { cause: error });
  }
}

export async function switchUserRole(
  userId: number,
  role: 'admin' | 'instructor' | 'student',
  updateBaseRole = false,
) {
  try {
    const patch: { activeRole: string; baseRole?: string } = { activeRole: role };
    if (updateBaseRole) patch.baseRole = role;
    const result = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, userId))
      .returning();
    return result[0] ? sanitizeUser(result[0]) : undefined;
  } catch (error) {
    console.error('Failed to switch role:', error);
    throw new Error('Không thể chuyển vai trò lúc này.', { cause: error });
  }
}

export async function listCoursesWithCounts() {
  try {
    const allCourses = await db.select().from(courses).orderBy(asc(courses.id));
    const allAssistants = await db.select().from(assistants);
    const allMaterials = await db.select().from(materials);

    return allCourses.map((c) => ({
      ...c,
      assistantCount: allAssistants.filter((a) => a.courseId === c.id).length,
      aiMaterialCount: allMaterials.filter((m) => m.courseId === c.id && m.kind === 'ai').length,
    }));
  } catch (error) {
    console.error('Failed to list courses:', error);
    throw new Error('Không thể tải danh sách học phần.', { cause: error });
  }
}

export async function listClasses() {
  try {
    const [allClasses, links] = await Promise.all([
      db.select().from(classes).orderBy(asc(classes.id)),
      db
        .select({
          classId: courseClasses.classId,
          id: courses.id,
          code: courses.code,
          title: courses.title,
          semester: courses.semester,
        })
        .from(courseClasses)
        .innerJoin(courses, eq(courseClasses.courseId, courses.id))
        .orderBy(asc(courses.id)),
    ]);

    const coursesByClass = new Map<
      number,
      Array<{ id: number; code: string; title: string; semester: string }>
    >();
    for (const l of links) {
      const list = coursesByClass.get(l.classId) ?? [];
      list.push({ id: l.id, code: l.code, title: l.title, semester: l.semester });
      coursesByClass.set(l.classId, list);
    }

    return allClasses.map((c) => ({
      ...c,
      courses: coursesByClass.get(c.id) ?? [],
    }));
  } catch (error) {
    console.error('Failed to list classes:', error);
    throw new Error('Không thể tải danh sách lớp học.', { cause: error });
  }
}

export async function listCourseClasses(courseId: number) {
  try {
    return await db
      .select({
        id: classes.id,
        name: classes.name,
        description: classes.description,
        studentCount: classes.studentCount,
      })
      .from(courseClasses)
      .innerJoin(classes, eq(courseClasses.classId, classes.id))
      .where(eq(courseClasses.courseId, courseId))
      .orderBy(asc(classes.id));
  } catch (error) {
    console.error('Failed to list course classes:', error);
    throw new Error('Không thể tải danh sách lớp của học phần.', { cause: error });
  }
}

export async function listClassStudents(classId: number) {
  try {
    return await db
      .select({
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        studentCode: enrollments.studentCode,
        lastName: enrollments.lastName,
        firstName: enrollments.firstName,
      })
      .from(enrollments)
      .innerJoin(users, eq(enrollments.userId, users.id))
      .where(eq(enrollments.classId, classId))
      .orderBy(asc(enrollments.id));
  } catch (error) {
    console.error('Failed to list class students:', error);
    throw new Error('Không thể tải danh sách sinh viên.', { cause: error });
  }
}

export async function listCourseAssistants(courseId: number) {
  try {
    return await db
      .select()
      .from(assistants)
      .where(eq(assistants.courseId, courseId))
      .orderBy(asc(assistants.sortOrder), asc(assistants.id));
  } catch (error) {
    console.error('Failed to list course assistants:', error);
    throw new Error('Không thể tải danh sách trợ giảng.', { cause: error });
  }
}

export async function updateAssistantInfo(
  assistantId: number,
  data: { title?: string; description?: string; readingHtml?: string },
) {
  try {
    const result = await db
      .update(assistants)
      .set(data)
      .where(eq(assistants.id, assistantId))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Failed to update assistant:', error);
    throw new Error('Không thể cập nhật thông tin trợ giảng.', { cause: error });
  }
}

export async function getAssistantItemsWithQuestions(assistantId: number, userId: number) {
  try {
    const [assistant] = await db
      .select()
      .from(assistants)
      .where(eq(assistants.id, assistantId))
      .limit(1);
    if (!assistant) return null;

    const items = await db
      .select()
      .from(assistantItems)
      .where(eq(assistantItems.assistantId, assistantId))
      .orderBy(asc(assistantItems.sortOrder), asc(assistantItems.id));

    const slideQuestions = await db
      .select()
      .from(questions)
      .where(eq(questions.assistantId, assistantId))
      .orderBy(asc(questions.id));

    const progressRows = await db
      .select()
      .from(slideProgress)
      .where(and(eq(slideProgress.assistantId, assistantId), eq(slideProgress.userId, userId)));

    const completedIds = new Set(progressRows.map((p) => p.assistantItemId));
    const qCountByItem = new Map<number, number>();
    for (const q of slideQuestions) {
      if (q.assistantItemId) {
        qCountByItem.set(q.assistantItemId, (qCountByItem.get(q.assistantItemId) ?? 0) + 1);
      }
    }

    return {
      assistant,
      items: items.map((item) => ({
        ...item,
        completed: completedIds.has(item.id),
        questionCount: qCountByItem.get(item.id) ?? 0,
      })),
    };
  } catch (error) {
    console.error('Failed to load assistant items:', error);
    throw new Error('Không thể tải nội dung bài giảng AI.', { cause: error });
  }
}

export async function markSlideCompleted(userId: number, assistantId: number, itemId: number) {
  try {
    await db
      .insert(slideProgress)
      .values({ userId, assistantId, assistantItemId: itemId, completed: true })
      .onConflictDoNothing();
    return { ok: true };
  } catch (error) {
    console.error('Failed to save slide progress:', error);
    throw new Error('Không thể lưu tiến độ xem slide.', { cause: error });
  }
}

export async function listItemQuestions(itemId: number) {
  try {
    return await db
      .select()
      .from(questions)
      .where(eq(questions.assistantItemId, itemId))
      .orderBy(asc(questions.id));
  } catch (error) {
    console.error('Failed to list item questions:', error);
    throw new Error('Không thể tải câu hỏi của slide.', { cause: error });
  }
}

export async function listAssistantQuestions(assistantId: number) {
  try {
    return await db
      .select()
      .from(questions)
      .where(eq(questions.assistantId, assistantId))
      .orderBy(asc(questions.id));
  } catch (error) {
    console.error('Failed to list assistant questions:', error);
    throw new Error('Không thể tải bộ câu hỏi.', { cause: error });
  }
}

export async function listAssistantAttemptsSummary(assistantId: number) {
  try {
    const rows = await db
      .select({
        attemptId: quizAttempts.id,
        userId: users.id,
        studentName: users.fullName,
        email: users.email,
        className: classes.name,
        score: quizAttempts.score,
        totalQuestions: quizAttempts.totalQuestions,
        correctCount: quizAttempts.correctCount,
        status: quizAttempts.status,
        startedAt: quizAttempts.startedAt,
        submittedAt: quizAttempts.submittedAt,
      })
      .from(quizAttempts)
      .innerJoin(users, eq(quizAttempts.userId, users.id))
      .leftJoin(classes, eq(quizAttempts.classId, classes.id))
      .where(eq(quizAttempts.assistantId, assistantId))
      .orderBy(desc(quizAttempts.startedAt));

    // Group by student for lobby table
    const grouped = new Map<
      number,
      {
        userId: number;
        studentName: string;
        email: string;
        className: string;
        attemptCount: number;
        highestScore: number;
        lastAttemptAt: string;
        history: typeof rows;
      }
    >();

    for (const r of rows) {
      if (r.status === 'in_progress') continue;
      const existing = grouped.get(r.userId);
      const ts = (r.submittedAt ?? r.startedAt).toISOString();
      if (!existing) {
        grouped.set(r.userId, {
          userId: r.userId,
          studentName: r.studentName,
          email: r.email,
          className: r.className ?? 'Chưa phân lớp',
          attemptCount: 1,
          highestScore: r.score,
          lastAttemptAt: ts,
          history: [r],
        });
      } else {
        existing.attemptCount += 1;
        existing.highestScore = Math.max(existing.highestScore, r.score);
        existing.history.push(r);
      }
    }

    return Array.from(grouped.values());
  } catch (error) {
    console.error('Failed to load attempts summary:', error);
    throw new Error('Không thể tải danh sách sinh viên đã làm bài.', { cause: error });
  }
}

export async function listCourseGrades(courseId: number, classId?: number) {
  try {
    const conditions = [eq(gradeRecords.courseId, courseId)];
    if (classId) {
      conditions.push(eq(gradeRecords.classId, classId));
    }

    const persistedRows = await db
      .select({
        id: gradeRecords.id,
        userId: users.id,
        studentCode: enrollments.studentCode,
        fallbackStudentCode: users.studentCode,
        lastName: enrollments.lastName,
        firstName: enrollments.firstName,
        fullName: users.fullName,
        email: users.email,
        classId: classes.id,
        className: classes.name,
        selfStudyScore: gradeRecords.selfStudyScore,
        quizAvgScore: gradeRecords.quizAvgScore,
        slidesCompleted: gradeRecords.slidesCompleted,
        totalSlides: gradeRecords.totalSlides,
      })
      .from(gradeRecords)
      .innerJoin(users, eq(gradeRecords.userId, users.id))
      .leftJoin(classes, eq(gradeRecords.classId, classes.id))
      .leftJoin(
        enrollments,
        and(eq(enrollments.userId, users.id), eq(enrollments.classId, classes.id)),
      )
      .where(and(...conditions))
      .orderBy(asc(gradeRecords.id));

    const formattedPersisted = persistedRows.map((r) => {
      const parts = r.fullName.trim().split(/\s+/);
      const fallbackLast = parts.length > 1 ? parts.slice(0, -1).join(' ') : '';
      const fallbackFirst = parts[parts.length - 1] || r.fullName;
      return {
        id: r.id,
        userId: r.userId,
        studentCode: r.studentCode ?? r.fallbackStudentCode ?? '—',
        lastName: r.lastName ?? fallbackLast,
        firstName: r.firstName ?? fallbackFirst,
        fullName: r.fullName,
        email: r.email,
        classId: r.classId ?? 0,
        className: r.className ?? 'Chưa phân lớp',
        selfStudyScore: r.selfStudyScore,
        quizAvgScore: r.quizAvgScore,
        slidesCompleted: r.slidesCompleted,
        totalSlides: r.totalSlides,
      };
    });

    // When viewing a whole course (no specific class filter), also include learners
    // who studied slides or submitted quizzes in this course without being in a class.
    if (classId) {
      return formattedPersisted;
    }

    const recordedUserIds = new Set(formattedPersisted.map((r) => r.userId));
    const courseAssts = await db
      .select({ id: assistants.id })
      .from(assistants)
      .where(eq(assistants.courseId, courseId));
    const asstIds = courseAssts.map((a) => a.id);
    if (asstIds.length === 0) {
      return formattedPersisted;
    }

    const [courseSlides, progressRows, attemptRows] = await Promise.all([
      db
        .select({ id: assistantItems.id })
        .from(assistantItems)
        .where(inArray(assistantItems.assistantId, asstIds)),
      db
        .select({
          userId: slideProgress.userId,
          assistantItemId: slideProgress.assistantItemId,
        })
        .from(slideProgress)
        .where(inArray(slideProgress.assistantId, asstIds)),
      db
        .select({
          userId: quizAttempts.userId,
          score: quizAttempts.score,
        })
        .from(quizAttempts)
        .where(
          and(inArray(quizAttempts.assistantId, asstIds), eq(quizAttempts.status, 'submitted')),
        ),
    ]);

    const extraUserIds = new Set<number>();
    const slidesByUser = new Map<number, Set<number>>();
    for (const p of progressRows) {
      if (!recordedUserIds.has(p.userId)) extraUserIds.add(p.userId);
      const set = slidesByUser.get(p.userId) ?? new Set<number>();
      set.add(p.assistantItemId);
      slidesByUser.set(p.userId, set);
    }

    const scoresByUser = new Map<number, number[]>();
    for (const a of attemptRows) {
      if (!recordedUserIds.has(a.userId)) extraUserIds.add(a.userId);
      const arr = scoresByUser.get(a.userId) ?? [];
      arr.push(a.score);
      scoresByUser.set(a.userId, arr);
    }

    if (extraUserIds.size === 0) {
      return formattedPersisted;
    }

    const extraUsers = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        studentCode: users.studentCode,
      })
      .from(users)
      .where(inArray(users.id, Array.from(extraUserIds)))
      .orderBy(asc(users.id));

    const totalSlides = courseSlides.length;
    const computedRows = extraUsers.map((u) => {
      const completed = slidesByUser.get(u.id)?.size ?? 0;
      const selfStudyScore =
        totalSlides > 0 ? Math.round((completed / totalSlides) * 10 * 100) / 100 : 0;
      const scores = scoresByUser.get(u.id) ?? [];
      const quizAvgScore =
        scores.length > 0
          ? Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 100) / 100
          : 0;
      const parts = u.fullName.trim().split(/\s+/);
      const lastName = parts.length > 1 ? parts.slice(0, -1).join(' ') : '';
      const firstName = parts[parts.length - 1] || u.fullName;

      return {
        id: -u.id,
        userId: u.id,
        studentCode: u.studentCode ?? '—',
        lastName,
        firstName,
        fullName: u.fullName,
        email: u.email,
        classId: 0,
        className: 'Chưa phân lớp',
        selfStudyScore,
        quizAvgScore,
        slidesCompleted: completed,
        totalSlides,
      };
    });

    return [...formattedPersisted, ...computedRows];
  } catch (error) {
    console.error('Failed to load grade records:', error);
    throw new Error('Không thể tải bảng điểm sinh viên.', { cause: error });
  }
}

export async function updateGradeRecordsBatch(
  courseId: number,
  updates: Array<{ id: number; selfStudyScore: number; quizAvgScore: number }>,
) {
  try {
    let updatedCount = 0;
    for (const u of updates) {
      if (!Number.isInteger(u.id) || u.id <= 0) continue;
      const selfStudy = Math.max(0, Math.min(10, Number(u.selfStudyScore) || 0));
      const quizAvg = Math.max(0, Math.min(10, Number(u.quizAvgScore) || 0));
      await db
        .update(gradeRecords)
        .set({
          selfStudyScore: Math.round(selfStudy * 100) / 100,
          quizAvgScore: Math.round(quizAvg * 100) / 100,
          updatedAt: new Date(),
        })
        .where(and(eq(gradeRecords.id, u.id), eq(gradeRecords.courseId, courseId)));
      updatedCount += 1;
    }
    return { updatedCount };
  } catch (error) {
    console.error('Failed to update grades:', error);
    throw new Error('Không thể lưu chỉnh sửa điểm số.', { cause: error });
  }
}

export async function listCourseMaterials(courseId: number, kind: 'source' | 'ai') {
  try {
    const [matRows, asstRows] = await Promise.all([
      db
        .select()
        .from(materials)
        .where(and(eq(materials.courseId, courseId), eq(materials.kind, kind)))
        .orderBy(asc(materials.id)),
      db
        .select({
          id: assistants.id,
          materialId: assistants.materialId,
          title: assistants.title,
        })
        .from(assistants)
        .where(eq(assistants.courseId, courseId)),
    ]);

    const byMaterialId = new Map<number, { id: number; title: string }>();
    const byNormalizedTitle = new Map<string, { id: number; title: string }>();
    for (const a of asstRows) {
      if (a.materialId) {
        byMaterialId.set(a.materialId, { id: a.id, title: a.title });
      }
      const key = a.title.trim().toLowerCase();
      if (!byNormalizedTitle.has(key)) {
        byNormalizedTitle.set(key, { id: a.id, title: a.title });
      }
    }

    return matRows.map((m) => {
      const linked =
        byMaterialId.get(m.id) ?? byNormalizedTitle.get(m.title.trim().toLowerCase()) ?? null;
      return {
        ...m,
        linkedAssistantId: linked?.id ?? null,
        linkedAssistantTitle: linked?.title ?? null,
      };
    });
  } catch (error) {
    console.error('Failed to list materials:', error);
    throw new Error('Không thể tải danh sách học liệu.', { cause: error });
  }
}

export async function listCourseChatFeedback(courseId: number) {
  try {
    const courseAssts = await db
      .select({ id: assistants.id })
      .from(assistants)
      .where(eq(assistants.courseId, courseId));

    const asstIds = courseAssts.map((a) => a.id);
    if (asstIds.length === 0) return [];

    return await db
      .select({
        id: chatFeedback.id,
        createdAt: chatFeedback.createdAt,
        senderName: users.fullName,
        senderEmail: users.email,
        classId: classes.id,
        className: classes.name,
        assistantId: assistants.id,
        assistantTitle: assistants.title,
        slideLabel: chatFeedback.slideLabel,
        reasons: chatFeedback.reasons,
        comment: chatFeedback.comment,
        status: chatFeedback.status,
        handlerName: chatFeedback.handlerName,
        messageContent: chatMessages.content,
      })
      .from(chatFeedback)
      .innerJoin(users, eq(chatFeedback.userId, users.id))
      .innerJoin(assistants, eq(chatFeedback.assistantId, assistants.id))
      .leftJoin(classes, eq(chatFeedback.classId, classes.id))
      .leftJoin(chatMessages, eq(chatFeedback.messageId, chatMessages.id))
      .where(inArray(chatFeedback.assistantId, asstIds))
      .orderBy(desc(chatFeedback.createdAt));
  } catch (error) {
    console.error('Failed to list chat feedback:', error);
    throw new Error('Không thể tải danh sách phản hồi Chat AI.', { cause: error });
  }
}

export async function listColdCallStats(assistantId: number) {
  try {
    return await db
      .select({
        id: coldCallSessions.id,
        className: classes.name,
        questionStem: questions.stem,
        correctOption: questions.correctOption,
        targetLabel: coldCallSessions.targetLabel,
        durationSec: coldCallSessions.durationSec,
        totalResponded: coldCallSessions.totalResponded,
        correctResponded: coldCallSessions.correctResponded,
        optionCounts: coldCallSessions.optionCounts,
        createdAt: coldCallSessions.createdAt,
      })
      .from(coldCallSessions)
      .innerJoin(classes, eq(coldCallSessions.classId, classes.id))
      .innerJoin(questions, eq(coldCallSessions.questionId, questions.id))
      .where(eq(coldCallSessions.assistantId, assistantId))
      .orderBy(desc(coldCallSessions.createdAt));
  } catch (error) {
    console.error('Failed to load cold call stats:', error);
    throw new Error('Không thể tải thống kê gọi trả lời.', { cause: error });
  }
}

export async function syncClassStudentsToCourseGrades(courseId: number, classId: number) {
  const enrolled = await db
    .select({ userId: enrollments.userId })
    .from(enrollments)
    .where(eq(enrollments.classId, classId));

  if (enrolled.length === 0) return { syncedCount: 0 };

  const courseAsstItems = await db
    .select({ id: assistantItems.id })
    .from(assistantItems)
    .innerJoin(assistants, eq(assistantItems.assistantId, assistants.id))
    .where(eq(assistants.courseId, courseId));

  const totalSlides = courseAsstItems.length;
  let syncedCount = 0;

  for (const row of enrolled) {
    const inserted = await db
      .insert(gradeRecords)
      .values({
        courseId,
        classId,
        userId: row.userId,
        selfStudyScore: 0,
        quizAvgScore: 0,
        slidesCompleted: 0,
        totalSlides,
      })
      .onConflictDoNothing()
      .returning({ id: gradeRecords.id });
    if (inserted.length > 0) syncedCount += 1;
  }

  return { syncedCount };
}

export async function enrollStudentInClass(
  classId: number,
  data: {
    email: string;
    studentCode: string;
    lastName: string;
    firstName: string;
  },
) {
  const email = data.email.trim().toLowerCase();
  const studentCode = data.studentCode.trim().toUpperCase();
  const lastName = data.lastName.trim();
  const firstName = data.firstName.trim();
  const fullName = [lastName, firstName].filter(Boolean).join(' ').trim() || email;

  let [userRow] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!userRow) {
    const [createdUser] = await db
      .insert(users)
      .values({
        uid: `student_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        email,
        fullName,
        studentCode,
        activeRole: 'student',
      })
      .returning();
    userRow = createdUser;
  } else if (!userRow.studentCode && studentCode) {
    const [updatedUser] = await db
      .update(users)
      .set({ studentCode })
      .where(eq(users.id, userRow.id))
      .returning();
    userRow = updatedUser;
  }

  const [existingEnrollment] = await db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.classId, classId), eq(enrollments.userId, userRow.id)))
    .limit(1);

  if (existingEnrollment) {
    return { alreadyEnrolled: true as const, userId: userRow.id };
  }

  await db.insert(enrollments).values({
    classId,
    userId: userRow.id,
    studentCode,
    lastName,
    firstName,
  });

  const [cls] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
  const enrolledRows = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(eq(enrollments.classId, classId));

  if (cls) {
    const nextCount = Math.max(cls.studentCount + 1, enrolledRows.length);
    await db.update(classes).set({ studentCount: nextCount }).where(eq(classes.id, classId));
  }

  const linkedCourses = await db
    .select({ courseId: courseClasses.courseId })
    .from(courseClasses)
    .where(eq(courseClasses.classId, classId));

  for (const lc of linkedCourses) {
    await syncClassStudentsToCourseGrades(lc.courseId, classId);
  }

  return {
    alreadyEnrolled: false as const,
    student: {
      userId: userRow.id,
      email: userRow.email,
      fullName: userRow.fullName,
      studentCode,
      lastName,
      firstName,
    },
  };
}

export async function updateClassStudent(
  classId: number,
  userId: number,
  data: {
    email?: string;
    studentCode?: string;
    lastName?: string;
    firstName?: string;
  },
) {
  const [existing] = await db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.classId, classId), eq(enrollments.userId, userId)))
    .limit(1);

  if (!existing) return null;

  const nextStudentCode =
    typeof data.studentCode === 'string' && data.studentCode.trim()
      ? data.studentCode.trim().toUpperCase()
      : existing.studentCode;
  const nextLastName = typeof data.lastName === 'string' ? data.lastName.trim() : existing.lastName;
  const nextFirstName =
    typeof data.firstName === 'string' && data.firstName.trim()
      ? data.firstName.trim()
      : existing.firstName;

  await db
    .update(enrollments)
    .set({
      studentCode: nextStudentCode,
      lastName: nextLastName,
      firstName: nextFirstName,
    })
    .where(eq(enrollments.id, existing.id));

  const fullName = [nextLastName, nextFirstName].filter(Boolean).join(' ').trim();
  const userPatch: { fullName?: string; studentCode?: string; email?: string } = {
    studentCode: nextStudentCode,
  };
  if (fullName) userPatch.fullName = fullName;
  if (typeof data.email === 'string' && data.email.trim()) {
    userPatch.email = data.email.trim().toLowerCase();
  }

  const [updatedUser] = await db
    .update(users)
    .set(userPatch)
    .where(eq(users.id, userId))
    .returning();

  return {
    userId: updatedUser.id,
    email: updatedUser.email,
    fullName: updatedUser.fullName,
    studentCode: nextStudentCode,
    lastName: nextLastName,
    firstName: nextFirstName,
  };
}

export async function removeClassStudent(classId: number, userId: number) {
  const deleted = await db
    .delete(enrollments)
    .where(and(eq(enrollments.classId, classId), eq(enrollments.userId, userId)))
    .returning();

  if (deleted.length === 0) return false;

  await db
    .delete(gradeRecords)
    .where(and(eq(gradeRecords.classId, classId), eq(gradeRecords.userId, userId)));

  const [cls] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
  if (cls && cls.studentCount > 0) {
    await db
      .update(classes)
      .set({ studentCount: Math.max(0, cls.studentCount - 1) })
      .where(eq(classes.id, classId));
  }

  return true;
}

export async function syncStudentCourseGrades(userId: number, assistantId: number) {
  const [asst] = await db
    .select({ courseId: assistants.courseId })
    .from(assistants)
    .where(eq(assistants.id, assistantId))
    .limit(1);
  if (!asst) return;

  const courseId = asst.courseId;
  const courseAssts = await db
    .select({ id: assistants.id })
    .from(assistants)
    .where(eq(assistants.courseId, courseId));
  const asstIds = courseAssts.map((a) => a.id);
  if (asstIds.length === 0) return;

  const [courseSlides, userProgress, userAttempts, userEnrollments] = await Promise.all([
    db
      .select({ id: assistantItems.id })
      .from(assistantItems)
      .where(inArray(assistantItems.assistantId, asstIds)),
    db
      .select({ assistantItemId: slideProgress.assistantItemId })
      .from(slideProgress)
      .where(
        and(eq(slideProgress.userId, userId), inArray(slideProgress.assistantId, asstIds)),
      ),
    db
      .select({ score: quizAttempts.score })
      .from(quizAttempts)
      .where(
        and(
          eq(quizAttempts.userId, userId),
          inArray(quizAttempts.assistantId, asstIds),
          eq(quizAttempts.status, 'submitted'),
        ),
      ),
    db
      .select({ classId: enrollments.classId })
      .from(enrollments)
      .innerJoin(
        courseClasses,
        and(
          eq(courseClasses.classId, enrollments.classId),
          eq(courseClasses.courseId, courseId),
        ),
      )
      .where(eq(enrollments.userId, userId)),
  ]);

  if (userEnrollments.length === 0) return;

  const totalSlides = courseSlides.length;
  const slidesCompleted = new Set(userProgress.map((p) => p.assistantItemId)).size;
  const selfStudyScore =
    totalSlides > 0 ? Math.round((slidesCompleted / totalSlides) * 10 * 100) / 100 : 0;
  const quizAvgScore =
    userAttempts.length > 0
      ? Math.round(
          (userAttempts.reduce((sum, a) => sum + a.score, 0) / userAttempts.length) * 100,
        ) / 100
      : 0;

  for (const enr of userEnrollments) {
    await db
      .insert(gradeRecords)
      .values({
        courseId,
        classId: enr.classId,
        userId,
        selfStudyScore,
        quizAvgScore,
        slidesCompleted,
        totalSlides,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [gradeRecords.courseId, gradeRecords.classId, gradeRecords.userId],
        set: {
          selfStudyScore,
          quizAvgScore,
          slidesCompleted,
          totalSlides,
          updatedAt: new Date(),
        },
      });
  }
}
