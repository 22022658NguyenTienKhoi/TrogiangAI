import React, { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  type AssistantItemSummary,
  type ClassItem,
  type ClassStudent,
  type CourseItem,
  type MaterialRecord,
  type UserRole,
} from '../types/lms.ts';

function ConfirmDeleteModal({
  title,
  message,
  deleting,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  deleting: boolean;
  onConfirm: () => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="mt-1.5 text-sm text-slate-600">{message}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void onConfirm()}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
          >
            {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 * 1. COURSES CATALOG (HỌC PHẦN)
 * ========================================================= */
export function CoursesCatalogView({
  courses,
  classes,
  loading,
  userRole,
  onOpenCourse,
  onGetCourseClassIds,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
}: {
  courses: CourseItem[];
  classes: ClassItem[];
  loading: boolean;
  userRole: UserRole;
  onOpenCourse: (course: CourseItem) => void;
  onGetCourseClassIds: (courseId: number) => Promise<number[]>;
  onCreateCourse: (payload: {
    code: string;
    semester: string;
    title: string;
    description: string;
    classIds: number[];
  }) => Promise<void>;
  onUpdateCourse: (
    courseId: number,
    payload: {
      code: string;
      semester: string;
      title: string;
      description: string;
      classIds: number[];
    },
  ) => Promise<void>;
  onDeleteCourse: (courseId: number) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [semester, setSemester] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [deletingCourse, setDeletingCourse] = useState<CourseItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [code, setCode] = useState('');
  const [courseSemester, setCourseSemester] = useState('Học kỳ 1');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = userRole === 'instructor' || userRole === 'admin';

  const semesters = useMemo(() => {
    const set = new Set(courses.map((c) => c.semester));
    return Array.from(set);
  }, [courses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const matchSemester = semester === 'all' || c.semester === semester;
      const matchQuery =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q);
      return matchSemester && matchQuery;
    });
  }, [courses, search, semester]);

  const toggleClassId = (id: number) => {
    setSelectedClassIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const openCreateModal = () => {
    setEditingCourse(null);
    setCode('');
    setCourseSemester('Học kỳ 1');
    setTitle('');
    setDescription('');
    setSelectedClassIds([]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = async (course: CourseItem) => {
    setEditingCourse(course);
    setCode(course.code);
    setCourseSemester(course.semester);
    setTitle(course.title);
    setDescription(course.description);
    setSelectedClassIds([]);
    setFormError(null);
    setModalOpen(true);
    try {
      const ids = await onGetCourseClassIds(course.id);
      setSelectedClassIds(ids);
    } catch {
      // Keep empty if unable to fetch
    }
  };

  const handleSubmitCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!code.trim() || !courseSemester.trim() || !title.trim()) {
      setFormError('Vui lòng nhập đầy đủ mã học phần, học kỳ và tên học phần.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        code: code.trim(),
        semester: courseSemester.trim(),
        title: title.trim(),
        description: description.trim(),
        classIds: selectedClassIds,
      };
      if (editingCourse) {
        await onUpdateCourse(editingCourse.id, payload);
      } else {
        await onCreateCourse(payload);
      }
      setModalOpen(false);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : editingCourse
            ? 'Không thể cập nhật học phần.'
            : 'Không thể tạo học phần mới.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCourse) return;
    setDeleting(true);
    try {
      await onDeleteCourse(deletingCourse.id);
      setDeletingCourse(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Top filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nhập thông tin tìm kiếm"
              className="h-10 w-full rounded-lg bg-white pl-10 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
          </div>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            className="h-10 rounded-lg bg-white px-3.5 text-sm text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          >
            <option value="all">Tất cả học kỳ</option>
            {semesters.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo học phần</span>
          </button>
        )}
      </div>

      {/* Course list */}
      <div className="flex-1 overflow-y-auto px-6 pb-8">
        {loading ? (
          <div className="flex h-48 items-center justify-center text-sm text-blue-100">
            Đang tải dữ liệu...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl bg-white/95 p-10 text-center text-sm text-slate-500 shadow">
            Không tìm thấy học phần phù hợp.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((course) => (
              <div
                key={course.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenCourse(course)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenCourse(course);
                  }
                }}
                className="group block w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition-all hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-700">{course.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-blue-700">{course.semester}</span>
                  </div>
                  {canManage && (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => void openEditModal(course)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                        title="Chỉnh sửa học phần"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingCourse(course)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                        title="Xóa học phần"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  )}
                </div>
                <h3 className="mt-2 text-lg font-bold text-slate-900 group-hover:text-blue-700">
                  {course.title}
                </h3>
                <p className="mt-1 text-sm text-slate-600">{course.description}</p>
                <div className="mt-5 flex items-center gap-6 border-t border-slate-100 pt-3.5 text-xs font-medium text-slate-600 tabular-nums">
                  <span className="flex items-center gap-1.5">
                    <Bot className="h-4 w-4 text-blue-600" />
                    {course.assistantCount} Trợ giảng
                  </span>
                  <span className="flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-indigo-600" />
                    {course.aiMaterialCount} Học liệu AI
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Course Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitCourse}
            className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingCourse ? 'Chỉnh sửa học phần' : 'Tạo học phần mới'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Mã học phần <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="VD: CS101_2026"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Học kỳ <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={courseSemester}
                    onChange={(e) => setCourseSemester(e.target.value)}
                    placeholder="VD: Học kỳ 1"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tên học phần <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Nhập tên học phần"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Mô tả học phần
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Nhập mô tả mục tiêu và nội dung của học phần..."
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {classes.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Gắn lớp học áp dụng (tùy chọn)
                  </label>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                    {classes.map((cls) => (
                      <label
                        key={cls.id}
                        className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-white"
                      >
                        <span className="flex items-center gap-2 font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={selectedClassIds.includes(cls.id)}
                            onChange={() => toggleClassId(cls.id)}
                            className="h-4 w-4 rounded text-blue-600"
                          />
                          <span>{cls.name}</span>
                        </span>
                        <span className="text-slate-500 tabular-nums">{cls.studentCount} SV</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {submitting
                  ? editingCourse
                    ? 'Đang lưu...'
                    : 'Đang tạo...'
                  : editingCourse
                    ? 'Lưu thay đổi'
                    : 'Tạo học phần'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingCourse && (
        <ConfirmDeleteModal
          title="Xóa học phần"
          message={`Bạn có chắc muốn xóa học phần "${deletingCourse.title}" (${deletingCourse.code})? Toàn bộ trợ giảng, học liệu và bảng điểm thuộc học phần này sẽ bị xóa vĩnh viễn.`}
          deleting={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingCourse(null)}
        />
      )}
    </div>
  );
}

/* =========================================================
 * 2. CLASSES DIRECTORY (LỚP HỌC)
 * ========================================================= */
export function ClassesDirectoryView({
  classes,
  courses,
  loading,
  userRole,
  onOpenCourse,
  onLoadClassStudents,
  onCreateClass,
  onUpdateClass,
  onDeleteClass,
  onAddClassStudent,
  onUpdateClassStudent,
  onDeleteClassStudent,
}: {
  classes: ClassItem[];
  courses: CourseItem[];
  loading: boolean;
  userRole: UserRole;
  onOpenCourse: (course: CourseItem) => void;
  onLoadClassStudents: (classId: number) => Promise<ClassStudent[]>;
  onCreateClass: (payload: {
    name: string;
    description: string;
    studentCount: number;
    courseIds: number[];
  }) => Promise<void>;
  onUpdateClass: (
    classId: number,
    payload: {
      name: string;
      description: string;
      studentCount: number;
      courseIds: number[];
    },
  ) => Promise<void>;
  onDeleteClass: (classId: number) => Promise<void>;
  onAddClassStudent: (
    classId: number,
    payload: { email: string; studentCode: string; lastName: string; firstName: string },
  ) => Promise<ClassStudent>;
  onUpdateClassStudent: (
    classId: number,
    userId: number,
    payload: { email: string; studentCode: string; lastName: string; firstName: string },
  ) => Promise<ClassStudent>;
  onDeleteClassStudent: (classId: number, userId: number) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [activeClass, setActiveClass] = useState<ClassItem | null>(null);
  const [classModalTab, setClassModalTab] = useState<'courses' | 'students'>('courses');
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [deletingClass, setDeletingClass] = useState<ClassItem | null>(null);
  const [deletingClassBusy, setDeletingClassBusy] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [studentCount, setStudentCount] = useState('0');
  const [selectedCourseIds, setSelectedCourseIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [updatingClassCourses, setUpdatingClassCourses] = useState(false);

  // Student CRUD inside Roster modal
  const [studentSearch, setStudentSearch] = useState('');
  const [studentFormOpen, setStudentFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<ClassStudent | null>(null);
  const [stCode, setStCode] = useState('');
  const [stLastName, setStLastName] = useState('');
  const [stFirstName, setStFirstName] = useState('');
  const [stEmail, setStEmail] = useState('');
  const [studentError, setStudentError] = useState<string | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [deletingStudent, setDeletingStudent] = useState<ClassStudent | null>(null);
  const [deletingStudentBusy, setDeletingStudentBusy] = useState(false);

  const canManage = userRole === 'instructor' || userRole === 'admin';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.description ?? '').toLowerCase().includes(q),
    );
  }, [classes, search]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter(
      (s) =>
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q),
    );
  }, [students, studentSearch]);

  const handleOpenClass = async (cls: ClassItem, initialTab: 'courses' | 'students' = 'courses') => {
    setActiveClass(cls);
    setClassModalTab(initialTab);
    setStudentSearch('');
    setStudentFormOpen(false);
    setLoadingStudents(true);
    try {
      const list = await onLoadClassStudents(cls.id);
      setStudents(list);
    } finally {
      setLoadingStudents(false);
    }
  };

  const toggleCourseId = (courseId: number) => {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId],
    );
  };

  const openCreateClassModal = () => {
    setEditingClass(null);
    setName('');
    setDescription('');
    setStudentCount('0');
    setSelectedCourseIds([]);
    setFormError(null);
    setClassModalOpen(true);
  };

  const openEditClassModal = (cls: ClassItem) => {
    setEditingClass(cls);
    setName(cls.name);
    setDescription(cls.description ?? '');
    setStudentCount(String(cls.studentCount));
    setSelectedCourseIds((cls.courses ?? []).map((c) => c.id));
    setFormError(null);
    setClassModalOpen(true);
  };

  const handleToggleCourseInActiveClass = async (courseId: number, attach: boolean) => {
    if (!activeClass || updatingClassCourses) return;
    setUpdatingClassCourses(true);
    try {
      const currentIds = (activeClass.courses ?? []).map((c) => c.id);
      const nextIds = attach
        ? Array.from(new Set([...currentIds, courseId]))
        : currentIds.filter((id) => id !== courseId);
      await onUpdateClass(activeClass.id, {
        name: activeClass.name,
        description: activeClass.description ?? '',
        studentCount: activeClass.studentCount,
        courseIds: nextIds,
      });
      const updatedCourses = courses
        .filter((c) => nextIds.includes(c.id))
        .map((c) => ({ id: c.id, code: c.code, title: c.title, semester: c.semester }));
      setActiveClass((prev) => (prev ? { ...prev, courses: updatedCourses } : null));
    } finally {
      setUpdatingClassCourses(false);
    }
  };

  const handleSubmitClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Vui lòng nhập tên lớp học.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        studentCount: Math.max(0, parseInt(studentCount, 10) || 0),
        courseIds: selectedCourseIds,
      };
      if (editingClass) {
        await onUpdateClass(editingClass.id, payload);
      } else {
        await onCreateClass(payload);
      }
      setClassModalOpen(false);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error
          ? err.message
          : editingClass
            ? 'Không thể cập nhật lớp học.'
            : 'Không thể tạo lớp học mới.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteClass = async () => {
    if (!deletingClass) return;
    setDeletingClassBusy(true);
    try {
      await onDeleteClass(deletingClass.id);
      if (activeClass?.id === deletingClass.id) setActiveClass(null);
      setDeletingClass(null);
    } finally {
      setDeletingClassBusy(false);
    }
  };

  const openAddStudentForm = () => {
    setEditingStudent(null);
    setStCode('');
    setStLastName('');
    setStFirstName('');
    setStEmail('');
    setStudentError(null);
    setStudentFormOpen(true);
  };

  const openEditStudentForm = (st: ClassStudent) => {
    setEditingStudent(st);
    setStCode(st.studentCode);
    setStLastName(st.lastName);
    setStFirstName(st.firstName);
    setStEmail(st.email);
    setStudentError(null);
    setStudentFormOpen(true);
  };

  const handleSubmitStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    setStudentError(null);
    if (!stCode.trim() || !stFirstName.trim() || !stEmail.trim()) {
      setStudentError('Vui lòng nhập đầy đủ Mã sinh viên, Tên và Email.');
      return;
    }
    setSavingStudent(true);
    try {
      const payload = {
        studentCode: stCode.trim(),
        lastName: stLastName.trim(),
        firstName: stFirstName.trim(),
        email: stEmail.trim(),
      };
      if (editingStudent) {
        const updated = await onUpdateClassStudent(activeClass.id, editingStudent.userId, payload);
        setStudents((prev) => prev.map((s) => (s.userId === updated.userId ? updated : s)));
      } else {
        const created = await onAddClassStudent(activeClass.id, payload);
        setStudents((prev) => [...prev, created]);
        setActiveClass((prev) =>
          prev ? { ...prev, studentCount: Math.max(prev.studentCount + 1, students.length + 1) } : null,
        );
      }
      setStudentFormOpen(false);
    } catch (err: unknown) {
      setStudentError(err instanceof Error ? err.message : 'Không thể lưu thông tin sinh viên.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleConfirmDeleteStudent = async () => {
    if (!activeClass || !deletingStudent) return;
    setDeletingStudentBusy(true);
    try {
      await onDeleteClassStudent(activeClass.id, deletingStudent.userId);
      setStudents((prev) => prev.filter((s) => s.userId !== deletingStudent.userId));
      setActiveClass((prev) =>
        prev ? { ...prev, studentCount: Math.max(0, prev.studentCount - 1) } : null,
      );
      setDeletingStudent(null);
    } finally {
      setDeletingStudentBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập thông tin tìm kiếm"
            className="h-10 w-full rounded-lg bg-white pl-10 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreateClassModal}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Tạo lớp học</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-8">
        {loading ? (
          <div className="flex h-48 items-center justify-center text-sm text-blue-100">
            Đang tải dữ liệu...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl bg-white/95 p-10 text-center text-sm text-slate-500 shadow">
            Chưa có lớp học nào phù hợp.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((cls) => (
              <div
                key={cls.id}
                role="button"
                tabIndex={0}
                onClick={() => void handleOpenClass(cls)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleOpenClass(cls);
                  }
                }}
                className="block w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition-all hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{cls.name}</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {cls.description || 'Không có mô tả'}
                    </p>
                  </div>
                  {canManage && (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openEditClassModal(cls)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingClass(cls)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-blue-600" />
                      {cls.studentCount} Sinh viên
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpen className="h-4 w-4 text-indigo-600" />
                      {(cls.courses ?? []).length} Môn học / Học phần
                    </span>
                  </div>

                  {(cls.courses ?? []).length > 0 && (
                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(cls.courses ?? []).map((mc) => {
                        const fullCourse = courses.find((c) => c.id === mc.id);
                        return (
                          <button
                            key={mc.id}
                            type="button"
                            onClick={() => {
                              if (fullCourse) onOpenCourse(fullCourse);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-600 hover:text-white transition-colors"
                            title={`Mở môn học ${mc.title}`}
                          >
                            <span>{mc.title}</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Class Modal */}
      {classModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleSubmitClass}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="text-lg font-bold text-slate-900">
                {editingClass ? 'Chỉnh sửa lớp học' : 'Tạo lớp học mới'}
              </h3>
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tên lớp học <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Lớp K20A"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Mô tả lớp học
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Nhập mô tả lớp học (tùy chọn)"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Sĩ số khai báo
                </label>
                <input
                  type="number"
                  min={0}
                  max={50000}
                  value={studentCount}
                  onChange={(e) => setStudentCount(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {courses.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Môn học / Học phần của lớp (tùy chọn)
                  </label>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                    {courses.map((c) => (
                      <label
                        key={c.id}
                        className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 text-xs hover:bg-white"
                      >
                        <span className="flex items-center gap-2 font-medium text-slate-800">
                          <input
                            type="checkbox"
                            checked={selectedCourseIds.includes(c.id)}
                            onChange={() => toggleCourseId(c.id)}
                            className="h-4 w-4 rounded text-blue-600"
                          />
                          <span>{c.title}</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">{c.code}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setClassModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {submitting
                  ? editingClass
                    ? 'Đang lưu...'
                    : 'Đang tạo...'
                  : editingClass
                    ? 'Lưu thay đổi'
                    : 'Tạo lớp học'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Class Detail Modal: Courses inside Class + Student Roster */}
      {activeClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[86vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Lớp học: {activeClass.name}
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {(activeClass.courses ?? []).length} môn học · Sĩ số khai báo:{' '}
                  {activeClass.studentCount} sinh viên · Đã đồng bộ: {students.length} sinh viên
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canManage && classModalTab === 'students' && (
                  <button
                    type="button"
                    onClick={openAddStudentForm}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Thêm sinh viên</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveClass(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-6 border-b border-slate-200 bg-slate-50/70 px-6">
              <button
                type="button"
                onClick={() => setClassModalTab('courses')}
                className={`border-b-2 py-3 text-xs font-semibold transition-colors ${
                  classModalTab === 'courses'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Môn học trong lớp ({(activeClass.courses ?? []).length})
              </button>
              <button
                type="button"
                onClick={() => setClassModalTab('students')}
                className={`border-b-2 py-3 text-xs font-semibold transition-colors ${
                  classModalTab === 'students'
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Danh sách sinh viên ({students.length})
              </button>
            </div>

            {classModalTab === 'courses' ? (
              <div className="flex-1 space-y-5 overflow-y-auto p-6">
                {canManage && courses.some((c) => !(activeClass.courses ?? []).some((ac) => ac.id === c.id)) && (
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                    <div className="text-xs font-bold text-blue-900">Thêm môn học vào lớp này</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {courses
                        .filter((c) => !(activeClass.courses ?? []).some((ac) => ac.id === c.id))
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            disabled={updatingClassCourses}
                            onClick={() => void handleToggleCourseInActiveClass(c.id, true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-600 hover:text-white disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>{c.title}</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {(activeClass.courses ?? []).length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 py-12 text-center text-sm text-slate-500">
                    Lớp học này chưa gắn môn học nào.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(activeClass.courses ?? []).map((mc) => {
                      const fullCourse = courses.find((c) => c.id === mc.id);
                      return (
                        <div
                          key={mc.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                        >
                          <div>
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span className="font-mono font-semibold text-slate-700">{mc.code}</span>
                              <span>·</span>
                              <span className="text-blue-700">{mc.semester}</span>
                            </div>
                            <h4 className="mt-1 text-base font-bold text-slate-900">{mc.title}</h4>
                            {fullCourse?.description && (
                              <p className="mt-0.5 text-xs text-slate-500">{fullCourse.description}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {fullCourse && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveClass(null);
                                  onOpenCourse(fullCourse);
                                }}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                              >
                                <span>Vào môn học</span>
                                <ArrowRight className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canManage && (
                              <button
                                type="button"
                                disabled={updatingClassCourses}
                                onClick={() => void handleToggleCourseInActiveClass(mc.id, false)}
                                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                Gỡ khỏi lớp
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
                {studentFormOpen && (
              <form
                onSubmit={handleSubmitStudent}
                className="border-b border-blue-100 bg-blue-50/50 px-6 py-4"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">
                    {editingStudent ? 'Chỉnh sửa sinh viên' : 'Thêm sinh viên mới vào lớp'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStudentFormOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-700"
                  >
                    Đóng
                  </button>
                </div>
                {studentError && (
                  <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {studentError}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    type="text"
                    required
                    value={stCode}
                    onChange={(e) => setStCode(e.target.value)}
                    placeholder="Mã SV (VD: SV001)"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={stLastName}
                    onChange={(e) => setStLastName(e.target.value)}
                    placeholder="Họ đệm (VD: Nguyễn Văn)"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    required
                    value={stFirstName}
                    onChange={(e) => setStFirstName(e.target.value)}
                    placeholder="Tên (VD: An)"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={stEmail}
                    onChange={(e) => setStEmail(e.target.value)}
                    placeholder="Email sinh viên"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStudentFormOpen(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingStudent}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {savingStudent
                      ? 'Đang lưu...'
                      : editingStudent
                        ? 'Cập nhật'
                        : 'Thêm vào lớp'}
                  </button>
                </div>
              </form>
            )}

            <div className="border-b border-slate-100 px-6 py-3">
              <div className="relative max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Tìm mã SV, họ tên, email..."
                  className="h-8 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-xs text-slate-800 focus:border-blue-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {loadingStudents ? (
                <div className="py-12 text-center text-sm text-slate-500">Đang tải danh sách...</div>
              ) : filteredStudents.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Chưa có sinh viên phù hợp trong lớp này.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">#</th>
                      <th className="px-3 py-2.5">Mã sinh viên</th>
                      <th className="px-3 py-2.5">Họ và tên</th>
                      <th className="px-3 py-2.5">Email</th>
                      {canManage && <th className="px-3 py-2.5 text-right">Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((st, idx) => (
                      <tr key={st.userId} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs font-medium text-slate-700">
                          {st.studentCode}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{st.fullName}</td>
                        <td className="px-3 py-2.5 text-slate-600">{st.email}</td>
                        {canManage && (
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditStudentForm(st)}
                                className="rounded p-1 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                                title="Sửa sinh viên"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingStudent(st)}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                title="Xóa sinh viên khỏi lớp"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
              </>
            )}
          </div>
        </div>
      )}

      {deletingClass && (
        <ConfirmDeleteModal
          title="Xóa lớp học"
          message={`Bạn có chắc muốn xóa lớp "${deletingClass.name}"? Danh sách đăng ký lớp và điểm liên quan đến lớp này sẽ bị xóa.`}
          deleting={deletingClassBusy}
          onConfirm={handleConfirmDeleteClass}
          onCancel={() => setDeletingClass(null)}
        />
      )}

      {deletingStudent && (
        <ConfirmDeleteModal
          title="Xóa sinh viên khỏi lớp"
          message={`Xóa sinh viên "${deletingStudent.fullName}" (${deletingStudent.studentCode}) khỏi lớp "${activeClass?.name}"?`}
          deleting={deletingStudentBusy}
          onConfirm={handleConfirmDeleteStudent}
          onCancel={() => setDeletingStudent(null)}
        />
      )}
    </div>
  );
}

/* =========================================================
 * 3. ASSISTANTS / LESSON LIST (TRỢ GIẢNG)
 * ========================================================= */
export function AssistantsListView({
  assistants,
  loading,
  userRole,
  settings,
  onSaveSettings,
  onOpenLecture,
  onOpenExercise,
  onOpenReading,
  onCreateAssistant,
  onRenameAssistant,
  onDeleteAssistant,
  onSyncWithSource,
}: {
  assistants: AssistantItemSummary[];
  loading: boolean;
  userRole: UserRole;
  settings: { autoTrack: boolean; strictQuizTab: boolean };
  onSaveSettings: (next: { autoTrack: boolean; strictQuizTab: boolean }) => void;
  onOpenLecture: (assistant: AssistantItemSummary) => void;
  onOpenExercise: (assistant: AssistantItemSummary) => void;
  onOpenReading: (assistant: AssistantItemSummary) => void;
  onCreateAssistant: (payload: {
    title: string;
    description: string;
    fileName?: string;
    fileSizeLabel?: string;
    fileBase64?: string;
    mimeType?: string;
  }) => Promise<void>;
  onRenameAssistant: (assistantId: number, title: string, description: string) => Promise<void>;
  onDeleteAssistant: (assistantId: number) => Promise<void>;
  onSyncWithSource: () => Promise<{
    createdAssistantsCount: number;
    updatedAssistantsCount: number;
    createdSourceMaterialsCount: number;
  }>;
}) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileSizeLabel, setNewFileSizeLabel] = useState('');
  const [newFileBase64, setNewFileBase64] = useState<string | undefined>(undefined);
  const [newFileMimeType, setNewFileMimeType] = useState<string | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [deletingAssistant, setDeletingAssistant] = useState<AssistantItemSummary | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftAutoTrack, setDraftAutoTrack] = useState(settings.autoTrack);
  const [draftStrictQuizTab, setDraftStrictQuizTab] = useState(settings.strictQuizTab);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isInstructor = userRole === 'instructor' || userRole === 'admin';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assistants.filter(
      (a) =>
        !q || a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q),
    );
  }, [assistants, search]);

  const startEdit = (a: AssistantItemSummary) => {
    setEditingId(a.id);
    setEditTitle(a.title);
    setEditDesc(a.description);
  };

  const handleSaveEdit = async (id: number) => {
    if (!editTitle.trim()) return;
    setSaving(true);
    try {
      await onRenameAssistant(id, editTitle.trim(), editDesc.trim());
      setEditingId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleNewAssistantFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCreateError(null);
    if (file.size > 20 * 1024 * 1024) {
      setCreateError('Tệp vượt quá dung lượng tối đa 20 MB.');
      return;
    }
    setNewFileName(file.name);
    setNewFileMimeType(file.type || 'application/octet-stream');
    const mb = file.size / (1024 * 1024);
    setNewFileSizeLabel(
      mb >= 1 ? `${mb.toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`,
    );
    if (!newTitle) {
      setNewTitle(file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNewFileBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!newTitle.trim()) {
      setCreateError('Vui lòng nhập tên trợ giảng / bài học.');
      return;
    }
    setCreating(true);
    try {
      await onCreateAssistant({
        title: newTitle.trim(),
        description: newDesc.trim() || newTitle.trim(),
        fileName: newFileName || undefined,
        fileSizeLabel: newFileSizeLabel || undefined,
        fileBase64: newFileBase64,
        mimeType: newFileMimeType,
      });
      setNewTitle('');
      setNewDesc('');
      setNewFileName('');
      setNewFileSizeLabel('');
      setNewFileBase64(undefined);
      setNewFileMimeType(undefined);
      setCreateOpen(false);
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Không thể tạo trợ giảng mới.');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAssistant) return;
    setDeletingBusy(true);
    try {
      await onDeleteAssistant(deletingAssistant.id);
      setDeletingAssistant(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await onSyncWithSource();
      setSyncNotice(
        `Đã đồng bộ 2 chiều: +${res.createdAssistantsCount} Trợ giảng mới, cập nhật ${res.updatedAssistantsCount} mục, +${res.createdSourceMaterialsCount} Học liệu gốc.`,
      );
    } catch (err: unknown) {
      setSyncNotice(err instanceof Error ? err.message : 'Đồng bộ thất bại.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập thông tin tìm kiếm"
            className="h-10 w-full rounded-lg bg-white pl-10 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
        </div>

        {isInstructor && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-700 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm trợ giảng</span>
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync()}
              className="flex h-10 items-center gap-2 rounded-lg border border-white/30 bg-white/15 px-4 text-sm font-medium text-white shadow-sm backdrop-blur-xs transition-colors hover:bg-white/25 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Đang đồng bộ...' : 'Đồng bộ Học liệu gốc'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftAutoTrack(settings.autoTrack);
                setDraftStrictQuizTab(settings.strictQuizTab);
                setSettingsOpen(true);
              }}
              className="flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700 whitespace-nowrap"
            >
              <Settings className="h-4 w-4" />
              <span>Thiết lập</span>
            </button>
          </div>
        )}
      </div>

      {syncNotice && (
        <div className="mx-6 mb-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 shadow-sm">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Lessons list */}
      <div className="flex-1 overflow-y-auto px-6 pb-8">
        {loading ? (
          <div className="flex h-48 items-center justify-center text-sm text-blue-100">
            Đang tải dữ liệu...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl bg-white p-10 text-center text-sm text-slate-500 shadow">
            Không có bài học nào khớp với từ khóa tìm kiếm.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
              >
                {editingId === a.id ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="h-9 flex-1 rounded-lg border border-blue-400 px-3 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-200"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="h-9 flex-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveEdit(a.id)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Check className="h-3.5 w-3.5" /> Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                      <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-slate-500" />
                        <h3 className="text-base font-bold text-slate-900">{a.title}</h3>
                        {isInstructor && (
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => startEdit(a)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                              title="Chỉnh sửa tên trợ giảng"
                              aria-label={`Chỉnh sửa ${a.title}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingAssistant(a)}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Xóa trợ giảng"
                              aria-label={`Xóa ${a.title}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="mt-2.5 text-sm font-medium text-blue-600">{a.description}</p>
                    </div>

                    {/* 3 Action Buttons: Bài giảng AI (blue), Bài tập AI (purple), Bài đọc (green) */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenLecture(a)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-600 hover:text-white whitespace-nowrap"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        <span>Bài giảng AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenExercise(a)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50/70 px-3.5 text-xs font-semibold text-purple-700 transition-colors hover:bg-purple-600 hover:text-white whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Bài tập AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenReading(a)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white whitespace-nowrap"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>Bài đọc</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Assistant Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateAssistant}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Thêm Trợ giảng mới</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {createError}
                </div>
              )}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tên trợ giảng / bài học <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="VD: Bài 1 - Giới thiệu"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Mô tả ngắn
                </label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="VD: Triển khai hệ thống RAG thực tế..."
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Tệp slide bài giảng (PDF, PPTX, ảnh — tùy chọn)
                </label>
                <input
                  type="file"
                  accept=".pdf,.pptx,.ppt,.txt,.md,.png,.jpg,.jpeg,.webp"
                  onChange={handleNewAssistantFileChange}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3.5 file:py-2 file:text-xs font-semibold file:text-blue-700 hover:file:bg-blue-100"
                />
                {newFileName && (
                  <p className="mt-1 text-xs text-emerald-700">
                    Đã chọn: {newFileName} ({newFileSizeLabel}) — hệ thống sẽ tự tách thành từng slide khi tạo.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {creating ? 'Đang tạo...' : 'Tạo trợ giảng'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deletingAssistant && (
        <ConfirmDeleteModal
          title="Xóa trợ giảng"
          message={`Bạn có chắc muốn xóa trợ giảng "${deletingAssistant.title}"? Toàn bộ slide bài giảng, câu hỏi và lượt làm bài thuộc trợ giảng này sẽ bị xóa.`}
          deleting={deletingBusy}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingAssistant(null)}
        />
      )}

      {/* Course Assistant Settings Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Thiết lập AI Trợ giảng</h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-4 text-sm">
              <label className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900">Tự động ghi nhận tiến độ slide</div>
                  <div className="text-xs text-slate-500">
                    Đánh dấu hoàn thành slide khi học viên đọc hoặc nghe thuyết minh AI.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftAutoTrack}
                  onChange={(e) => setDraftAutoTrack(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded text-blue-600"
                />
              </label>
              <label className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900">Cảnh báo chuyển tab khi làm bài tập</div>
                  <div className="text-xs text-slate-500">
                    Kích hoạt cơ chế bảo vệ phiên thi trắc nghiệm 60 phút.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftStrictQuizTab}
                  onChange={(e) => setDraftStrictQuizTab(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded text-blue-600"
                />
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveSettings({
                    autoTrack: draftAutoTrack,
                    strictQuizTab: draftStrictQuizTab,
                  });
                  setSettingsOpen(false);
                  setSyncNotice('Đã lưu thiết lập AI Trợ giảng.');
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Lưu thiết lập
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================
 * 4. READING MATERIAL MODAL (BÀI ĐỌC — DOMPurify sanitized)
 * ========================================================= */
export function ReadingMaterialModal({
  assistant,
  userRole,
  onClose,
  onSaveReading,
}: {
  assistant: AssistantItemSummary;
  userRole: UserRole;
  onClose: () => void;
  onSaveReading: (assistantId: number, readingHtml: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draftHtml, setDraftHtml] = useState(assistant.readingHtml);
  const [saving, setSaving] = useState(false);
  const isInstructor = userRole === 'instructor' || userRole === 'admin';

  const safeHtml = useMemo(
    () =>
      DOMPurify.sanitize(assistant.readingHtml || '<p>Chưa có tài liệu đọc bổ sung.</p>', {
        ALLOWED_TAGS: ['p', 'strong', 'em', 'a', 'ol', 'ul', 'li', 'br', 'h3', 'h4', 'code'],
        ALLOWED_ATTR: ['href', 'target', 'rel'],
      }),
    [assistant.readingHtml],
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveReading(assistant.id, draftHtml);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
      <div className="flex h-[84vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900">Bài đọc - {assistant.title}</h3>
          </div>
          <div className="flex items-center gap-2">
            {isInstructor && !editing && (
              <button
                type="button"
                onClick={() => {
                  setDraftHtml(assistant.readingHtml);
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {editing ? (
            <div className="flex h-full flex-col gap-3">
              <label className="text-xs font-semibold text-slate-600">
                Nội dung HTML tài liệu đọc (tự động lọc bảo mật XSS khi hiển thị)
              </label>
              <textarea
                value={draftHtml}
                onChange={(e) => setDraftHtml(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 p-4 font-mono text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  {saving ? 'Đang lưu...' : 'Lưu bài đọc'}
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6">
              <div
                className="prose prose-sm max-w-none text-slate-800 [&_a]:font-medium [&_a]:text-blue-600 [&_a]:underline [&_a:hover]:text-blue-800 [&_li]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2"
                dangerouslySetInnerHTML={{ __html: safeHtml }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 * 5. LEARNING MATERIALS (HỌC LIỆU GỐC & HỌC LIỆU AI)
 * ========================================================= */
export function MaterialsView({
  kind,
  materials,
  loading,
  userRole,
  onUploadMaterial,
  onUpdateMaterial,
  onDeleteMaterial,
  onOpenMaterialFile,
  onSyncSingleMaterial,
  onSyncAllWithAssistants,
  onGoToAssistants,
}: {
  kind: 'source' | 'ai';
  materials: MaterialRecord[];
  loading: boolean;
  userRole: UserRole;
  onUploadMaterial: (payload: {
    kind: 'source' | 'ai';
    title: string;
    description: string;
    fileName: string;
    fileSizeLabel: string;
    fileBase64?: string;
    mimeType?: string;
    autoSyncAssistant: boolean;
  }) => Promise<void>;
  onUpdateMaterial: (
    materialId: number,
    kind: 'source' | 'ai',
    payload: {
      title: string;
      description: string;
      fileName: string;
      fileSizeLabel: string;
      fileBase64?: string;
      mimeType?: string;
    },
  ) => Promise<void>;
  onDeleteMaterial: (materialId: number, kind: 'source' | 'ai') => Promise<void>;
  onOpenMaterialFile: (material: MaterialRecord) => Promise<void>;
  onSyncSingleMaterial: (
    materialId: number,
  ) => Promise<{ created: boolean; assistantTitle: string }>;
  onSyncAllWithAssistants: (
    direction: 'source_to_assistants' | 'assistants_to_source' | 'both',
  ) => Promise<{
    createdAssistantsCount: number;
    updatedAssistantsCount: number;
    createdSourceMaterialsCount: number;
  }>;
  onGoToAssistants: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selectedMaterial, setSelectedMaterial] = useState<MaterialRecord | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialRecord | null>(null);
  const [deletingMaterial, setDeletingMaterial] = useState<MaterialRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSizeLabel, setFileSizeLabel] = useState('');
  const [fileBase64, setFileBase64] = useState<string | undefined>(undefined);
  const [fileMimeType, setFileMimeType] = useState<string | undefined>(undefined);
  const [fileError, setFileError] = useState<string | null>(null);
  const [autoSyncAssistant, setAutoSyncAssistant] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isInstructor = userRole === 'instructor' || userRole === 'admin';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter(
      (m) =>
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        (m.description ?? '').toLowerCase().includes(q),
    );
  }, [materials, search]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);
    if (file.size > 20 * 1024 * 1024) {
      setFileError('Tệp vượt quá dung lượng tối đa 20 MB.');
      return;
    }
    setFileName(file.name);
    setFileMimeType(file.type || 'application/octet-stream');
    const mb = file.size / (1024 * 1024);
    setFileSizeLabel(
      mb >= 1 ? `${mb.toFixed(2)} MB` : `${Math.max(1, Math.round(file.size / 1024))} KB`,
    );
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '));
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFileBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const openUploadModal = () => {
    setEditingMaterial(null);
    setTitle('');
    setDescription('');
    setFileName('');
    setFileSizeLabel('');
    setFileBase64(undefined);
    setFileMimeType(undefined);
    setFileError(null);
    setAutoSyncAssistant(true);
    setUploadOpen(true);
  };

  const openEditMaterialModal = (m: MaterialRecord) => {
    setEditingMaterial(m);
    setTitle(m.title);
    setDescription(m.description ?? '');
    setFileName(m.fileName);
    setFileSizeLabel(m.fileSizeLabel);
    setFileBase64(undefined);
    setFileMimeType(undefined);
    setFileError(null);
    setUploadOpen(true);
  };

  const handleSubmitMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !fileName.trim()) return;
    setSubmitting(true);
    setSyncNotice(null);
    setFileError(null);
    try {
      if (editingMaterial) {
        await onUpdateMaterial(editingMaterial.id, kind, {
          title: title.trim(),
          description: description.trim(),
          fileName: fileName.trim(),
          fileSizeLabel: fileSizeLabel || '—',
          fileBase64,
          mimeType: fileMimeType,
        });
        setSyncNotice(`Đã cập nhật học liệu "${title.trim()}".`);
        if (selectedMaterial?.id === editingMaterial.id) {
          setSelectedMaterial(null);
        }
      } else {
        await onUploadMaterial({
          kind,
          title: title.trim(),
          description: description.trim(),
          fileName: fileName.trim(),
          fileSizeLabel: fileSizeLabel || '—',
          fileBase64,
          mimeType: fileMimeType,
          autoSyncAssistant: kind === 'ai' ? true : autoSyncAssistant,
        });
        if (kind === 'source' && autoSyncAssistant) {
          setSyncNotice('Đã tải lên Học liệu gốc và tự động đồng bộ sang danh sách Trợ giảng.');
        }
      }
      setTitle('');
      setDescription('');
      setFileName('');
      setFileBase64(undefined);
      setFileMimeType(undefined);
      setEditingMaterial(null);
      setUploadOpen(false);
    } catch (err: unknown) {
      setFileError(err instanceof Error ? err.message : 'Không thể lưu học liệu.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteMaterial = async () => {
    if (!deletingMaterial) return;
    setDeletingBusy(true);
    try {
      await onDeleteMaterial(deletingMaterial.id, kind);
      if (selectedMaterial?.id === deletingMaterial.id) {
        setSelectedMaterial(null);
      }
      setSyncNotice(`Đã xóa học liệu "${deletingMaterial.title}".`);
      setDeletingMaterial(null);
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleSyncSingle = async (materialId: number) => {
    setSyncingId(materialId);
    setSyncNotice(null);
    try {
      const res = await onSyncSingleMaterial(materialId);
      setSyncNotice(
        res.created
          ? `Đã tạo và đồng bộ Trợ giảng "${res.assistantTitle}".`
          : `Đã cập nhật đồng bộ Trợ giảng "${res.assistantTitle}".`,
      );
      if (selectedMaterial?.id === materialId) {
        setSelectedMaterial(null);
      }
    } catch (err: unknown) {
      setSyncNotice(err instanceof Error ? err.message : 'Không thể đồng bộ học liệu.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setSyncNotice(null);
    try {
      const res = await onSyncAllWithAssistants('both');
      setSyncNotice(
        `Đã đồng bộ 2 chiều: +${res.createdAssistantsCount} Trợ giảng mới, cập nhật ${res.updatedAssistantsCount} mục, +${res.createdSourceMaterialsCount} Học liệu gốc.`,
      );
    } catch (err: unknown) {
      setSyncNotice(err instanceof Error ? err.message : 'Không thể đồng bộ dữ liệu.');
    } finally {
      setSyncingAll(false);
    }
  };

  const detailModal = selectedMaterial && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h3 className="text-lg font-bold text-slate-900">{selectedMaterial.title}</h3>
          <button
            type="button"
            onClick={() => setSelectedMaterial(null)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Tên học liệu <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              readOnly
              value={selectedMaterial.title}
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-800"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Mô tả học liệu
            </label>
            <input
              type="text"
              readOnly
              value={selectedMaterial.description || ''}
              placeholder="Nhập Mô tả học liệu"
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-700 placeholder:text-slate-400"
            />
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold text-slate-700">Tệp học liệu</div>
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="w-12 px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Tên tệp</th>
                    <th className="px-4 py-2.5">Kích thước</th>
                    <th className="px-4 py-2.5">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">1</td>
                    <td className="px-4 py-3 font-medium text-blue-600">
                      {selectedMaterial.fileName}
                    </td>
                    <td className="px-4 py-3 text-slate-600 tabular-nums">
                      {selectedMaterial.fileSizeLabel}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {selectedMaterial.linkedAssistantId
                          ? 'Đã đồng bộ Trợ giảng'
                          : selectedMaterial.ingestionStatus === 'uploaded'
                            ? 'Đã tải lên'
                            : selectedMaterial.ingestionStatus === 'processing'
                              ? 'Đang xử lý'
                              : 'Sẵn sàng'}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-lg border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs text-blue-700">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              {selectedMaterial.linkedAssistantId
                ? `Học liệu này đã liên kết với Trợ giảng "${selectedMaterial.linkedAssistantTitle}".`
                : 'Nhấn "Đồng bộ sang Trợ giảng" để chuyển hóa học liệu này thành bài giảng tương tác và bài tập AI.'}
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          {selectedMaterial.storageKey && (
            <button
              type="button"
              onClick={() => void onOpenMaterialFile(selectedMaterial)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100"
            >
              <Download className="h-4 w-4" />
              <span>Xem / Tải tệp</span>
            </button>
          )}
          {selectedMaterial.linkedAssistantId && (
            <button
              type="button"
              onClick={() => {
                setSelectedMaterial(null);
                onGoToAssistants();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <span>Mở Trợ giảng</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {isInstructor && (
            <>
              <button
                type="button"
                onClick={() => openEditMaterialModal(selectedMaterial)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-4 w-4" />
                <span>Sửa</span>
              </button>
              <button
                type="button"
                onClick={() => setDeletingMaterial(selectedMaterial)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa</span>
              </button>
              <button
                type="button"
                disabled={syncingId === selectedMaterial.id}
                onClick={() => void handleSyncSingle(selectedMaterial.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${syncingId === selectedMaterial.id ? 'animate-spin' : ''}`}
                />
                <span>
                  {selectedMaterial.linkedAssistantId
                    ? 'Cập nhật đồng bộ Trợ giảng'
                    : 'Đồng bộ sang Trợ giảng'}
                </span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setSelectedMaterial(null)}
            className="rounded-lg border border-slate-200 px-5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );

  if (kind === 'source') {
    return (
      <div className="flex h-full flex-col bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <h2 className="text-lg font-bold text-slate-900">Học liệu gốc</h2>
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm kiếm học liệu gốc..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          {isInstructor && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncingAll}
                onClick={() => void handleSyncAll()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
                <span>{syncingAll ? 'Đang đồng bộ...' : 'Đồng bộ với Trợ giảng'}</span>
              </button>
              <button
                type="button"
                onClick={openUploadModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Upload className="h-3.5 w-3.5" /> Tải lên học liệu gốc
              </button>
            </div>
          )}
        </div>

        {syncNotice && (
          <div className="mx-6 mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            <span>{syncNotice}</span>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
              aria-label="Đóng thông báo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Đang tải dữ liệu...</div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
              <p className="text-sm text-slate-400">Học liệu này hiện tại chưa có nội dung</p>
              {isInstructor && (
                <button
                  type="button"
                  disabled={syncingAll}
                  onClick={() => void handleSyncAll()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
                  <span>Đồng bộ danh sách từ Trợ giảng hiện có</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 transition-all hover:border-blue-300 hover:shadow-sm sm:flex-row sm:items-center"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMaterial(m)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{m.title}</span>
                      <span
                        className={`text-xs font-semibold ${
                          m.linkedAssistantId ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        · {m.linkedAssistantId ? 'Đã đồng bộ Trợ giảng' : 'Chưa đồng bộ'}
                      </span>
                    </div>
                    {m.description && (
                      <p className="mt-1 text-xs text-slate-600">{m.description}</p>
                    )}
                    <div className="mt-1.5 text-xs text-slate-500">
                      {m.fileName} · {m.fileSizeLabel}
                    </div>
                  </button>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {m.storageKey && (
                      <button
                        type="button"
                        onClick={() => void onOpenMaterialFile(m)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                        title="Xem / Tải tệp học liệu"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Tệp</span>
                      </button>
                    )}
                    {m.linkedAssistantId ? (
                      <>
                        <button
                          type="button"
                          onClick={onGoToAssistants}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-600 hover:text-white"
                        >
                          <Bot className="h-3.5 w-3.5" />
                          <span>Xem Trợ giảng</span>
                        </button>
                        {isInstructor && (
                          <button
                            type="button"
                            disabled={syncingId === m.id}
                            onClick={() => void handleSyncSingle(m.id)}
                            title="Cập nhật lại sang Trợ giảng"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${syncingId === m.id ? 'animate-spin' : ''}`}
                            />
                            <span>Cập nhật</span>
                          </button>
                        )}
                      </>
                    ) : (
                      isInstructor && (
                        <button
                          type="button"
                          disabled={syncingId === m.id}
                          onClick={() => void handleSyncSingle(m.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${syncingId === m.id ? 'animate-spin' : ''}`}
                          />
                          <span>
                            {syncingId === m.id ? 'Đang đồng bộ...' : 'Đồng bộ sang Trợ giảng'}
                          </span>
                        </button>
                      )
                    )}
                    {isInstructor && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditMaterialModal(m)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          title="Chỉnh sửa học liệu"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMaterial(m)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          title="Xóa học liệu"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {detailModal}

        {uploadOpen && (
          <UploadMaterialModal
            kind="source"
            isEditing={Boolean(editingMaterial)}
            title={title}
            description={description}
            fileName={fileName}
            fileSizeLabel={fileSizeLabel}
            fileError={fileError}
            autoSyncAssistant={autoSyncAssistant}
            submitting={submitting}
            onTitleChange={setTitle}
            onDescriptionChange={setDescription}
            onFileNameChange={setFileName}
            onFileChange={handleFileChange}
            onAutoSyncChange={setAutoSyncAssistant}
            onSubmit={handleSubmitMaterial}
            onClose={() => {
              setEditingMaterial(null);
              setUploadOpen(false);
            }}
          />
        )}

        {deletingMaterial && (
          <ConfirmDeleteModal
            title="Xóa học liệu"
            message={`Bạn có chắc muốn xóa học liệu "${deletingMaterial.title}"?`}
            deleting={deletingBusy}
            onConfirm={handleConfirmDeleteMaterial}
            onCancel={() => setDeletingMaterial(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-4">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nhập thông tin tìm kiếm"
            className="h-10 w-full rounded-lg bg-white pl-10 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
        </div>
        {isInstructor && (
          <button
            type="button"
            onClick={openUploadModal}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm học liệu AI</span>
          </button>
        )}
      </div>

      {syncNotice && (
        <div className="mx-6 mb-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 shadow-sm">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-6 pb-8">
        {loading ? (
          <div className="flex h-48 items-center justify-center text-sm text-blue-100">
            Đang tải dữ liệu...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl bg-white/95 p-10 text-center text-sm text-slate-500 shadow">
            Chưa có học liệu AI nào phù hợp.
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map((m) => (
              <div
                key={m.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedMaterial(m)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedMaterial(m);
                  }
                }}
                className="block w-full cursor-pointer rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition-all hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900">{m.title}</h3>
                  <div className="flex items-center gap-2">
                    {m.linkedAssistantId && (
                      <span className="text-xs font-medium text-emerald-600">
                        Đã liên kết Trợ giảng
                      </span>
                    )}
                    {isInstructor && (
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditMaterialModal(m)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          title="Chỉnh sửa học liệu"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMaterial(m)}
                          className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          title="Xóa học liệu"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-sm text-slate-500">{m.description || 'Không có mô tả'}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {detailModal}

      {uploadOpen && (
        <UploadMaterialModal
          kind="ai"
          isEditing={Boolean(editingMaterial)}
          title={title}
          description={description}
          fileName={fileName}
          fileSizeLabel={fileSizeLabel}
          fileError={fileError}
          autoSyncAssistant={true}
          submitting={submitting}
          onTitleChange={setTitle}
          onDescriptionChange={setDescription}
          onFileNameChange={setFileName}
          onFileChange={handleFileChange}
          onAutoSyncChange={setAutoSyncAssistant}
          onSubmit={handleSubmitMaterial}
          onClose={() => {
            setEditingMaterial(null);
            setUploadOpen(false);
          }}
        />
      )}

      {deletingMaterial && (
        <ConfirmDeleteModal
          title="Xóa học liệu AI"
          message={`Bạn có chắc muốn xóa học liệu "${deletingMaterial.title}"?`}
          deleting={deletingBusy}
          onConfirm={handleConfirmDeleteMaterial}
          onCancel={() => setDeletingMaterial(null)}
        />
      )}
    </div>
  );
}

function UploadMaterialModal({
  kind,
  isEditing,
  title,
  description,
  fileName,
  fileSizeLabel,
  fileError,
  autoSyncAssistant,
  submitting,
  onTitleChange,
  onDescriptionChange,
  onFileNameChange,
  onFileChange,
  onAutoSyncChange,
  onSubmit,
  onClose,
}: {
  kind: 'source' | 'ai';
  isEditing: boolean;
  title: string;
  description: string;
  fileName: string;
  fileSizeLabel: string;
  fileError: string | null;
  autoSyncAssistant: boolean;
  submitting: boolean;
  onTitleChange: (v: string) => void;
  onDescriptionChange: (v: string) => void;
  onFileNameChange: (v: string) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onAutoSyncChange: (v: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <form onSubmit={onSubmit} className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h3 className="text-lg font-bold text-slate-900">
            {isEditing
              ? kind === 'ai'
                ? 'Chỉnh sửa Học liệu AI'
                : 'Chỉnh sửa Học liệu gốc'
              : kind === 'ai'
                ? 'Tải lên Học liệu AI mới'
                : 'Tải lên Học liệu gốc'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {fileError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {fileError}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Tên học liệu <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Ví dụ: Bài 1 - Giới thiệu học phần"
              className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Mô tả học liệu
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="Nhập mô tả nội dung học liệu..."
              className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Chọn tệp slide / tài liệu (PDF, PPTX, ảnh... tối đa 20 MB){' '}
              <span className="text-red-500">*</span>
            </label>
            <input
              type="file"
              accept=".pdf,.pptx,.ppt,.docx,.doc,.txt,.md,.png,.jpg,.jpeg,.webp"
              onChange={onFileChange}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3.5 file:py-2 file:text-xs font-semibold file:text-blue-700 hover:file:bg-blue-100"
            />
            <input
              type="text"
              required
              value={fileName}
              onChange={(e) => onFileNameChange(e.target.value)}
              placeholder="Hoặc nhập tên tệp (vd: Bai_giang_01.pdf)"
              className="mt-2 h-10 w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
            {fileName && fileSizeLabel && (
              <div className="mt-1 text-xs text-slate-500">Kích thước: {fileSizeLabel}</div>
            )}
          </div>

          {!isEditing &&
            (kind === 'source' ? (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs text-blue-800">
                <input
                  type="checkbox"
                  checked={autoSyncAssistant}
                  onChange={(e) => onAutoSyncChange(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-blue-600"
                />
                <span>
                  <strong>Tự động đồng bộ sang Trợ giảng</strong> ngay sau khi tải lên (khởi tạo bài
                  giảng tương tác, bài đọc và câu hỏi mẫu).
                </span>
              </label>
            ) : (
              <div className="flex items-center gap-2.5 rounded-lg border border-blue-100 bg-blue-50/70 px-4 py-3 text-xs text-blue-700">
                <Info className="h-4 w-4 shrink-0" />
                <span>
                  Học liệu AI sau khi tải lên sẽ tự động khởi tạo một Trợ giảng mới trong danh sách
                  bài học của học phần.
                </span>
              </div>
            ))}
        </div>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting
              ? isEditing
                ? 'Đang lưu...'
                : 'Đang tải lên...'
              : isEditing
                ? 'Lưu thay đổi'
                : 'Tải lên'}
          </button>
        </div>
      </form>
    </div>
  );
}
