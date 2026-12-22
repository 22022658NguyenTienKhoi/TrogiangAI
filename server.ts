import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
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
  type QuestionOption,
  type SlidePayload,
  users,
} from './src/db/schema.ts';
import {
  enrollStudentInClass,
  getAssistantItemsWithQuestions,
  getOrCreateUser,
  listAssistantAttemptsSummary,
  listAssistantQuestions,
  listClasses,
  listClassStudents,
  listColdCallStats,
  listCourseAssistants,
  listCourseChatFeedback,
  listCourseClasses,
  listCourseGrades,
  listCourseMaterials,
  listCoursesWithCounts,
  listItemQuestions,
  markSlideCompleted,
  removeClassStudent,
  sanitizeUser,
  switchUserRole,
  syncClassStudentsToCourseGrades,
  syncStudentCourseGrades,
  updateAssistantInfo,
  updateClassStudent,
  updateGradeRecordsBatch,
} from './src/db/queries.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { hashPassword, signLocalToken, verifyPassword } from './src/lib/local-auth.ts';
import { ai, audioAi } from './src/lib/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.resolve(__dirname, 'uploads', 'materials');

const app = express();
app.use(express.json({ limit: '30mb' }));

// In-memory LRU cache for generated TTS WAV audio per slide item
const ttsCache = new Map<number, { audioBase64: string; mimeType: string }>();

let schemaReadyPromise: Promise<void> | null = null;
async function ensureSchemaReady() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await fs.mkdir(UPLOAD_DIR, { recursive: true });
      await db.execute(
        sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS storage_key text;`,
      );
      await db.execute(
        sql`ALTER TABLE materials ADD COLUMN IF NOT EXISTS mime_type text;`,
      );
      await db.execute(
        sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;`,
      );
      await db.execute(
        sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS base_role text NOT NULL DEFAULT 'student';`,
      );

      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.baseRole, 'admin'))
        .limit(1);

      if (existingAdmins.length === 0) {
        const adminEmail = (process.env.ADMIN_EMAIL || 'admin@trogiang.local')
          .trim()
          .toLowerCase();
        const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123456';
        const passwordHash = hashPassword(adminPassword);

        const [existingByEmail] = await db
          .select()
          .from(users)
          .where(eq(users.email, adminEmail))
          .limit(1);

        if (existingByEmail) {
          await db
            .update(users)
            .set({
              baseRole: 'admin',
              activeRole: 'admin',
              passwordHash: existingByEmail.passwordHash ?? passwordHash,
            })
            .where(eq(users.id, existingByEmail.id));
        } else {
          await db.insert(users).values({
            uid: `local_admin_${crypto.randomUUID()}`,
            email: adminEmail,
            fullName: 'Quản trị viên',
            passwordHash,
            baseRole: 'admin',
            activeRole: 'admin',
          });
        }
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      console.error('ensureSchemaReady error:', err);
    });
  }
  return schemaReadyPromise;
}

async function saveUploadedMaterialFile(
  fileName: string,
  fileBase64?: string,
  mimeType?: string,
): Promise<{ storageKey: string; mimeType: string; byteLength: number } | null> {
  if (!fileBase64 || typeof fileBase64 !== 'string') return null;
  const cleaned = fileBase64.includes(',') ? fileBase64.split(',').pop() ?? '' : fileBase64;
  if (!cleaned) return null;
  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 20 * 1024 * 1024) {
    throw new Error('Dung lượng tệp không hợp lệ (tối đa 20 MB).');
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const safeBase = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  const storageKey = `${Date.now()}_${crypto.randomUUID()}_${safeBase || 'material.bin'}`;
  await fs.writeFile(path.join(UPLOAD_DIR, storageKey), buffer);
  return {
    storageKey,
    mimeType: mimeType?.trim() || 'application/octet-stream',
    byteLength: buffer.byteLength,
  };
}

async function removeStoredMaterialFile(storageKey: string | null | undefined) {
  if (!storageKey) return;
  const safeKey = path.basename(storageKey);
  try {
    await fs.unlink(path.join(UPLOAD_DIR, safeKey));
  } catch {
    // Ignore missing file on disk
  }
}

function csvSafeCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

async function resolveCurrentUser(req: AuthRequest) {
  await ensureSchemaReady();
  const decoded = req.user!;
  return getOrCreateUser(
    decoded.uid,
    decoded.email ?? '',
    decoded.name ?? undefined,
    decoded.picture ?? undefined,
  );
}

function isInstructorOrAdmin(role: string): boolean {
  return role === 'instructor' || role === 'admin';
}

// ==========================================
// AUTH & PROFILE (LOCAL + FIREBASE + RBAC)
// ==========================================
app.post('/api/auth/register', async (req, res) => {
  try {
    await ensureSchemaReady();
    const { fullName, email, password } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
    };

    const trimmedName = (fullName ?? '').trim();
    const normalizedEmail = (email ?? '').trim().toLowerCase();
    const rawPass = password ?? '';

    if (!trimmedName || !normalizedEmail || rawPass.length < 6) {
      res.status(400).json({
        error: 'Vui lòng nhập họ tên, email hợp lệ và mật khẩu tối thiểu 6 ký tự.',
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing && existing.passwordHash) {
      res.status(409).json({
        error: 'Email này đã được đăng ký. Vui lòng chuyển sang Đăng nhập.',
      });
      return;
    }

    const passwordHash = hashPassword(rawPass);
    let savedUser: typeof users.$inferSelect;

    if (existing) {
      const [updated] = await db
        .update(users)
        .set({
          fullName: trimmedName,
          passwordHash,
        })
        .where(eq(users.id, existing.id))
        .returning();
      savedUser = updated;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          email: normalizedEmail,
          fullName: trimmedName,
          passwordHash,
          baseRole: 'student',
          activeRole: 'student',
        })
        .returning();
      savedUser = created;
    }

    const token = signLocalToken({
      uid: savedUser.uid,
      email: savedUser.email,
      name: savedUser.fullName,
    });

    res.status(201).json({ token, user: sanitizeUser(savedUser) });
  } catch (error) {
    console.error('POST /api/auth/register failed:', error);
    res.status(500).json({ error: 'Không thể đăng ký tài khoản.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureSchemaReady();
    const { email, password } = req.body as {
      email?: string;
      password?: string;
    };

    const normalizedEmail = (email ?? '').trim().toLowerCase();
    const rawPass = password ?? '';
    if (!normalizedEmail || !rawPass) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
      return;
    }

    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!userRow || !userRow.passwordHash || !verifyPassword(rawPass, userRow.passwordHash)) {
      res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
      return;
    }

    const token = signLocalToken({
      uid: userRow.uid,
      email: userRow.email,
      name: userRow.fullName,
    });

    res.json({ token, user: sanitizeUser(userRow) });
  } catch (error) {
    console.error('POST /api/auth/login failed:', error);
    res.status(500).json({ error: 'Không thể đăng nhập lúc này.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    res.json({ user });
  } catch (error) {
    console.error('GET /api/me failed:', error);
    res.status(500).json({ error: 'Không thể tải thông tin tài khoản.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const { fullName, studentCode } = req.body as {
      fullName?: string;
      studentCode?: string | null;
    };
    const nextName = typeof fullName === 'string' && fullName.trim() ? fullName.trim() : user.fullName;
    const nextCode =
      studentCode === undefined
        ? user.studentCode
        : typeof studentCode === 'string' && studentCode.trim()
          ? studentCode.trim().toUpperCase()
          : null;

    const [updated] = await db
      .update(users)
      .set({ fullName: nextName, studentCode: nextCode })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: sanitizeUser(updated) });
  } catch (error) {
    console.error('PATCH /api/me failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ.' });
  }
});

app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await resolveCurrentUser(req);
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
      return;
    }

    const [userRow] = await db.select().from(users).where(eq(users.id, current.id)).limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    if (userRow.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, userRow.passwordHash)) {
        res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
        return;
      }
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(newPassword) })
      .where(eq(users.id, userRow.id));

    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/auth/change-password failed:', error);
    res.status(500).json({ error: 'Không thể đổi mật khẩu.' });
  }
});

app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await resolveCurrentUser(req);
    if (current.activeRole !== 'admin' && current.baseRole !== 'admin') {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền quản lý người dùng.' });
      return;
    }
    const allUsers = await db.select().from(users).orderBy(asc(users.id));
    res.json({ users: allUsers.map(sanitizeUser) });
  } catch (error) {
    console.error('GET /api/users failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách người dùng.' });
  }
});

app.post('/api/users', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await resolveCurrentUser(req);
    if (current.activeRole !== 'admin' && current.baseRole !== 'admin') {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền tạo tài khoản.' });
      return;
    }
    const { fullName, email, password, role, studentCode } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      role?: string;
      studentCode?: string | null;
    };
    const trimmedName = (fullName ?? '').trim();
    const normalizedEmail = (email ?? '').trim().toLowerCase();
    const rawPass = password ?? '';
    const targetRole =
      role === 'admin' || role === 'instructor' || role === 'student' ? role : 'student';

    if (!trimmedName || !normalizedEmail || rawPass.length < 6) {
      res.status(400).json({
        error: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu tối thiểu 6 ký tự.',
      });
      return;
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'Email tài khoản đã tồn tại.' });
      return;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: `local_${crypto.randomUUID()}`,
        email: normalizedEmail,
        fullName: trimmedName,
        studentCode: studentCode?.trim() ? studentCode.trim().toUpperCase() : null,
        passwordHash: hashPassword(rawPass),
        baseRole: targetRole,
        activeRole: targetRole,
      })
      .returning();

    res.status(201).json({ user: sanitizeUser(created) });
  } catch (error) {
    console.error('POST /api/users failed:', error);
    res.status(500).json({ error: 'Không thể tạo tài khoản mới.' });
  }
});

app.patch('/api/users/:userId/role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await resolveCurrentUser(req);
    if (current.activeRole !== 'admin' && current.baseRole !== 'admin') {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền phân quyền người dùng.' });
      return;
    }
    const userId = Number(req.params.userId);
    const { role } = req.body as { role?: string };
    if (role !== 'instructor' && role !== 'student' && role !== 'admin') {
      res.status(400).json({ error: 'Vai trò không hợp lệ.' });
      return;
    }
    const updated = await switchUserRole(userId, role, true);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy người dùng.' });
      return;
    }
    res.json({ user: updated });
  } catch (error) {
    console.error('PATCH /api/users/:userId/role failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật vai trò người dùng.' });
  }
});

app.delete('/api/users/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const current = await resolveCurrentUser(req);
    if (current.activeRole !== 'admin' && current.baseRole !== 'admin') {
      res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền xóa tài khoản.' });
      return;
    }
    const userId = Number(req.params.userId);
    if (userId === current.id) {
      res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
      return;
    }
    const deleted = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy người dùng.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/users/:userId failed:', error);
    res.status(500).json({ error: 'Không thể xóa người dùng.' });
  }
});

app.post('/api/auth/switch-role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const { role } = req.body as { role?: string };
    if (role !== 'instructor' && role !== 'student' && role !== 'admin') {
      res.status(400).json({ error: 'Vai trò không hợp lệ.' });
      return;
    }
    const baseRole = user.baseRole ?? user.activeRole;
    if (baseRole === 'student' && role !== 'student') {
      res.status(403).json({ error: 'Tài khoản Sinh viên không có quyền chuyển vai trò.' });
      return;
    }
    if (baseRole === 'instructor' && role === 'admin') {
      res.status(403).json({ error: 'Tài khoản Giảng viên không có quyền chuyển sang Quản trị viên.' });
      return;
    }
    const updated = await switchUserRole(user.id, role, false);
    res.json({ user: updated });
  } catch (error) {
    console.error('POST /api/auth/switch-role failed:', error);
    res.status(500).json({ error: 'Không thể chuyển vai trò.' });
  }
});

// ==========================================
// GLOBAL CATALOG: COURSES, CLASSES, ANALYTICS
// ==========================================
app.get('/api/courses', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const semester = String(req.query.semester ?? '').trim();

    let rows = await listCoursesWithCounts();
    if (q) {
      rows = rows.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q),
      );
    }
    if (semester && semester !== 'all') {
      rows = rows.filter((c) => c.semester === semester);
    }
    res.json({ courses: rows });
  } catch (error) {
    console.error('GET /api/courses failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách học phần.' });
  }
});

app.post('/api/courses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({
        error: 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền tạo học phần.',
      });
      return;
    }

    const body = req.body as {
      code?: unknown;
      semester?: unknown;
      title?: unknown;
      description?: unknown;
      classIds?: unknown;
    };

    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const semester = typeof body.semester === 'string' ? body.semester.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';

    if (!code || !semester || !title) {
      res.status(400).json({
        error: 'Vui lòng nhập đầy đủ mã học phần, học kỳ và tên học phần.',
      });
      return;
    }
    if (code.length > 64 || semester.length > 64 || title.length > 200 || description.length > 1000) {
      res.status(400).json({ error: 'Thông tin học phần vượt quá độ dài cho phép.' });
      return;
    }

    const [existing] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.code, code))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'Mã học phần đã tồn tại.' });
      return;
    }

    const [created] = await db
      .insert(courses)
      .values({
        code,
        semester,
        title,
        description,
      })
      .returning();

    if (Array.isArray(body.classIds) && body.classIds.length > 0) {
      const uniqueClassIds = Array.from(
        new Set(
          body.classIds
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0),
        ),
      );

      if (uniqueClassIds.length > 0) {
        const validClasses = await db
          .select({ id: classes.id })
          .from(classes)
          .where(inArray(classes.id, uniqueClassIds));

        if (validClasses.length > 0) {
          await db
            .insert(courseClasses)
            .values(validClasses.map((cls) => ({ courseId: created.id, classId: cls.id })))
            .onConflictDoNothing();
        }
      }
    }

    res.status(201).json({
      course: {
        ...created,
        assistantCount: 0,
        aiMaterialCount: 0,
      },
    });
  } catch (error) {
    console.error('POST /api/courses failed:', error);
    res.status(500).json({ error: 'Không thể tạo học phần mới.' });
  }
});

app.patch('/api/courses/:courseId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({
        error: 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền chỉnh sửa học phần.',
      });
      return;
    }

    const courseId = Number(req.params.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      res.status(400).json({ error: 'Mã học phần không hợp lệ.' });
      return;
    }

    const [existingCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    if (!existingCourse) {
      res.status(404).json({ error: 'Không tìm thấy học phần.' });
      return;
    }

    const body = req.body as {
      code?: unknown;
      semester?: unknown;
      title?: unknown;
      description?: unknown;
      classIds?: unknown;
    };

    const code = typeof body.code === 'string' ? body.code.trim() : existingCourse.code;
    const semester =
      typeof body.semester === 'string' ? body.semester.trim() : existingCourse.semester;
    const title = typeof body.title === 'string' ? body.title.trim() : existingCourse.title;
    const description =
      typeof body.description === 'string' ? body.description.trim() : existingCourse.description;

    if (!code || !semester || !title) {
      res.status(400).json({
        error: 'Vui lòng nhập đầy đủ mã học phần, học kỳ và tên học phần.',
      });
      return;
    }
    if (
      code.length > 64 ||
      semester.length > 64 ||
      title.length > 200 ||
      description.length > 1000
    ) {
      res.status(400).json({ error: 'Thông tin học phần vượt quá độ dài cho phép.' });
      return;
    }

    const [duplicate] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(and(eq(courses.code, code), ne(courses.id, courseId)))
      .limit(1);
    if (duplicate) {
      res.status(409).json({ error: 'Mã học phần đã tồn tại.' });
      return;
    }

    const [updated] = await db
      .update(courses)
      .set({ code, semester, title, description })
      .where(eq(courses.id, courseId))
      .returning();

    if (Array.isArray(body.classIds)) {
      const uniqueClassIds = Array.from(
        new Set(
          body.classIds
            .map((id) => Number(id))
            .filter((id) => Number.isInteger(id) && id > 0),
        ),
      );

      await db.delete(courseClasses).where(eq(courseClasses.courseId, courseId));

      if (uniqueClassIds.length > 0) {
        const validClasses = await db
          .select({ id: classes.id })
          .from(classes)
          .where(inArray(classes.id, uniqueClassIds));

        if (validClasses.length > 0) {
          await db
            .insert(courseClasses)
            .values(validClasses.map((cls) => ({ courseId, classId: cls.id })))
            .onConflictDoNothing();

          for (const cls of validClasses) {
            await syncClassStudentsToCourseGrades(courseId, cls.id);
          }
        }
      }
    }

    res.json({ course: updated });
  } catch (error) {
    console.error('PATCH /api/courses/:courseId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật học phần.' });
  }
});

app.delete('/api/courses/:courseId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({
        error: 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền xóa học phần.',
      });
      return;
    }

    const courseId = Number(req.params.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      res.status(400).json({ error: 'Mã học phần không hợp lệ.' });
      return;
    }

    const deleted = await db
      .delete(courses)
      .where(eq(courses.id, courseId))
      .returning({ id: courses.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy học phần.' });
      return;
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/courses/:courseId failed:', error);
    res.status(500).json({ error: 'Không thể xóa học phần.' });
  }
});

app.get('/api/classes', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const q = String(req.query.q ?? '').trim().toLowerCase();
    let rows = await listClasses();
    if (q) {
      rows = rows.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.description ?? '').toLowerCase().includes(q),
      );
    }
    res.json({ classes: rows });
  } catch (error) {
    console.error('GET /api/classes failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách lớp học.' });
  }
});

app.post('/api/classes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({
        error: 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền tạo lớp học.',
      });
      return;
    }

    const body = req.body as {
      name?: unknown;
      description?: unknown;
      studentCount?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const rawCount = body.studentCount !== undefined && body.studentCount !== '' ? Number(body.studentCount) : 0;

    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên lớp học.' });
      return;
    }
    if (name.length > 160 || description.length > 500) {
      res.status(400).json({ error: 'Thông tin lớp học vượt quá độ dài cho phép.' });
      return;
    }
    if (!Number.isInteger(rawCount) || rawCount < 0 || rawCount > 50000) {
      res.status(400).json({ error: 'Sĩ số lớp học phải là số nguyên không âm hợp lệ.' });
      return;
    }

    const [existing] = await db
      .select({ id: classes.id })
      .from(classes)
      .where(eq(classes.name, name))
      .limit(1);
    if (existing) {
      res.status(409).json({ error: 'Tên lớp học đã tồn tại.' });
      return;
    }

    const [created] = await db
      .insert(classes)
      .values({
        name,
        description: description || null,
        studentCount: rawCount,
      })
      .returning();

    res.status(201).json({ classItem: created });
  } catch (error) {
    console.error('POST /api/classes failed:', error);
    res.status(500).json({ error: 'Không thể tạo lớp học mới.' });
  }
});

app.patch('/api/classes/:classId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({
        error: 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền chỉnh sửa lớp học.',
      });
      return;
    }

    const classId = Number(req.params.classId);
    if (!Number.isInteger(classId) || classId <= 0) {
      res.status(400).json({ error: 'Mã lớp học không hợp lệ.' });
      return;
    }

    const [existingClass] = await db
      .select()
      .from(classes)
      .where(eq(classes.id, classId))
      .limit(1);
    if (!existingClass) {
      res.status(404).json({ error: 'Không tìm thấy lớp học.' });
      return;
    }

    const body = req.body as {
      name?: unknown;
      description?: unknown;
      studentCount?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim() : existingClass.name;
    const description =
      typeof body.description === 'string'
        ? body.description.trim()
        : (existingClass.description ?? '');
    const rawCount =
      body.studentCount !== undefined && body.studentCount !== ''
        ? Number(body.studentCount)
        : existingClass.studentCount;

    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên lớp học.' });
      return;
    }
    if (name.length > 160 || description.length > 500) {
      res.status(400).json({ error: 'Thông tin lớp học vượt quá độ dài cho phép.' });
      return;
    }
    if (!Number.isInteger(rawCount) || rawCount < 0 || rawCount > 50000) {
      res.status(400).json({ error: 'Sĩ số lớp học phải là số nguyên không âm hợp lệ.' });
      return;
    }

    const [duplicate] = await db
      .select({ id: classes.id })
      .from(classes)
      .where(and(eq(classes.name, name), ne(classes.id, classId)))
      .limit(1);
    if (duplicate) {
      res.status(409).json({ error: 'Tên lớp học đã tồn tại.' });
      return;
    }

    const [updated] = await db
      .update(classes)
      .set({
        name,
        description: description || null,
        studentCount: rawCount,
      })
      .where(eq(classes.id, classId))
      .returning();

    res.json({ classItem: updated });
  } catch (error) {
    console.error('PATCH /api/classes/:classId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật lớp học.' });
  }
});

app.delete('/api/classes/:classId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({
        error: 'Chỉ Giảng viên hoặc Quản trị viên mới có quyền xóa lớp học.',
      });
      return;
    }

    const classId = Number(req.params.classId);
    if (!Number.isInteger(classId) || classId <= 0) {
      res.status(400).json({ error: 'Mã lớp học không hợp lệ.' });
      return;
    }

    const deleted = await db
      .delete(classes)
      .where(eq(classes.id, classId))
      .returning({ id: classes.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy lớp học.' });
      return;
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/classes/:classId failed:', error);
    res.status(500).json({ error: 'Không thể xóa lớp học.' });
  }
});

app.get('/api/classes/:classId/students', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const classId = Number(req.params.classId);
    if (!Number.isInteger(classId)) {
      res.status(400).json({ error: 'Mã lớp không hợp lệ.' });
      return;
    }
    const students = await listClassStudents(classId);
    res.json({ students });
  } catch (error) {
    console.error('GET /api/classes/:classId/students failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách sinh viên.' });
  }
});

app.post('/api/classes/:classId/students', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được thêm sinh viên.' });
      return;
    }
    const classId = Number(req.params.classId);
    if (!Number.isInteger(classId) || classId <= 0) {
      res.status(400).json({ error: 'Mã lớp không hợp lệ.' });
      return;
    }

    const { email, studentCode, lastName, firstName } = req.body as {
      email?: string;
      studentCode?: string;
      lastName?: string;
      firstName?: string;
    };

    const trimmedEmail = (email ?? '').trim().toLowerCase();
    const trimmedCode = (studentCode ?? '').trim();
    const trimmedLast = (lastName ?? '').trim();
    const trimmedFirst = (firstName ?? '').trim();

    if (!trimmedEmail || !trimmedCode || !trimmedFirst) {
      res.status(400).json({
        error: 'Vui lòng nhập đầy đủ Email, Mã sinh viên và Tên sinh viên.',
      });
      return;
    }

    const result = await enrollStudentInClass(classId, {
      email: trimmedEmail,
      studentCode: trimmedCode,
      lastName: trimmedLast,
      firstName: trimmedFirst,
    });

    if (result.alreadyEnrolled) {
      res.status(409).json({ error: 'Sinh viên này đã có trong danh sách lớp.' });
      return;
    }

    res.status(201).json({ student: result.student });
  } catch (error) {
    console.error('POST /api/classes/:classId/students failed:', error);
    res.status(500).json({ error: 'Không thể thêm sinh viên vào lớp.' });
  }
});

app.patch('/api/classes/:classId/students/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được sửa thông tin sinh viên.' });
      return;
    }
    const classId = Number(req.params.classId);
    const userId = Number(req.params.userId);
    if (!Number.isInteger(classId) || !Number.isInteger(userId)) {
      res.status(400).json({ error: 'Tham số không hợp lệ.' });
      return;
    }

    const { email, studentCode, lastName, firstName } = req.body as {
      email?: string;
      studentCode?: string;
      lastName?: string;
      firstName?: string;
    };

    const updated = await updateClassStudent(classId, userId, {
      email,
      studentCode,
      lastName,
      firstName,
    });

    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy sinh viên trong lớp.' });
      return;
    }

    res.json({ student: updated });
  } catch (error) {
    console.error('PATCH /api/classes/:classId/students/:userId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật thông tin sinh viên.' });
  }
});

app.delete('/api/classes/:classId/students/:userId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa sinh viên khỏi lớp.' });
      return;
    }
    const classId = Number(req.params.classId);
    const userId = Number(req.params.userId);
    if (!Number.isInteger(classId) || !Number.isInteger(userId)) {
      res.status(400).json({ error: 'Tham số không hợp lệ.' });
      return;
    }

    const removed = await removeClassStudent(classId, userId);
    if (!removed) {
      res.status(404).json({ error: 'Không tìm thấy sinh viên trong lớp.' });
      return;
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/classes/:classId/students/:userId failed:', error);
    res.status(500).json({ error: 'Không thể xóa sinh viên khỏi lớp.' });
  }
});

app.get('/api/analytics/global', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const allClasses = await listClasses();
    const allGrades = await db
      .select({
        email: users.email,
        fullName: users.fullName,
        quizAvg: gradeRecords.quizAvgScore,
        selfStudy: gradeRecords.selfStudyScore,
        className: classes.name,
      })
      .from(gradeRecords)
      .innerJoin(users, eq(gradeRecords.userId, users.id))
      .innerJoin(classes, eq(gradeRecords.classId, classes.id))
      .orderBy(desc(gradeRecords.quizAvgScore));

    const allAttempts = await db
      .select({
        score: quizAttempts.score,
        status: quizAttempts.status,
        assistantTitle: assistants.title,
        email: users.email,
        fullName: users.fullName,
      })
      .from(quizAttempts)
      .innerJoin(assistants, eq(quizAttempts.assistantId, assistants.id))
      .innerJoin(users, eq(quizAttempts.userId, users.id))
      .orderBy(desc(quizAttempts.score));

    const submitted = allAttempts.filter((a) => a.status === 'submitted');
    const inProgress = allAttempts.filter((a) => a.status === 'in_progress');
    const aborted = allAttempts.filter((a) => a.status === 'aborted');

    const completedCount = submitted.length;
    const doingCount = inProgress.length;
    const expiredCount = aborted.length;
    const totalAttempts = completedCount + doingCount + expiredCount;

    const passCount = submitted.filter((a) => a.score >= 5).length;
    const failCount = submitted.filter((a) => a.score < 5).length;

    const allCoursesCount = (await db.select({ id: courses.id }).from(courses)).length;

    res.json({
      courseCount: allCoursesCount,
      classCount: allClasses.length,
      classHeadcounts: allClasses.map((c) => ({
        name: c.name,
        shortName: c.name.length > 26 ? `${c.name.slice(0, 24)}...` : c.name,
        studentCount: c.studentCount,
      })),
      completionBreakdown: [
        { name: 'Đã hoàn thành', value: completedCount, color: '#22C55E' },
        { name: 'Đang làm bài', value: doingCount, color: '#F59E0B' },
        { name: 'Hết hạn', value: expiredCount, color: '#EF4444' },
      ],
      totalAttempts,
      passFailBreakdown: [
        { name: 'Pass', value: passCount, color: '#22C55E' },
        { name: 'Fail', value: failCount, color: '#EF4444' },
      ],
      topScoresByModule: submitted.slice(0, 10),
      averageScores: allGrades.map((g) => ({
        email: g.email,
        fullName: g.fullName,
        avgScore: Number(((g.selfStudy + g.quizAvg) / 2).toFixed(2)),
        quizAvg: g.quizAvg,
      })),
    });
  } catch (error) {
    console.error('GET /api/analytics/global failed:', error);
    res.status(500).json({ error: 'Không thể tải dữ liệu phân tích tổng quan.' });
  }
});

// ==========================================
// COURSE-SCOPED ROUTES
// ==========================================
app.get('/api/courses/:courseId', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    const [course] = await db.select().from(courses).where(eq(courses.id, courseId)).limit(1);
    if (!course) {
      res.status(404).json({ error: 'Không tìm thấy học phần.' });
      return;
    }
    const courseClassList = await listCourseClasses(courseId);
    res.json({ course, classes: courseClassList });
  } catch (error) {
    console.error('GET /api/courses/:courseId failed:', error);
    res.status(500).json({ error: 'Không thể tải thông tin học phần.' });
  }
});

app.get('/api/courses/:courseId/assistants', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    const q = String(req.query.q ?? '').trim().toLowerCase();
    let rows = await listCourseAssistants(courseId);
    if (q) {
      rows = rows.filter(
        (a) => a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q),
      );
    }
    res.json({ assistants: rows });
  } catch (error) {
    console.error('GET /api/courses/:courseId/assistants failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách trợ giảng.' });
  }
});

app.post('/api/courses/:courseId/assistants', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được tạo trợ giảng.' });
      return;
    }
    const courseId = Number(req.params.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      res.status(400).json({ error: 'Mã học phần không hợp lệ.' });
      return;
    }

    const { title, description, readingHtml } = req.body as {
      title?: string;
      description?: string;
      readingHtml?: string;
    };

    const trimmedTitle = (title ?? '').trim();
    const trimmedDesc = (description ?? '').trim();
    if (!trimmedTitle) {
      res.status(400).json({ error: 'Vui lòng nhập tên trợ giảng / bài học.' });
      return;
    }

    const existingAssts = await listCourseAssistants(courseId);
    const [created] = await db
      .insert(assistants)
      .values({
        courseId,
        title: trimmedTitle,
        description: trimmedDesc || trimmedTitle,
        sortOrder: existingAssts.length + 1,
        readingHtml: typeof readingHtml === 'string' ? readingHtml : '',
      })
      .returning();

    await db.insert(assistantItems).values({
      assistantId: created.id,
      itemType: 'slide',
      sortOrder: 1,
      displayLabel: '1',
      title: `Tổng quan: ${trimmedTitle}`,
      audioDurationSec: 25,
      transcript: `Chào mừng bạn đến với bài học ${trimmedTitle}. ${trimmedDesc || ''}`.trim(),
      slidePayload: {
        theme: 'cover',
        moduleTag: 'BÀI HỌC MỚI',
        sessionTag: 'AI TRỢ GIẢNG',
        headline: trimmedTitle,
        subtitle: trimmedDesc || 'Nội dung bài giảng tương tác',
        kicker: 'CHƯƠNG TRÌNH ĐÀO TẠO AI TRỢ GIẢNG',
        pageTag: '01 / 01',
      },
    });

    res.status(201).json({ assistant: created });
  } catch (error) {
    console.error('POST /api/courses/:courseId/assistants failed:', error);
    res.status(500).json({ error: 'Không thể tạo trợ giảng mới.' });
  }
});

app.patch('/api/assistants/:assistantId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được chỉnh sửa.' });
      return;
    }
    const assistantId = Number(req.params.assistantId);
    const { title, description, readingHtml } = req.body as {
      title?: string;
      description?: string;
      readingHtml?: string;
    };
    const payload: { title?: string; description?: string; readingHtml?: string } = {};
    if (typeof title === 'string' && title.trim()) payload.title = title.trim();
    if (typeof description === 'string') payload.description = description.trim();
    if (typeof readingHtml === 'string') payload.readingHtml = readingHtml;

    const [existingAsst] = await db
      .select()
      .from(assistants)
      .where(eq(assistants.id, assistantId))
      .limit(1);
    if (!existingAsst) {
      res.status(404).json({ error: 'Không tìm thấy trợ giảng.' });
      return;
    }

    const updated = await updateAssistantInfo(assistantId, payload);
    if (!updated) {
      res.status(404).json({ error: 'Không tìm thấy trợ giảng.' });
      return;
    }

    // Keep linked material metadata synchronized when assistant title/description changes
    if (payload.title || payload.description !== undefined) {
      const matUpdate: { title?: string; description?: string | null } = {};
      if (payload.title) matUpdate.title = payload.title;
      if (payload.description !== undefined) matUpdate.description = payload.description || null;

      if (updated.materialId) {
        await db.update(materials).set(matUpdate).where(eq(materials.id, updated.materialId));
      }
      await db
        .update(materials)
        .set(matUpdate)
        .where(
          and(
            eq(materials.courseId, updated.courseId),
            eq(materials.kind, 'source'),
            eq(materials.title, existingAsst.title),
          ),
        );
    }

    res.json({ assistant: updated });
  } catch (error) {
    console.error('PATCH /api/assistants/:assistantId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật trợ giảng.' });
  }
});

app.delete('/api/assistants/:assistantId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa trợ giảng.' });
      return;
    }
    const assistantId = Number(req.params.assistantId);
    if (!Number.isInteger(assistantId) || assistantId <= 0) {
      res.status(400).json({ error: 'Mã trợ giảng không hợp lệ.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(assistants)
      .where(eq(assistants.id, assistantId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy trợ giảng.' });
      return;
    }

    await db.delete(assistants).where(eq(assistants.id, assistantId));

    if (existing.materialId) {
      const remaining = await db
        .select({ id: assistants.id })
        .from(assistants)
        .where(eq(assistants.materialId, existing.materialId))
        .limit(1);
      if (remaining.length === 0) {
        await db
          .update(materials)
          .set({ ingestionStatus: 'uploaded' })
          .where(eq(materials.id, existing.materialId));
      }
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/assistants/:assistantId failed:', error);
    res.status(500).json({ error: 'Không thể xóa trợ giảng.' });
  }
});

// ==========================================
// AI SLIDE LECTURE, TTS, PROGRESS & CHAT
// ==========================================
app.get('/api/assistants/:assistantId/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    const data = await getAssistantItemsWithQuestions(assistantId, user.id);
    if (!data) {
      res.status(404).json({ error: 'Không tìm thấy bài giảng.' });
      return;
    }
    res.json(data);
  } catch (error) {
    console.error('GET /api/assistants/:assistantId/items failed:', error);
    res.status(500).json({ error: 'Không thể tải bài giảng AI.' });
  }
});

app.post('/api/items/:itemId/progress', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const itemId = Number(req.params.itemId);
    const { assistantId } = req.body as { assistantId?: number };
    if (!assistantId) {
      res.status(400).json({ error: 'Thiếu mã trợ giảng.' });
      return;
    }
    await markSlideCompleted(user.id, Number(assistantId), itemId);
    await syncStudentCourseGrades(user.id, Number(assistantId));
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/items/:itemId/progress failed:', error);
    res.status(500).json({ error: 'Không thể lưu tiến độ slide.' });
  }
});

app.get('/api/items/:itemId/questions', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const itemId = Number(req.params.itemId);
    const rows = await listItemQuestions(itemId);
    res.json({ questions: rows });
  } catch (error) {
    console.error('GET /api/items/:itemId/questions failed:', error);
    res.status(500).json({ error: 'Không thể kiểm tra câu hỏi của slide.' });
  }
});

app.post('/api/assistants/:assistantId/items', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được thêm slide.' });
      return;
    }
    const assistantId = Number(req.params.assistantId);
    if (!Number.isInteger(assistantId) || assistantId <= 0) {
      res.status(400).json({ error: 'Mã trợ giảng không hợp lệ.' });
      return;
    }

    const {
      itemType,
      displayLabel,
      title,
      slidePayload,
      audioDurationSec,
      transcript,
    } = req.body as {
      itemType?: 'slide' | 'video';
      displayLabel?: string;
      title?: string;
      slidePayload?: SlidePayload;
      audioDurationSec?: number;
      transcript?: string;
    };

    const trimmedTitle = (title ?? '').trim();
    if (!trimmedTitle) {
      res.status(400).json({ error: 'Vui lòng nhập tiêu đề slide.' });
      return;
    }

    const existingItems = await db
      .select({ id: assistantItems.id, sortOrder: assistantItems.sortOrder })
      .from(assistantItems)
      .where(eq(assistantItems.assistantId, assistantId))
      .orderBy(asc(assistantItems.sortOrder));

    const nextSort =
      existingItems.length > 0 ? existingItems[existingItems.length - 1].sortOrder + 1 : 1;
    const label = (displayLabel ?? '').trim() || String(existingItems.length + 1);
    const payload: SlidePayload = {
      theme: itemType === 'video' ? 'video' : (slidePayload?.theme ?? 'objectives'),
      ...slidePayload,
      headline: slidePayload?.headline?.trim() || trimmedTitle,
      pageTag:
        slidePayload?.pageTag?.trim() ||
        `${String(existingItems.length + 1).padStart(2, '0')} / ${String(existingItems.length + 1).padStart(2, '0')}`,
    };

    const [created] = await db
      .insert(assistantItems)
      .values({
        assistantId,
        itemType: itemType === 'video' ? 'video' : 'slide',
        sortOrder: nextSort,
        displayLabel: label,
        title: trimmedTitle,
        slidePayload: payload,
        audioDurationSec: Math.max(5, Math.min(3600, Number(audioDurationSec) || 25)),
        transcript: (transcript ?? '').trim() || trimmedTitle,
      })
      .returning();

    res.status(201).json({ item: { ...created, completed: false, questionCount: 0 } });
  } catch (error) {
    console.error('POST /api/assistants/:assistantId/items failed:', error);
    res.status(500).json({ error: 'Không thể thêm slide mới.' });
  }
});

app.patch('/api/items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được sửa slide.' });
      return;
    }
    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Mã slide không hợp lệ.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(assistantItems)
      .where(eq(assistantItems.id, itemId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy slide.' });
      return;
    }

    const {
      itemType,
      displayLabel,
      title,
      slidePayload,
      audioDurationSec,
      transcript,
    } = req.body as {
      itemType?: 'slide' | 'video';
      displayLabel?: string;
      title?: string;
      slidePayload?: SlidePayload;
      audioDurationSec?: number;
      transcript?: string;
    };

    const nextTitle = typeof title === 'string' && title.trim() ? title.trim() : existing.title;
    const nextType = itemType === 'video' ? 'video' : itemType === 'slide' ? 'slide' : existing.itemType;

    const [updated] = await db
      .update(assistantItems)
      .set({
        itemType: nextType,
        displayLabel:
          typeof displayLabel === 'string' && displayLabel.trim()
            ? displayLabel.trim()
            : existing.displayLabel,
        title: nextTitle,
        slidePayload: slidePayload ? { ...existing.slidePayload, ...slidePayload } : existing.slidePayload,
        audioDurationSec:
          audioDurationSec !== undefined
            ? Math.max(5, Math.min(3600, Number(audioDurationSec) || existing.audioDurationSec))
            : existing.audioDurationSec,
        transcript:
          typeof transcript === 'string' && transcript.trim()
            ? transcript.trim()
            : existing.transcript,
      })
      .where(eq(assistantItems.id, itemId))
      .returning();

    ttsCache.delete(itemId);
    res.json({ item: updated });
  } catch (error) {
    console.error('PATCH /api/items/:itemId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật slide.' });
  }
});

app.delete('/api/items/:itemId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa slide.' });
      return;
    }
    const itemId = Number(req.params.itemId);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      res.status(400).json({ error: 'Mã slide không hợp lệ.' });
      return;
    }

    const deleted = await db
      .delete(assistantItems)
      .where(eq(assistantItems.id, itemId))
      .returning({ id: assistantItems.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy slide.' });
      return;
    }

    ttsCache.delete(itemId);
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/items/:itemId failed:', error);
    res.status(500).json({ error: 'Không thể xóa slide.' });
  }
});

app.post('/api/items/:itemId/tts', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const itemId = Number(req.params.itemId);
    const cached = ttsCache.get(itemId);
    if (cached) {
      res.json(cached);
      return;
    }

    const [item] = await db
      .select()
      .from(assistantItems)
      .where(eq(assistantItems.id, itemId))
      .limit(1);
    if (!item) {
      res.status(404).json({ error: 'Không tìm thấy slide.' });
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: item.transcript,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Clear, engaging Vietnamese university lecturer explaining slide content smoothly',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'vi-VN',
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Không nhận được dữ liệu âm thanh từ Gemini TTS.' });
      return;
    }

    const payload = {
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };
    if (ttsCache.size > 40) {
      const firstKey = ttsCache.keys().next().value;
      if (firstKey !== undefined) ttsCache.delete(firstKey);
    }
    ttsCache.set(itemId, payload);
    res.json(payload);
  } catch (error) {
    console.error('POST /api/items/:itemId/tts failed:', error);
    res.status(502).json({
      error: 'Không thể tạo giọng đọc AI lúc này. Vui lòng kiểm tra GEMINI_API_KEY hoặc thử lại.',
    });
  }
});

app.get('/api/assistants/:assistantId/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    const rows = await db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.assistantId, assistantId), eq(chatMessages.userId, user.id)))
      .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id));
    res.json({ messages: rows });
  } catch (error) {
    console.error('GET /api/assistants/:assistantId/chat failed:', error);
    res.status(500).json({ error: 'Không thể tải lịch sử trò chuyện AI.' });
  }
});

app.delete('/api/assistants/:assistantId/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    await db
      .delete(chatMessages)
      .where(and(eq(chatMessages.assistantId, assistantId), eq(chatMessages.userId, user.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/assistants/:assistantId/chat failed:', error);
    res.status(500).json({ error: 'Không thể xóa lịch sử trò chuyện.' });
  }
});

app.post('/api/assistants/:assistantId/chat', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    const { message, itemId } = req.body as { message?: string; itemId?: number };
    const trimmed = (message ?? '').trim();
    if (!trimmed) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi.' });
      return;
    }

    const [asst] = await db
      .select()
      .from(assistants)
      .where(eq(assistants.id, assistantId))
      .limit(1);
    if (!asst) {
      res.status(404).json({ error: 'Không tìm thấy trợ giảng.' });
      return;
    }

    let slideContext = '';
    if (itemId) {
      const [item] = await db
        .select()
        .from(assistantItems)
        .where(eq(assistantItems.id, Number(itemId)))
        .limit(1);
      if (item) {
        slideContext = `Slide hiện tại: [${item.displayLabel}] ${item.title}\nNội dung thuyết minh: ${item.transcript}\nDữ liệu slide: ${JSON.stringify(item.slidePayload)}`;
      }
    }

    // Load last 6 messages for contextual continuity
    const history = await db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.assistantId, assistantId), eq(chatMessages.userId, user.id)))
      .orderBy(desc(chatMessages.id))
      .limit(6);

    const orderedHistory = history.reverse();

    const [savedUserMsg] = await db
      .insert(chatMessages)
      .values({
        userId: user.id,
        assistantId,
        assistantItemId: itemId ? Number(itemId) : null,
        role: 'user',
        content: trimmed,
      })
      .returning();

    const [course] = await db
      .select({ title: courses.title, description: courses.description })
      .from(courses)
      .where(eq(courses.id, asst.courseId))
      .limit(1);

    const systemInstruction = `Bạn là AI TRỢ GIẢNG chuyên môn cho học phần "${course?.title ?? 'Đào tạo trực tuyến'}"${course?.description ? ` (${course.description})` : ''}.
Bài học hiện tại: ${asst.title} (${asst.description}).
${slideContext}

Nguyên tắc trả lời:
- Trả lời bằng tiếng Việt rõ ràng, súc tích, dễ hiểu kèm ví dụ minh họa phù hợp với nội dung bài học.
- Bám sát nội dung slide và bài giảng; nêu rõ nếu thông tin nằm ngoài slide.
- Dùng cấu trúc gạch đầu dòng dễ đọc, tránh dài dòng.`;

    const promptLines = orderedHistory
      .map((m) => `${m.role === 'user' ? 'Học viên' : 'AI Trợ giảng'}: ${m.content}`)
      .join('\n');
    const fullPrompt = promptLines
      ? `Lịch sử gần đây:\n${promptLines}\n\nCâu hỏi mới của học viên: ${trimmed}`
      : trimmed;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: fullPrompt,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const replyText =
      interaction.output_text?.trim() ||
      'Xin lỗi, AI Trợ giảng chưa nhận được nội dung phản hồi. Vui lòng thử đặt câu hỏi lại.';

    const [savedAiMsg] = await db
      .insert(chatMessages)
      .values({
        userId: user.id,
        assistantId,
        assistantItemId: itemId ? Number(itemId) : null,
        role: 'assistant',
        content: replyText,
      })
      .returning();

    res.json({ userMessage: savedUserMsg, assistantMessage: savedAiMsg });
  } catch (error) {
    console.error('POST /api/assistants/:assistantId/chat failed:', error);
    res.status(502).json({
      error: 'Không thể kết nối tới Gemini AI lúc này. Vui lòng kiểm tra cấu hình API key.',
    });
  }
});

// ==========================================
// AI EXERCISES, QUIZ RUNNER & COLD CALL
// ==========================================
app.get('/api/assistants/:assistantId/attempts', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    const summary = await listAssistantAttemptsSummary(assistantId);
    res.json({ students: summary });
  } catch (error) {
    console.error('GET /api/assistants/:assistantId/attempts failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách sinh viên đã làm bài.' });
  }
});

app.post(
  '/api/assistants/:assistantId/attempts/start',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const assistantId = Number(req.params.assistantId);
      const allQs = await listAssistantQuestions(assistantId);
      if (allQs.length === 0) {
        res.status(404).json({ error: 'Chưa có câu hỏi cho bài tập này.' });
        return;
      }

      const [defaultClass] = await db.select().from(classes).orderBy(asc(classes.id)).limit(1);

      const [attempt] = await db
        .insert(quizAttempts)
        .values({
          userId: user.id,
          assistantId,
          classId: defaultClass?.id ?? null,
          totalQuestions: allQs.length,
          status: 'in_progress',
          answers: {},
        })
        .returning();

      // Security: Never expose correctOption to the quiz taker before submission
      const sanitizedQuestions = allQs.map((q) => ({
        id: q.id,
        stem: q.stem,
        options: q.options,
      }));

      res.json({
        attemptId: attempt.id,
        timeLimitSec: 3600,
        questions: sanitizedQuestions,
      });
    } catch (error) {
      console.error('POST /api/assistants/:assistantId/attempts/start failed:', error);
      res.status(500).json({ error: 'Không thể khởi tạo bài tập AI.' });
    }
  },
);

app.post('/api/attempts/:attemptId/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const attemptId = Number(req.params.attemptId);
    const { answers } = req.body as { answers?: Record<string, string> };

    const [attempt] = await db
      .select()
      .from(quizAttempts)
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.userId, user.id)))
      .limit(1);

    if (!attempt) {
      res.status(404).json({ error: 'Không tìm thấy lượt làm bài.' });
      return;
    }

    const allQs = await listAssistantQuestions(attempt.assistantId);
    const submittedAnswers = answers ?? {};
    let correctCount = 0;
    const review = allQs.map((q) => {
      const selected = submittedAnswers[String(q.id)] ?? null;
      const isCorrect = selected === q.correctOption;
      if (isCorrect) correctCount += 1;
      return {
        questionId: q.id,
        stem: q.stem,
        selectedOption: selected,
        correctOption: q.correctOption,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const score =
      allQs.length > 0 ? Math.round((correctCount / allQs.length) * 10 * 100) / 100 : 0;

    const [updated] = await db
      .update(quizAttempts)
      .set({
        submittedAt: new Date(),
        score,
        correctCount,
        totalQuestions: allQs.length,
        status: 'submitted',
        answers: submittedAnswers,
      })
      .where(eq(quizAttempts.id, attempt.id))
      .returning();

    await syncStudentCourseGrades(user.id, attempt.assistantId);

    res.json({ attempt: updated, review });
  } catch (error) {
    console.error('POST /api/attempts/:attemptId/submit failed:', error);
    res.status(500).json({ error: 'Không thể nộp bài tập.' });
  }
});

app.post('/api/attempts/:attemptId/abort', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const attemptId = Number(req.params.attemptId);
    await db
      .update(quizAttempts)
      .set({ status: 'aborted', submittedAt: new Date() })
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.userId, user.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/attempts/:attemptId/abort failed:', error);
    res.status(500).json({ error: 'Không thể hủy lượt làm bài.' });
  }
});

app.get('/api/assistants/:assistantId/questions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    const rows = await listAssistantQuestions(assistantId);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.json({
        questions: rows.map((q) => ({
          id: q.id,
          questionSetTitle: q.questionSetTitle,
          stem: q.stem,
          options: q.options,
        })),
      });
      return;
    }
    res.json({ questions: rows });
  } catch (error) {
    console.error('GET /api/assistants/:assistantId/questions failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách câu hỏi.' });
  }
});

app.post('/api/assistants/:assistantId/questions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được thêm câu hỏi.' });
      return;
    }
    const assistantId = Number(req.params.assistantId);
    if (!Number.isInteger(assistantId) || assistantId <= 0) {
      res.status(400).json({ error: 'Mã trợ giảng không hợp lệ.' });
      return;
    }

    const {
      assistantItemId,
      questionSetTitle,
      stem,
      options,
      correctOption,
      explanation,
    } = req.body as {
      assistantItemId?: number | null;
      questionSetTitle?: string;
      stem?: string;
      options?: QuestionOption[];
      correctOption?: 'A' | 'B' | 'C' | 'D';
      explanation?: string;
    };

    const trimmedStem = (stem ?? '').trim();
    if (!trimmedStem || !Array.isArray(options) || options.length !== 4) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung câu hỏi và đủ 4 đáp án A, B, C, D.' });
      return;
    }

    const validCorrect =
      correctOption === 'A' ||
      correctOption === 'B' ||
      correctOption === 'C' ||
      correctOption === 'D'
        ? correctOption
        : 'A';

    const cleanOptions: QuestionOption[] = (['A', 'B', 'C', 'D'] as const).map((key, idx) => {
      const found = options.find((o) => o.key === key) ?? options[idx];
      return { key, text: (found?.text ?? '').trim() || `Lựa chọn ${key}` };
    });

    const [created] = await db
      .insert(questions)
      .values({
        assistantId,
        assistantItemId: assistantItemId ? Number(assistantItemId) : null,
        questionSetTitle: (questionSetTitle ?? '').trim() || 'Bộ đề tiêu chuẩn',
        stem: trimmedStem,
        options: cleanOptions,
        correctOption: validCorrect,
        explanation: (explanation ?? '').trim() || 'Đáp án được xác định theo nội dung bài giảng.',
      })
      .returning();

    res.status(201).json({ question: created });
  } catch (error) {
    console.error('POST /api/assistants/:assistantId/questions failed:', error);
    res.status(500).json({ error: 'Không thể tạo câu hỏi mới.' });
  }
});

app.patch('/api/questions/:questionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được sửa câu hỏi.' });
      return;
    }
    const questionId = Number(req.params.questionId);
    if (!Number.isInteger(questionId) || questionId <= 0) {
      res.status(400).json({ error: 'Mã câu hỏi không hợp lệ.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, questionId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
      return;
    }

    const {
      assistantItemId,
      questionSetTitle,
      stem,
      options,
      correctOption,
      explanation,
    } = req.body as {
      assistantItemId?: number | null;
      questionSetTitle?: string;
      stem?: string;
      options?: QuestionOption[];
      correctOption?: 'A' | 'B' | 'C' | 'D';
      explanation?: string;
    };

    const nextOptions: QuestionOption[] =
      Array.isArray(options) && options.length === 4
        ? (['A', 'B', 'C', 'D'] as const).map((key, idx) => {
            const found = options.find((o) => o.key === key) ?? options[idx];
            return { key, text: (found?.text ?? '').trim() || `Lựa chọn ${key}` };
          })
        : existing.options;

    const nextCorrect =
      correctOption === 'A' ||
      correctOption === 'B' ||
      correctOption === 'C' ||
      correctOption === 'D'
        ? correctOption
        : existing.correctOption;

    const [updated] = await db
      .update(questions)
      .set({
        assistantItemId:
          assistantItemId === undefined
            ? existing.assistantItemId
            : assistantItemId
              ? Number(assistantItemId)
              : null,
        questionSetTitle:
          typeof questionSetTitle === 'string' && questionSetTitle.trim()
            ? questionSetTitle.trim()
            : existing.questionSetTitle,
        stem: typeof stem === 'string' && stem.trim() ? stem.trim() : existing.stem,
        options: nextOptions,
        correctOption: nextCorrect,
        explanation:
          typeof explanation === 'string' && explanation.trim()
            ? explanation.trim()
            : existing.explanation,
      })
      .where(eq(questions.id, questionId))
      .returning();

    res.json({ question: updated });
  } catch (error) {
    console.error('PATCH /api/questions/:questionId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật câu hỏi.' });
  }
});

app.delete('/api/questions/:questionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa câu hỏi.' });
      return;
    }
    const questionId = Number(req.params.questionId);
    if (!Number.isInteger(questionId) || questionId <= 0) {
      res.status(400).json({ error: 'Mã câu hỏi không hợp lệ.' });
      return;
    }

    const deleted = await db
      .delete(questions)
      .where(eq(questions.id, questionId))
      .returning({ id: questions.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
      return;
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/questions/:questionId failed:', error);
    res.status(500).json({ error: 'Không thể xóa câu hỏi.' });
  }
});

app.get('/api/assistants/:assistantId/cold-call', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const assistantId = Number(req.params.assistantId);
    const sessions = await listColdCallStats(assistantId);
    res.json({ sessions });
  } catch (error) {
    console.error('GET /api/assistants/:assistantId/cold-call failed:', error);
    res.status(500).json({ error: 'Không thể tải thống kê gọi trả lời.' });
  }
});

app.post('/api/cold-call/assign', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được giao câu hỏi trực tiếp trên lớp.' });
      return;
    }
    const {
      assistantId,
      classId,
      questionId,
      targetUserId,
      targetLabel,
      durationSec,
      recordedOption,
      optionCounts: customOptionCounts,
    } = req.body as {
      assistantId: number;
      classId: number;
      questionId: number;
      targetUserId?: number | null;
      targetLabel: string;
      durationSec: number;
      recordedOption?: 'A' | 'B' | 'C' | 'D' | null;
      optionCounts?: Partial<Record<'A' | 'B' | 'C' | 'D', number>>;
    };

    const [q] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, Number(questionId)))
      .limit(1);
    if (!q) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
      return;
    }

    const optionCounts: Record<'A' | 'B' | 'C' | 'D', number> = {
      A: Math.max(0, Number(customOptionCounts?.A) || 0),
      B: Math.max(0, Number(customOptionCounts?.B) || 0),
      C: Math.max(0, Number(customOptionCounts?.C) || 0),
      D: Math.max(0, Number(customOptionCounts?.D) || 0),
    };

    if (recordedOption === 'A' || recordedOption === 'B' || recordedOption === 'C' || recordedOption === 'D') {
      optionCounts[recordedOption] += 1;
    }

    const correctKey = (q.correctOption as 'A' | 'B' | 'C' | 'D') || 'A';
    const total = optionCounts.A + optionCounts.B + optionCounts.C + optionCounts.D;
    const correct = optionCounts[correctKey];

    const [session] = await db
      .insert(coldCallSessions)
      .values({
        assistantId: Number(assistantId),
        classId: Number(classId),
        questionId: Number(questionId),
        targetUserId: targetUserId ? Number(targetUserId) : null,
        targetLabel: targetLabel || 'Cả lớp',
        durationSec: Math.max(5, Math.min(300, Number(durationSec) || 20)),
        totalResponded: total,
        correctResponded: correct,
        optionCounts,
      })
      .returning();

    res.json({ session, correctOption: q.correctOption, explanation: q.explanation });
  } catch (error) {
    console.error('POST /api/cold-call/assign failed:', error);
    res.status(500).json({ error: 'Không thể giao câu hỏi trên lớp.' });
  }
});

app.patch('/api/cold-call/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được cập nhật kết quả gọi trả lời.' });
      return;
    }
    const sessionId = Number(req.params.sessionId);
    const [existing] = await db
      .select()
      .from(coldCallSessions)
      .where(eq(coldCallSessions.id, sessionId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Không tìm thấy phiên gọi trả lời.' });
      return;
    }
    const [q] = await db
      .select()
      .from(questions)
      .where(eq(questions.id, existing.questionId))
      .limit(1);

    const body = req.body as {
      optionCounts?: Partial<Record<'A' | 'B' | 'C' | 'D', number>>;
      recordedOption?: 'A' | 'B' | 'C' | 'D';
    };

    const nextCounts: Record<'A' | 'B' | 'C' | 'D', number> = {
      A: body.optionCounts?.A !== undefined ? Math.max(0, Number(body.optionCounts.A) || 0) : existing.optionCounts.A,
      B: body.optionCounts?.B !== undefined ? Math.max(0, Number(body.optionCounts.B) || 0) : existing.optionCounts.B,
      C: body.optionCounts?.C !== undefined ? Math.max(0, Number(body.optionCounts.C) || 0) : existing.optionCounts.C,
      D: body.optionCounts?.D !== undefined ? Math.max(0, Number(body.optionCounts.D) || 0) : existing.optionCounts.D,
    };

    if (
      body.recordedOption === 'A' ||
      body.recordedOption === 'B' ||
      body.recordedOption === 'C' ||
      body.recordedOption === 'D'
    ) {
      nextCounts[body.recordedOption] = (nextCounts[body.recordedOption] ?? 0) + 1;
    }

    const correctKey = (q?.correctOption as 'A' | 'B' | 'C' | 'D') || 'A';
    const total = nextCounts.A + nextCounts.B + nextCounts.C + nextCounts.D;
    const correct = nextCounts[correctKey];

    const [updated] = await db
      .update(coldCallSessions)
      .set({
        optionCounts: nextCounts,
        totalResponded: total,
        correctResponded: correct,
      })
      .where(eq(coldCallSessions.id, sessionId))
      .returning();

    res.json({ session: updated });
  } catch (error) {
    console.error('PATCH /api/cold-call/:sessionId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật kết quả gọi trả lời.' });
  }
});

app.delete('/api/cold-call/:sessionId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa thống kê gọi trả lời.' });
      return;
    }
    const sessionId = Number(req.params.sessionId);
    await db.delete(coldCallSessions).where(eq(coldCallSessions.id, sessionId));
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/cold-call/:sessionId failed:', error);
    res.status(500).json({ error: 'Không thể xóa thống kê gọi trả lời.' });
  }
});

// ==========================================
// CHAT FEEDBACK MODERATION
// ==========================================
app.get('/api/courses/:courseId/chat-feedback', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    const items = await listCourseChatFeedback(courseId);
    res.json({ feedback: items });
  } catch (error) {
    console.error('GET /api/courses/:courseId/chat-feedback failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách phản hồi Chat AI.' });
  }
});

app.post('/api/chat/feedback', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    const { messageId, assistantId, itemId, slideLabel, reasons, comment } = req.body as {
      messageId?: number;
      assistantId: number;
      itemId?: number;
      slideLabel?: string;
      reasons: string[];
      comment?: string;
    };

    if (!Array.isArray(reasons) || reasons.length === 0) {
      res.status(400).json({ error: 'Vui lòng chọn ít nhất một lý do phản hồi.' });
      return;
    }

    const [defaultClass] = await db.select().from(classes).orderBy(asc(classes.id)).limit(1);

    const [created] = await db
      .insert(chatFeedback)
      .values({
        messageId: messageId ? Number(messageId) : null,
        userId: user.id,
        classId: defaultClass?.id ?? null,
        assistantId: Number(assistantId),
        assistantItemId: itemId ? Number(itemId) : null,
        slideLabel: slideLabel || 'Slide 1',
        reasons,
        comment: comment?.trim() || null,
        status: 'open',
      })
      .returning();

    res.json({ feedback: created });
  } catch (error) {
    console.error('POST /api/chat/feedback failed:', error);
    res.status(500).json({ error: 'Không thể gửi phản hồi.' });
  }
});

app.patch('/api/chat-feedback/:feedbackId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xử lý phản hồi Chat AI.' });
      return;
    }
    const feedbackId = Number(req.params.feedbackId);
    const { status } = req.body as { status?: string };
    if (status !== 'open' && status !== 'reviewed' && status !== 'resolved') {
      res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
      return;
    }
    const [updated] = await db
      .update(chatFeedback)
      .set({ status, handlerName: user.fullName })
      .where(eq(chatFeedback.id, feedbackId))
      .returning();
    res.json({ feedback: updated });
  } catch (error) {
    console.error('PATCH /api/chat-feedback/:feedbackId failed:', error);
    res.status(500).json({ error: 'Không thể cập nhật trạng thái phản hồi.' });
  }
});

app.delete('/api/chat-feedback/:feedbackId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa phản hồi Chat AI.' });
      return;
    }
    const feedbackId = Number(req.params.feedbackId);
    const deleted = await db
      .delete(chatFeedback)
      .where(eq(chatFeedback.id, feedbackId))
      .returning({ id: chatFeedback.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy phản hồi.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/chat-feedback/:feedbackId failed:', error);
    res.status(500).json({ error: 'Không thể xóa phản hồi.' });
  }
});

// ==========================================
// GRADEBOOK & EXPORT
// ==========================================
app.get('/api/courses/:courseId/grades', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    const classId = req.query.classId ? Number(req.query.classId) : undefined;
    const rows = await listCourseGrades(courseId, classId);
    res.json({ grades: rows });
  } catch (error) {
    console.error('GET /api/courses/:courseId/grades failed:', error);
    res.status(500).json({ error: 'Không thể tải bảng điểm.' });
  }
});

app.patch('/api/courses/:courseId/grades', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được chỉnh sửa điểm số.' });
      return;
    }
    const courseId = Number(req.params.courseId);
    const { updates } = req.body as {
      updates: Array<{ id: number; selfStudyScore: number; quizAvgScore: number }>;
    };
    if (!Array.isArray(updates)) {
      res.status(400).json({ error: 'Dữ liệu cập nhật không hợp lệ.' });
      return;
    }
    const result = await updateGradeRecordsBatch(courseId, updates);
    res.json(result);
  } catch (error) {
    console.error('PATCH /api/courses/:courseId/grades failed:', error);
    res.status(500).json({ error: 'Không thể lưu điểm số.' });
  }
});

app.post('/api/courses/:courseId/grades/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được đồng bộ bảng điểm.' });
      return;
    }
    const courseId = Number(req.params.courseId);
    const classId = Number((req.body as { classId?: number })?.classId);
    if (!Number.isInteger(courseId) || !Number.isInteger(classId) || classId <= 0) {
      res.status(400).json({ error: 'Mã học phần hoặc mã lớp không hợp lệ.' });
      return;
    }
    const result = await syncClassStudentsToCourseGrades(courseId, classId);
    res.json(result);
  } catch (error) {
    console.error('POST /api/courses/:courseId/grades/sync failed:', error);
    res.status(500).json({ error: 'Không thể đồng bộ sinh viên vào bảng điểm.' });
  }
});

app.delete('/api/courses/:courseId/grades/:gradeId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa dòng điểm.' });
      return;
    }
    const courseId = Number(req.params.courseId);
    const gradeId = Number(req.params.gradeId);
    const deleted = await db
      .delete(gradeRecords)
      .where(and(eq(gradeRecords.id, gradeId), eq(gradeRecords.courseId, courseId)))
      .returning({ id: gradeRecords.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi điểm.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/courses/:courseId/grades/:gradeId failed:', error);
    res.status(500).json({ error: 'Không thể xóa bản ghi điểm.' });
  }
});

app.get('/api/courses/:courseId/grades/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    const classId = req.query.classId ? Number(req.query.classId) : undefined;
    const rows = await listCourseGrades(courseId, classId);

    const header = [
      '#',
      'Mã sinh viên',
      'Họ đệm',
      'Tên',
      'Email',
      'Lớp',
      'Điểm tự học',
      'Điểm TB các bài tập',
    ];
    const lines = [
      header.map(csvSafeCell).join(','),
      ...rows.map((r, i) =>
        [
          i + 1,
          r.studentCode,
          r.lastName,
          r.firstName,
          r.email,
          r.className,
          r.selfStudyScore,
          r.quizAvgScore,
        ]
          .map(csvSafeCell)
          .join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bang-diem-ai-tro-giang.csv"');
    res.send(`\uFEFF${lines.join('\n')}`);
  } catch (error) {
    console.error('GET /api/courses/:courseId/grades/export failed:', error);
    res.status(500).json({ error: 'Không thể xuất bảng điểm.' });
  }
});

// ==========================================
// LEARNING MATERIALS (HỌC LIỆU GỐC & HỌC LIỆU AI) + SYNC WITH ASSISTANTS
// ==========================================
function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugifyFileName(title: string): string {
  const ascii = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${ascii || 'Hoc_lieu_goc'}.pdf`;
}

async function syncMaterialToAssistant(
  courseId: number,
  mat: typeof materials.$inferSelect,
) {
  const existingAssts = await listCourseAssistants(courseId);
  const normalizedTitle = mat.title.trim().toLowerCase();
  const matched =
    existingAssts.find((a) => a.materialId === mat.id) ??
    existingAssts.find((a) => a.title.trim().toLowerCase() === normalizedTitle) ??
    null;

  const safeFile = escapeHtml(mat.fileName);
  const safeSize = escapeHtml(mat.fileSizeLabel);

  if (matched) {
    const [updated] = await db
      .update(assistants)
      .set({
        title: mat.title,
        description: mat.description?.trim() || matched.description || mat.title,
        materialId: matched.materialId ?? mat.id,
        readingHtml:
          matched.readingHtml ||
          `<p><strong>Tài liệu đính kèm:</strong> ${safeFile} (${safeSize})</p>`,
      })
      .where(eq(assistants.id, matched.id))
      .returning();

    await db
      .update(materials)
      .set({ ingestionStatus: 'ready' })
      .where(eq(materials.id, mat.id));

    return { assistant: updated, created: false };
  }

  const [asst] = await db
    .insert(assistants)
    .values({
      courseId,
      materialId: mat.id,
      title: mat.title,
      description: mat.description?.trim() || mat.title,
      sortOrder: existingAssts.length + 1,
      readingHtml: `<p><strong>Tài liệu đính kèm:</strong> ${safeFile} (${safeSize})</p>`,
    })
    .returning();

  const [slide1] = await db
    .insert(assistantItems)
    .values({
      assistantId: asst.id,
      itemType: 'slide',
      sortOrder: 1,
      displayLabel: '1',
      title: `Tổng quan: ${mat.title}`,
      audioDurationSec: 25,
      transcript: `Bài giảng AI được đồng bộ từ học liệu ${mat.fileName}. ${mat.description?.trim() || 'Học viên có thể đặt câu hỏi trực tiếp cho AI Trợ giảng để đào sâu từng nội dung.'}`,
      slidePayload: {
        theme: 'cover',
        moduleTag: mat.kind === 'source' ? 'HỌC LIỆU GỐC' : 'HỌC LIỆU AI',
        sessionTag: 'ĐÃ ĐỒNG BỘ',
        headline: mat.title,
        subtitle: mat.description?.trim() || mat.fileName,
        kicker: 'CHƯƠNG TRÌNH ĐÀO TẠO ỨNG DỤNG AI VÀ PHÂN TÍCH DỮ LIỆU NÂNG CAO',
        pageTag: '01 / 01',
      },
    })
    .returning();

  await db.insert(questions).values({
    assistantId: asst.id,
    assistantItemId: slide1.id,
    questionSetTitle: `Bộ đề ${mat.title}`,
    stem: `Nội dung trọng tâm của học liệu "${mat.title}" hướng tới mục tiêu nào sau đây?`,
    options: [
      { key: 'A', text: 'Nắm vững kiến thức cốt lõi và ứng dụng vào bài toán thực tế.' },
      { key: 'B', text: 'Bỏ qua quy trình kiểm chứng nguồn gốc dữ liệu.' },
      { key: 'C', text: 'Chỉ lưu trữ file PDF mà không trích xuất thông tin.' },
      { key: 'D', text: 'Không liên quan đến nội dung học phần.' },
    ],
    correctOption: 'A',
    explanation:
      'Học liệu sau khi đồng bộ được chuyển hóa thành bài giảng tương tác, giọng đọc AI và bài tập thực hành.',
  });

  await db
    .update(materials)
    .set({ ingestionStatus: 'ready' })
    .where(eq(materials.id, mat.id));

  return { assistant: asst, created: true };
}

app.get('/api/courses/:courseId/materials', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      res.status(400).json({ error: 'Mã học phần không hợp lệ.' });
      return;
    }
    const kind = req.query.kind === 'source' ? 'source' : 'ai';
    const rows = await listCourseMaterials(courseId, kind);
    res.json({ materials: rows });
  } catch (error) {
    console.error('GET /api/courses/:courseId/materials failed:', error);
    res.status(500).json({ error: 'Không thể tải danh sách học liệu.' });
  }
});

app.post('/api/courses/:courseId/materials', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = await resolveCurrentUser(req);
    if (!isInstructorOrAdmin(user.activeRole)) {
      res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được tải lên học liệu.' });
      return;
    }
    const courseId = Number(req.params.courseId);
    if (!Number.isInteger(courseId) || courseId <= 0) {
      res.status(400).json({ error: 'Mã học phần không hợp lệ.' });
      return;
    }

    const [course] = await db
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    if (!course) {
      res.status(404).json({ error: 'Không tìm thấy học phần.' });
      return;
    }

    const {
      kind,
      title,
      description,
      fileName,
      fileSizeLabel,
      autoSyncAssistant,
      fileBase64,
      mimeType,
    } = req.body as {
      kind?: 'source' | 'ai';
      title?: string;
      description?: string;
      fileName?: string;
      fileSizeLabel?: string;
      autoSyncAssistant?: boolean;
      fileBase64?: string;
      mimeType?: string;
    };

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    const trimmedFile = typeof fileName === 'string' ? fileName.trim() : '';
    const trimmedDesc = typeof description === 'string' ? description.trim() : '';
    const trimmedSize = typeof fileSizeLabel === 'string' ? fileSizeLabel.trim() : '';

    if (!trimmedTitle || !trimmedFile) {
      res.status(400).json({ error: 'Vui lòng nhập tên học liệu và chọn tệp.' });
      return;
    }
    if (trimmedTitle.length > 200 || trimmedFile.length > 260 || trimmedDesc.length > 1000) {
      res.status(400).json({ error: 'Thông tin học liệu vượt quá độ dài cho phép.' });
      return;
    }

    const stored = await saveUploadedMaterialFile(trimmedFile, fileBase64, mimeType);
    const computedSize = stored
      ? stored.byteLength >= 1024 * 1024
        ? `${(stored.byteLength / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(stored.byteLength / 1024))} KB`
      : trimmedSize || '—';

    const materialKind = kind === 'source' ? 'source' : 'ai';
    const [createdMaterial] = await db
      .insert(materials)
      .values({
        courseId,
        kind: materialKind,
        title: trimmedTitle,
        description: trimmedDesc || null,
        fileName: trimmedFile,
        fileSizeLabel: computedSize,
        storageKey: stored?.storageKey ?? null,
        mimeType: stored?.mimeType ?? null,
        ingestionStatus: 'uploaded',
      })
      .returning();

    const shouldSync = materialKind === 'ai' || autoSyncAssistant === true;
    let createdAssistant = null;
    if (shouldSync) {
      const synced = await syncMaterialToAssistant(courseId, createdMaterial);
      createdAssistant = synced.assistant;
    }

    res.status(201).json({
      material: {
        ...createdMaterial,
        ingestionStatus: shouldSync ? 'ready' : createdMaterial.ingestionStatus,
        linkedAssistantId: createdAssistant?.id ?? null,
        linkedAssistantTitle: createdAssistant?.title ?? null,
      },
      assistant: createdAssistant,
    });
  } catch (error) {
    console.error('POST /api/courses/:courseId/materials failed:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Không thể tải lên học liệu.',
    });
  }
});

app.get('/api/materials/:materialId/file', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const materialId = Number(req.params.materialId);
    if (!Number.isInteger(materialId) || materialId <= 0) {
      res.status(400).json({ error: 'Mã học liệu không hợp lệ.' });
      return;
    }
    const [mat] = await db
      .select()
      .from(materials)
      .where(eq(materials.id, materialId))
      .limit(1);
    if (!mat || !mat.storageKey) {
      res.status(404).json({ error: 'Tệp học liệu chưa được tải lên máy chủ.' });
      return;
    }
    const fullPath = path.join(UPLOAD_DIR, path.basename(mat.storageKey));
    const data = await fs.readFile(fullPath);
    res.setHeader('Content-Type', mat.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(mat.fileName)}"`,
    );
    res.send(data);
  } catch (error) {
    console.error('GET /api/materials/:materialId/file failed:', error);
    res.status(404).json({ error: 'Không tìm thấy tệp đính kèm.' });
  }
});

app.patch(
  '/api/courses/:courseId/materials/:materialId',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      if (!isInstructorOrAdmin(user.activeRole)) {
        res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được sửa học liệu.' });
        return;
      }

      const courseId = Number(req.params.courseId);
      const materialId = Number(req.params.materialId);
      if (!Number.isInteger(courseId) || !Number.isInteger(materialId)) {
        res.status(400).json({ error: 'Mã học phần hoặc mã học liệu không hợp lệ.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(materials)
        .where(and(eq(materials.id, materialId), eq(materials.courseId, courseId)))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Không tìm thấy học liệu.' });
        return;
      }

      const { title, description, fileName, fileSizeLabel, fileBase64, mimeType } = req.body as {
        title?: string;
        description?: string;
        fileName?: string;
        fileSizeLabel?: string;
        fileBase64?: string;
        mimeType?: string;
      };

      const nextTitle =
        typeof title === 'string' && title.trim() ? title.trim() : existing.title;
      const nextDesc =
        typeof description === 'string' ? description.trim() || null : existing.description;
      const nextFileName =
        typeof fileName === 'string' && fileName.trim() ? fileName.trim() : existing.fileName;

      const stored = await saveUploadedMaterialFile(nextFileName, fileBase64, mimeType);
      if (stored && existing.storageKey) {
        await removeStoredMaterialFile(existing.storageKey);
      }

      const nextSize = stored
        ? stored.byteLength >= 1024 * 1024
          ? `${(stored.byteLength / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.round(stored.byteLength / 1024))} KB`
        : typeof fileSizeLabel === 'string' && fileSizeLabel.trim()
          ? fileSizeLabel.trim()
          : existing.fileSizeLabel;

      const [updated] = await db
        .update(materials)
        .set({
          title: nextTitle,
          description: nextDesc,
          fileName: nextFileName,
          fileSizeLabel: nextSize,
          storageKey: stored ? stored.storageKey : existing.storageKey,
          mimeType: stored ? stored.mimeType : existing.mimeType,
        })
        .where(eq(materials.id, materialId))
        .returning();

      await db
        .update(assistants)
        .set({
          title: nextTitle,
          description: nextDesc || nextTitle,
        })
        .where(eq(assistants.materialId, materialId));

      res.json({ material: updated });
    } catch (error) {
      console.error('PATCH /api/courses/:courseId/materials/:materialId failed:', error);
      res.status(500).json({ error: 'Không thể cập nhật học liệu.' });
    }
  },
);

app.delete(
  '/api/courses/:courseId/materials/:materialId',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      if (!isInstructorOrAdmin(user.activeRole)) {
        res.status(403).json({ error: 'Chỉ Giảng viên hoặc Quản trị viên được xóa học liệu.' });
        return;
      }

      const courseId = Number(req.params.courseId);
      const materialId = Number(req.params.materialId);
      if (!Number.isInteger(courseId) || !Number.isInteger(materialId)) {
        res.status(400).json({ error: 'Mã học phần hoặc mã học liệu không hợp lệ.' });
        return;
      }

      const deleted = await db
        .delete(materials)
        .where(and(eq(materials.id, materialId), eq(materials.courseId, courseId)))
        .returning({ id: materials.id, storageKey: materials.storageKey });
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy học liệu.' });
        return;
      }
      await removeStoredMaterialFile(deleted[0].storageKey);

      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/courses/:courseId/materials/:materialId failed:', error);
      res.status(500).json({ error: 'Không thể xóa học liệu.' });
    }
  },
);

app.post(
  '/api/courses/:courseId/materials/:materialId/sync-assistant',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      if (!isInstructorOrAdmin(user.activeRole)) {
        res.status(403).json({
          error: 'Chỉ Giảng viên hoặc Quản trị viên được đồng bộ học liệu sang Trợ giảng.',
        });
        return;
      }

      const courseId = Number(req.params.courseId);
      const materialId = Number(req.params.materialId);
      if (!Number.isInteger(courseId) || courseId <= 0 || !Number.isInteger(materialId) || materialId <= 0) {
        res.status(400).json({ error: 'Mã học phần hoặc mã học liệu không hợp lệ.' });
        return;
      }

      const [mat] = await db
        .select()
        .from(materials)
        .where(and(eq(materials.id, materialId), eq(materials.courseId, courseId)))
        .limit(1);

      if (!mat) {
        res.status(404).json({ error: 'Không tìm thấy học liệu trong học phần này.' });
        return;
      }

      const { assistant, created } = await syncMaterialToAssistant(courseId, mat);
      res.json({
        assistant,
        created,
        material: {
          ...mat,
          ingestionStatus: 'ready',
          linkedAssistantId: assistant.id,
          linkedAssistantTitle: assistant.title,
        },
      });
    } catch (error) {
      console.error('POST /api/courses/:courseId/materials/:materialId/sync-assistant failed:', error);
      res.status(500).json({ error: 'Không thể đồng bộ học liệu sang Trợ giảng.' });
    }
  },
);

app.post(
  '/api/courses/:courseId/sync-source-assistants',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      if (!isInstructorOrAdmin(user.activeRole)) {
        res.status(403).json({
          error: 'Chỉ Giảng viên hoặc Quản trị viên được đồng bộ Học liệu gốc và Trợ giảng.',
        });
        return;
      }

      const courseId = Number(req.params.courseId);
      if (!Number.isInteger(courseId) || courseId <= 0) {
        res.status(400).json({ error: 'Mã học phần không hợp lệ.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);
      if (!course) {
        res.status(404).json({ error: 'Không tìm thấy học phần.' });
        return;
      }

      const rawDirection = (req.body as { direction?: unknown })?.direction;
      const direction =
        rawDirection === 'source_to_assistants' ||
        rawDirection === 'assistants_to_source' ||
        rawDirection === 'both'
          ? rawDirection
          : 'both';

      let createdAssistantsCount = 0;
      let updatedAssistantsCount = 0;
      let createdSourceMaterialsCount = 0;

      // 1. Sync Học liệu gốc -> Trợ giảng
      if (direction === 'source_to_assistants' || direction === 'both') {
        const sourceMats = await db
          .select()
          .from(materials)
          .where(and(eq(materials.courseId, courseId), eq(materials.kind, 'source')))
          .orderBy(asc(materials.id));

        for (const mat of sourceMats) {
          const { created } = await syncMaterialToAssistant(courseId, mat);
          if (created) createdAssistantsCount += 1;
          else updatedAssistantsCount += 1;
        }
      }

      // 2. Sync Trợ giảng -> Học liệu gốc
      if (direction === 'assistants_to_source' || direction === 'both') {
        const [courseAssts, allCourseMats] = await Promise.all([
          listCourseAssistants(courseId),
          db
            .select()
            .from(materials)
            .where(eq(materials.courseId, courseId))
            .orderBy(asc(materials.id)),
        ]);

        const sourceById = new Map<number, typeof materials.$inferSelect>();
        const sourceByTitle = new Map<string, typeof materials.$inferSelect>();
        const aiById = new Map<number, typeof materials.$inferSelect>();

        for (const m of allCourseMats) {
          if (m.kind === 'source') {
            sourceById.set(m.id, m);
            sourceByTitle.set(m.title.trim().toLowerCase(), m);
          } else {
            aiById.set(m.id, m);
          }
        }

        for (const asst of courseAssts) {
          const existingSource =
            (asst.materialId ? sourceById.get(asst.materialId) : undefined) ??
            sourceByTitle.get(asst.title.trim().toLowerCase());

          if (existingSource) {
            if (
              existingSource.title !== asst.title ||
              (existingSource.description ?? '') !== asst.description
            ) {
              await db
                .update(materials)
                .set({
                  title: asst.title,
                  description: asst.description || null,
                  ingestionStatus: 'ready',
                })
                .where(eq(materials.id, existingSource.id));
            }
            continue;
          }

          const linkedAi = asst.materialId ? aiById.get(asst.materialId) : undefined;
          const [createdSource] = await db
            .insert(materials)
            .values({
              courseId,
              kind: 'source',
              title: asst.title,
              description: asst.description || null,
              fileName: linkedAi?.fileName ?? slugifyFileName(asst.title),
              fileSizeLabel: linkedAi?.fileSizeLabel ?? '1.20 MB',
              ingestionStatus: 'ready',
            })
            .returning();

          if (!asst.materialId) {
            await db
              .update(assistants)
              .set({ materialId: createdSource.id })
              .where(eq(assistants.id, asst.id));
          }

          sourceById.set(createdSource.id, createdSource);
          sourceByTitle.set(createdSource.title.trim().toLowerCase(), createdSource);
          createdSourceMaterialsCount += 1;
        }
      }

      res.json({
        createdAssistantsCount,
        updatedAssistantsCount,
        createdSourceMaterialsCount,
      });
    } catch (error) {
      console.error('POST /api/courses/:courseId/sync-source-assistants failed:', error);
      res.status(500).json({ error: 'Không thể đồng bộ Học liệu gốc và Trợ giảng.' });
    }
  },
);

// ==========================================
// COURSE MONITORING & ANALYTICS (REAL DB METRICS)
// ==========================================
app.get('/api/courses/:courseId/analytics', requireAuth, async (req: AuthRequest, res) => {
  try {
    await resolveCurrentUser(req);
    const courseId = Number(req.params.courseId);
    const [course] = await db
      .select({ id: courses.id, code: courses.code })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);

    const grades = await listCourseGrades(courseId);
    const assts = await listCourseAssistants(courseId);
    const courseClassesList = await listCourseClasses(courseId);
    const asstIds = assts.map((a) => a.id);

    const [courseSlides, progressRows, submittedAttempts] = asstIds.length
      ? await Promise.all([
          db
            .select({ id: assistantItems.id, assistantId: assistantItems.assistantId })
            .from(assistantItems)
            .where(inArray(assistantItems.assistantId, asstIds)),
          db
            .select({
              assistantId: slideProgress.assistantId,
              userId: slideProgress.userId,
              itemId: slideProgress.assistantItemId,
            })
            .from(slideProgress)
            .where(inArray(slideProgress.assistantId, asstIds)),
          db
            .select({
              assistantId: quizAttempts.assistantId,
              userId: quizAttempts.userId,
              score: quizAttempts.score,
              fullName: users.fullName,
              email: users.email,
              className: classes.name,
            })
            .from(quizAttempts)
            .innerJoin(users, eq(quizAttempts.userId, users.id))
            .leftJoin(classes, eq(quizAttempts.classId, classes.id))
            .where(
              and(inArray(quizAttempts.assistantId, asstIds), eq(quizAttempts.status, 'submitted')),
            )
            .orderBy(desc(quizAttempts.score)),
        ])
      : [[], [], []];

    // Score distribution 0-10 from real grades & quiz attempts
    const scoreBuckets = new Map<number, number>();
    for (let s = 0; s <= 10; s += 1) scoreBuckets.set(s, 0);
    const scoreSource =
      submittedAttempts.length > 0
        ? submittedAttempts.map((a) => a.score)
        : grades.map((g) => g.quizAvgScore);
    for (const val of scoreSource) {
      const bucket = Math.max(0, Math.min(10, Math.round(val)));
      scoreBuckets.set(bucket, (scoreBuckets.get(bucket) ?? 0) + 1);
    }
    const scoreDistribution = Array.from(scoreBuckets.entries())
      .filter(([, count]) => count > 0 || scoreSource.length === 0)
      .map(([score, count]) => ({ score, count }));

    // Real progress per assistant across enrolled students
    const totalEnrolledStudents = Math.max(1, grades.length);
    const progressByAssistant = assts.map((a) => {
      const slideCount = courseSlides.filter((s) => s.assistantId === a.id).length;
      if (slideCount === 0 || grades.length === 0) {
        return { name: a.title, donePct: 0, remainingPct: 100 };
      }
      const doneCount = progressRows.filter((p) => p.assistantId === a.id).length;
      const donePct = Math.min(
        100,
        Math.round((doneCount / (slideCount * totalEnrolledStudents)) * 100),
      );
      return {
        name: a.title,
        donePct,
        remainingPct: 100 - donePct,
      };
    });

    // Real quiz completion rate
    const attemptedUserIds = new Set(submittedAttempts.map((a) => a.userId));
    const totalStudentsForQuiz = grades.length;
    const doneStudentsCount =
      totalStudentsForQuiz > 0
        ? grades.filter((g) => attemptedUserIds.has(g.userId) || g.quizAvgScore > 0).length
        : attemptedUserIds.size;
    const quizDonePct =
      totalStudentsForQuiz > 0
        ? Math.round((doneStudentsCount / totalStudentsForQuiz) * 100)
        : doneStudentsCount > 0
          ? 100
          : 0;
    const quizCompletion =
      totalStudentsForQuiz === 0 && doneStudentsCount === 0
        ? []
        : [
            { name: 'Đã làm', value: quizDonePct, color: '#22C55E' },
            { name: 'Chưa làm', value: Math.max(0, 100 - quizDonePct), color: '#94A3B8' },
          ];

    // Real class averages from gradeRecords
    const classAverages = courseClassesList.map((cls) => {
      const clsGrades = grades.filter((g) => g.classId === cls.id);
      const avg =
        clsGrades.length > 0
          ? Number(
              (
                clsGrades.reduce((sum, g) => sum + (g.selfStudyScore + g.quizAvgScore) / 2, 0) /
                clsGrades.length
              ).toFixed(2),
            )
          : 0;
      return {
        className: cls.name,
        shortName: cls.name.length > 22 ? `${cls.name.slice(0, 20)}...` : cls.name,
        avgScore: avg,
      };
    });

    // Real top scores per assistant from submittedAttempts
    const topScores = assts
      .map((a) => {
        const best = submittedAttempts.find((att) => att.assistantId === a.id);
        if (!best) return null;
        return {
          assistantTitle: a.title,
          className: best.className ?? 'Chưa phân lớp',
          fullName: best.fullName,
          email: best.email,
          highestScore: best.score,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    res.json({
      courseCode: course?.code ?? String(courseId),
      classes: courseClassesList,
      scoreDistribution,
      progressByAssistant,
      quizCompletion,
      classAverages,
      topScores,
      monitoringRows: grades.map((g, idx) => ({
        index: idx + 1,
        fullName: g.fullName,
        email: g.email,
        className: g.className,
        assistantTitle: assts.length > 0 ? `${assts.length} bài học` : 'Chưa có bài học',
        totalSlides: g.totalSlides,
        completedSlides: g.slidesCompleted,
        progressPct:
          g.totalSlides > 0
            ? Number(((g.slidesCompleted / g.totalSlides) * 100).toFixed(2))
            : 0,
        selfStudyScore: g.selfStudyScore,
        quizAvgScore: g.quizAvgScore,
      })),
    });
  } catch (error) {
    console.error('GET /api/courses/:courseId/analytics failed:', error);
    res.status(500).json({ error: 'Không thể tải dữ liệu phân tích học phần.' });
  }
});

// ==========================================
// VITE DEV / STATIC SERVE
// ==========================================
async function startServer() {
  await ensureSchemaReady();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI TRỢ GIẢNG server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
