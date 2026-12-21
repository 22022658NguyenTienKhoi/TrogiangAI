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

export async function getOrCreateUser(uid: string, email: string, fullName?: string, avatarUrl?: string) {
  try {
    const safeEmail = email || `${uid}@trogiang.local`;
    const safeName = fullName?.trim() || safeEmail.split('@')[0] || 'Giảng viên';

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
      return updated[0];
    }

    // Check if seeded user shares the same email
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
      return updated[0];
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email: safeEmail,
        fullName: safeName,
        avatarUrl: avatarUrl ?? null,
        activeRole: 'instructor',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: safeEmail, fullName: safeName },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Không thể đồng bộ thông tin tài khoản.', { cause: error });
  }
}

export async function switchUserRole(userId: number, role: 'admin' | 'instructor' | 'student') {
  try {
    const result = await db
      .update(users)
      .set({ activeRole: role })
      .where(eq(users.id, userId))
      .returning();
    return result[0];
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
    return await db.select().from(classes).orderBy(asc(classes.id));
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
          className: r.className ?? 'ArgiBank',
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

    return await db
      .select({
        id: gradeRecords.id,
        userId: users.id,
        studentCode: enrollments.studentCode,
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
      .innerJoin(classes, eq(gradeRecords.classId, classes.id))
      .innerJoin(
        enrollments,
        and(eq(enrollments.userId, users.id), eq(enrollments.classId, classes.id)),
      )
      .where(and(...conditions))
      .orderBy(asc(enrollments.id));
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
    for (const u of updates) {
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
    }
    return { updatedCount: updates.length };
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
