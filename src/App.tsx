import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { Loader2, Menu } from 'lucide-react';
import {
  auth,
  authFetch,
  getLocalToken,
  logOut,
  onLocalAuthChange,
  setLocalToken,
} from './lib/firebase.ts';
import { CircuitSvgOverlay } from './components/CircuitBackdrop.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { Sidebar, type CourseRoute, type GlobalRoute } from './components/Sidebar.tsx';
import {
  AssistantsListView,
  ClassesDirectoryView,
  CoursesCatalogView,
  MaterialsView,
  ReadingMaterialModal,
} from './components/CourseViews.tsx';
import { ChatFeedbackView, GradebookView } from './components/AdminCourseViews.tsx';
import {
  CourseAnalyticsView,
  GlobalAnalyticsView,
  MonitoringDashboardView,
  type CourseAnalyticsData,
  type GlobalAnalyticsData,
} from './components/AnalyticsViews.tsx';
import { LectureViewerModal } from './components/LectureViewerModal.tsx';
import { ExerciseModal } from './components/ExerciseModal.tsx';
import {
  type AppUser,
  type AssistantItemSummary,
  type ChatFeedbackRecord,
  type ClassItem,
  type ClassStudent,
  type CourseItem,
  type GradeRow,
  type MaterialRecord,
  type UserRole,
} from './types/lms.ts';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [localToken, setLocalTokenState] = useState<string | null>(() => getLocalToken());
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Navigation state
  const [globalRoute, setGlobalRoute] = useState<GlobalRoute>('courses');
  const [selectedCourse, setSelectedCourse] = useState<CourseItem | null>(null);
  const [courseRoute, setCourseRoute] = useState<CourseRoute>('assistants');

  // Global data
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classesLoading, setClassesLoading] = useState(false);
  const [globalAnalytics, setGlobalAnalytics] = useState<GlobalAnalyticsData | null>(null);
  const [globalAnalyticsLoading, setGlobalAnalyticsLoading] = useState(false);

  // Course-scoped data
  const [courseClasses, setCourseClasses] = useState<ClassItem[]>([]);
  const [assistants, setAssistants] = useState<AssistantItemSummary[]>([]);
  const [assistantsLoading, setAssistantsLoading] = useState(false);
  const [chatFeedback, setChatFeedback] = useState<ChatFeedbackRecord[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [selectedGradeClassId, setSelectedGradeClassId] = useState<number | null>(null);
  const [grades, setGrades] = useState<GradeRow[]>([]);
  const [gradesLoading, setGradesLoading] = useState(false);
  const [sourceMaterials, setSourceMaterials] = useState<MaterialRecord[]>([]);
  const [aiMaterials, setAiMaterials] = useState<MaterialRecord[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const [courseAnalytics, setCourseAnalytics] = useState<CourseAnalyticsData | null>(null);
  const [courseAnalyticsLoading, setCourseAnalyticsLoading] = useState(false);

  // Active full-screen modals
  const [lectureAssistant, setLectureAssistant] = useState<AssistantItemSummary | null>(null);
  const [exerciseAssistant, setExerciseAssistant] = useState<AssistantItemSummary | null>(null);
  const [readingAssistant, setReadingAssistant] = useState<AssistantItemSummary | null>(null);
  const [assistantSettings, setAssistantSettings] = useState<{
    autoTrack: boolean;
    strictQuizTab: boolean;
  }>({ autoTrack: true, strictQuizTab: true });

  const coursesRef = useRef<CourseItem[]>([]);
  const assistantsRef = useRef<AssistantItemSummary[]>([]);
  coursesRef.current = courses;
  assistantsRef.current = assistants;

  const pushNavHistory = useCallback(
    (next: {
      globalRoute: GlobalRoute;
      course: CourseItem | null;
      courseRoute: CourseRoute;
      modal?: 'lecture' | 'exercise' | 'reading' | null;
      assistant?: AssistantItemSummary | null;
    }) => {
      const hash = next.course
        ? `#/course/${next.course.id}/${next.courseRoute}${
            next.modal && next.assistant ? `?${next.modal}=${next.assistant.id}` : ''
          }`
        : `#/${next.globalRoute}`;
      const state = {
        globalRoute: next.globalRoute,
        course: next.course,
        courseRoute: next.courseRoute,
        modal: next.modal ?? null,
        assistant: next.assistant ?? null,
      };
      window.history.pushState(state, '', hash);
    },
    [],
  );

  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      const st = e.state as {
        globalRoute?: GlobalRoute;
        course?: CourseItem | null;
        courseRoute?: CourseRoute;
        modal?: 'lecture' | 'exercise' | 'reading' | null;
        assistant?: AssistantItemSummary | null;
      } | null;

      if (!st) {
        setLectureAssistant(null);
        setExerciseAssistant(null);
        setReadingAssistant(null);
        setSelectedCourse(null);
        setGlobalRoute('courses');
        return;
      }

      const nextCourse = st.course
        ? (coursesRef.current.find((c) => c.id === st.course!.id) ?? st.course)
        : null;
      setSelectedCourse(nextCourse);
      setGlobalRoute(st.globalRoute ?? 'courses');
      setCourseRoute(st.courseRoute ?? 'assistants');

      const resolvedAsst = st.assistant
        ? (assistantsRef.current.find((a) => a.id === st.assistant!.id) ?? st.assistant)
        : null;
      setLectureAssistant(st.modal === 'lecture' ? resolvedAsst : null);
      setExerciseAssistant(st.modal === 'exercise' ? resolvedAsst : null);
      setReadingAssistant(st.modal === 'reading' ? resolvedAsst : null);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!appUser) return;
    if (!window.history.state) {
      window.history.replaceState(
        {
          globalRoute,
          course: selectedCourse,
          courseRoute,
          modal: null,
          assistant: null,
        },
        '',
        selectedCourse ? `#/course/${selectedCourse.id}/${courseRoute}` : `#/${globalRoute}`,
      );
    }
  }, [appUser]);

  // Load persisted assistant settings when selectedCourse changes
  useEffect(() => {
    if (!selectedCourse) return;
    try {
      const raw = localStorage.getItem(`trogiang_settings_${selectedCourse.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { autoTrack?: boolean; strictQuizTab?: boolean };
        setAssistantSettings({
          autoTrack: parsed.autoTrack ?? true,
          strictQuizTab: parsed.strictQuizTab ?? true,
        });
        return;
      }
    } catch {
      // Ignore storage errors
    }
    setAssistantSettings({ autoTrack: true, strictQuizTab: true });
  }, [selectedCourse?.id]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const handleSaveAssistantSettings = (next: {
    autoTrack: boolean;
    strictQuizTab: boolean;
  }) => {
    setAssistantSettings(next);
    if (selectedCourse) {
      try {
        localStorage.setItem(`trogiang_settings_${selectedCourse.id}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    }
  };

  // Listen to Firebase Auth state & local auth token
  useEffect(() => {
    const unsubFb = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (!u && !getLocalToken()) {
        setAppUser(null);
        setSelectedCourse(null);
      }
    });
    const unsubLocal = onLocalAuthChange((tok) => {
      setLocalTokenState(tok);
      if (!tok && !auth.currentUser) {
        setAppUser(null);
        setSelectedCourse(null);
      }
    });
    return () => {
      unsubFb();
      unsubLocal();
    };
  }, []);

  // Sync user with PostgreSQL once authenticated
  useEffect(() => {
    if (!fbUser && !localToken) return;
    let active = true;
    setProfileLoading(true);
    setGlobalError(null);
    void authFetch('/api/me')
      .then(async (res) => {
        const data = await res.json();
        if (res.status === 401 && localToken) {
          setLocalToken(null);
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Không thể tải thông tin tài khoản.');
        if (active) setAppUser(data.user);
      })
      .catch((err: unknown) => {
        if (active) {
          setGlobalError(err instanceof Error ? err.message : 'Lỗi kết nối hệ thống.');
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fbUser, localToken]);

  // Load Global Data based on route
  const loadCourses = useCallback(async () => {
    setCoursesLoading(true);
    try {
      const res = await authFetch('/api/courses');
      const data = await res.json();
      if (Array.isArray(data.courses)) setCourses(data.courses);
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    try {
      const res = await authFetch('/api/classes');
      const data = await res.json();
      if (Array.isArray(data.classes)) setClasses(data.classes);
    } finally {
      setClassesLoading(false);
    }
  }, []);

  const loadGlobalAnalytics = useCallback(async () => {
    setGlobalAnalyticsLoading(true);
    try {
      const res = await authFetch('/api/analytics/global');
      const data = await res.json();
      if (res.ok) setGlobalAnalytics(data);
    } finally {
      setGlobalAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!appUser || selectedCourse) return;
    if (globalRoute === 'courses') {
      void loadCourses();
      void loadClasses();
    }
    if (globalRoute === 'classes') void loadClasses();
    if (globalRoute === 'analytics') void loadGlobalAnalytics();
  }, [appUser, selectedCourse, globalRoute, loadCourses, loadClasses, loadGlobalAnalytics]);

  // Load Course-scoped data
  const loadCourseOverview = useCallback(async (courseId: number) => {
    setAssistantsLoading(true);
    try {
      const [cRes, aRes] = await Promise.all([
        authFetch(`/api/courses/${courseId}`),
        authFetch(`/api/courses/${courseId}/assistants`),
      ]);
      const cData = await cRes.json();
      const aData = await aRes.json();
      if (Array.isArray(cData.classes)) setCourseClasses(cData.classes);
      if (Array.isArray(aData.assistants)) setAssistants(aData.assistants);
    } finally {
      setAssistantsLoading(false);
    }
  }, []);

  const loadCourseFeedback = useCallback(async (courseId: number) => {
    setFeedbackLoading(true);
    try {
      const res = await authFetch(`/api/courses/${courseId}/chat-feedback`);
      const data = await res.json();
      if (Array.isArray(data.feedback)) setChatFeedback(data.feedback);
    } finally {
      setFeedbackLoading(false);
    }
  }, []);

  const loadCourseGrades = useCallback(async (courseId: number, classId: number | null) => {
    setGradesLoading(true);
    try {
      const url = classId
        ? `/api/courses/${courseId}/grades?classId=${classId}`
        : `/api/courses/${courseId}/grades`;
      const res = await authFetch(url);
      const data = await res.json();
      if (Array.isArray(data.grades)) setGrades(data.grades);
    } finally {
      setGradesLoading(false);
    }
  }, []);

  const loadCourseMaterials = useCallback(async (courseId: number, kind: 'source' | 'ai') => {
    setMaterialsLoading(true);
    try {
      const res = await authFetch(`/api/courses/${courseId}/materials?kind=${kind}`);
      const data = await res.json();
      if (Array.isArray(data.materials)) {
        if (kind === 'source') setSourceMaterials(data.materials);
        else setAiMaterials(data.materials);
      }
    } finally {
      setMaterialsLoading(false);
    }
  }, []);

  const loadCourseAnalytics = useCallback(async (courseId: number) => {
    setCourseAnalyticsLoading(true);
    try {
      const res = await authFetch(`/api/courses/${courseId}/analytics`);
      const data = await res.json();
      if (res.ok) setCourseAnalytics(data);
    } finally {
      setCourseAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!appUser || !selectedCourse) return;
    if (courseRoute === 'assistants') {
      void loadCourseOverview(selectedCourse.id);
    } else if (courseRoute === 'monitoring' || courseRoute === 'course-analytics') {
      void loadCourseAnalytics(selectedCourse.id);
    } else if (courseRoute === 'chat-feedback') {
      void loadCourseFeedback(selectedCourse.id);
    } else if (courseRoute === 'materials-source') {
      void loadCourseMaterials(selectedCourse.id, 'source');
    } else if (courseRoute === 'materials-ai') {
      void loadCourseMaterials(selectedCourse.id, 'ai');
    }
  }, [
    appUser,
    selectedCourse,
    courseRoute,
    loadCourseOverview,
    loadCourseAnalytics,
    loadCourseFeedback,
    loadCourseMaterials,
  ]);

  useEffect(() => {
    if (!selectedCourse || courseRoute !== 'grades') {
      return;
    }
    void loadCourseGrades(selectedCourse.id, selectedGradeClassId);
  }, [selectedCourse, courseRoute, selectedGradeClassId, loadCourseGrades]);

  // Handlers
  const handleOpenCourse = (course: CourseItem) => {
    setSelectedCourse(course);
    setCourseRoute('assistants');
    setSelectedGradeClassId(null);
    setGrades([]);
    pushNavHistory({ globalRoute, course, courseRoute: 'assistants' });
  };

  const handleLoadClassStudents = useCallback(async (classId: number): Promise<ClassStudent[]> => {
    const res = await authFetch(`/api/classes/${classId}/students`);
    const data = await res.json();
    return Array.isArray(data.students) ? data.students : [];
  }, []);

  const handleGetCourseClassIds = async (courseId: number): Promise<number[]> => {
    const res = await authFetch(`/api/courses/${courseId}`);
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.classes)) return [];
    return data.classes.map((c: ClassItem) => c.id);
  };

  const handleCreateCourse = async (payload: {
    code: string;
    semester: string;
    title: string;
    description: string;
    classIds: number[];
  }) => {
    const res = await authFetch('/api/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể tạo học phần mới.');
    }
    await loadCourses();
  };

  const handleUpdateCourse = async (
    courseId: number,
    payload: {
      code: string;
      semester: string;
      title: string;
      description: string;
      classIds: number[];
    },
  ) => {
    const res = await authFetch(`/api/courses/${courseId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể cập nhật học phần.');
    }
    await loadCourses();
  };

  const handleDeleteCourse = async (courseId: number) => {
    const res = await authFetch(`/api/courses/${courseId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể xóa học phần.');
    }
    await loadCourses();
  };

  const handleCreateClass = async (payload: {
    name: string;
    description: string;
    studentCount: number;
    courseIds: number[];
  }) => {
    const res = await authFetch('/api/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể tạo lớp học mới.');
    }
    await Promise.all([loadClasses(), loadCourses()]);
  };

  const handleUpdateClass = async (
    classId: number,
    payload: {
      name: string;
      description: string;
      studentCount: number;
      courseIds: number[];
    },
  ) => {
    const res = await authFetch(`/api/classes/${classId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể cập nhật lớp học.');
    }
    await Promise.all([loadClasses(), loadCourses()]);
  };

  const handleDeleteClass = async (classId: number) => {
    const res = await authFetch(`/api/classes/${classId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể xóa lớp học.');
    }
    await loadClasses();
  };

  const handleAddClassStudent = async (
    classId: number,
    payload: { email: string; studentCode: string; lastName: string; firstName: string },
  ): Promise<ClassStudent> => {
    const res = await authFetch(`/api/classes/${classId}/students`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể thêm sinh viên vào lớp.');
    }
    await loadClasses();
    return data.student;
  };

  const handleUpdateClassStudent = async (
    classId: number,
    userId: number,
    payload: { email: string; studentCode: string; lastName: string; firstName: string },
  ): Promise<ClassStudent> => {
    const res = await authFetch(`/api/classes/${classId}/students/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể cập nhật thông tin sinh viên.');
    }
    return data.student;
  };

  const handleDeleteClassStudent = async (classId: number, userId: number) => {
    const res = await authFetch(`/api/classes/${classId}/students/${userId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể xóa sinh viên khỏi lớp.');
    }
    await loadClasses();
  };

  const handleSwitchRole = async (role: UserRole) => {
    const res = await authFetch('/api/auth/switch-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (res.ok && data.user) {
      setAppUser(data.user);
      if (role === 'student' && selectedCourse && courseRoute !== 'assistants') {
        setCourseRoute('assistants');
      }
    }
  };

  const handleCreateAssistant = async (payload: {
    title: string;
    description: string;
    fileName?: string;
    fileSizeLabel?: string;
    fileBase64?: string;
    mimeType?: string;
  }) => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/assistants`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể tạo bài học mới.');
    }
    await Promise.all([
      loadCourseOverview(selectedCourse.id),
      ...(payload.fileBase64 ? [loadCourseMaterials(selectedCourse.id, 'ai')] : []),
    ]);
  };

  const handleRenameAssistant = async (
    assistantId: number,
    title: string,
    description: string,
  ) => {
    const res = await authFetch(`/api/assistants/${assistantId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title, description }),
    });
    const data = await res.json();
    if (res.ok && data.assistant) {
      setAssistants((prev) => prev.map((a) => (a.id === assistantId ? data.assistant : a)));
    }
  };

  const handleDeleteAssistant = async (assistantId: number) => {
    const res = await authFetch(`/api/assistants/${assistantId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setAssistants((prev) => prev.filter((a) => a.id !== assistantId));
    }
  };

  const handleSaveReading = async (assistantId: number, readingHtml: string) => {
    const res = await authFetch(`/api/assistants/${assistantId}`, {
      method: 'PATCH',
      body: JSON.stringify({ readingHtml }),
    });
    const data = await res.json();
    if (res.ok && data.assistant) {
      setAssistants((prev) => prev.map((a) => (a.id === assistantId ? data.assistant : a)));
      setReadingAssistant(data.assistant);
    }
  };

  const handleUpdateFeedbackStatus = async (
    id: number,
    status: 'open' | 'reviewed' | 'resolved',
  ) => {
    const res = await authFetch(`/api/chat-feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok && data.feedback) {
      setChatFeedback((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: data.feedback.status, handlerName: data.feedback.handlerName }
            : item,
        ),
      );
    }
  };

  const handleDeleteFeedback = async (id: number) => {
    const res = await authFetch(`/api/chat-feedback/${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setChatFeedback((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleSaveGrades = async (
    updates: Array<{ id: number; selfStudyScore: number; quizAvgScore: number }>,
  ) => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/grades`, {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    });
    if (res.ok) {
      await loadCourseGrades(selectedCourse.id, selectedGradeClassId);
    }
  };

  const handleSyncClassGrades = async (classId: number | null) => {
    if (!selectedCourse) return { syncedCount: 0 };
    const res = await authFetch(`/api/courses/${selectedCourse.id}/grades/sync`, {
      method: 'POST',
      body: JSON.stringify({ classId }),
    });
    const data = await res.json();
    if (res.ok) {
      await loadCourseGrades(selectedCourse.id, selectedGradeClassId);
    }
    return { syncedCount: Number(data.syncedCount ?? 0) };
  };

  const handleDeleteGrade = async (gradeId: number) => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/grades/${gradeId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setGrades((prev) => prev.filter((g) => g.id !== gradeId));
    }
  };

  const handleExportGradesCsv = async (classId: number | null) => {
    if (!selectedCourse) return;
    const res = await authFetch(
      `/api/courses/${selectedCourse.id}/grades/export${classId ? `?classId=${classId}` : ''}`,
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bang-diem-${selectedCourse.code}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleUpdateProfile = async (payload: {
    fullName: string;
    studentCode: string | null;
  }) => {
    const res = await authFetch('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể cập nhật hồ sơ.');
    }
    if (data.user) {
      setAppUser(data.user);
    }
  };

  const handleUploadMaterial = async (payload: {
    kind: 'source' | 'ai';
    title: string;
    description: string;
    fileName: string;
    fileSizeLabel: string;
    fileBase64?: string;
    mimeType?: string;
    autoSyncAssistant: boolean;
  }) => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/materials`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể tải lên học liệu.');
    }
    await loadCourseMaterials(selectedCourse.id, payload.kind);
    if (payload.kind === 'ai' || payload.autoSyncAssistant) {
      await loadCourseOverview(selectedCourse.id);
    }
  };

  const handleUpdateMaterial = async (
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
  ) => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/materials/${materialId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể cập nhật học liệu.');
    }
    await Promise.all([
      loadCourseMaterials(selectedCourse.id, kind),
      loadCourseOverview(selectedCourse.id),
    ]);
  };

  const handleOpenMaterialFile = async (material: MaterialRecord) => {
    const res = await authFetch(`/api/materials/${material.id}/file`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      const a = document.createElement('a');
      a.href = url;
      a.download = material.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleDeleteMaterial = async (materialId: number, kind: 'source' | 'ai') => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/materials/${materialId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await Promise.all([
        loadCourseMaterials(selectedCourse.id, kind),
        loadCourseOverview(selectedCourse.id),
      ]);
    }
  };

  const handleSyncSingleMaterial = async (materialId: number) => {
    if (!selectedCourse) {
      throw new Error('Chưa chọn học phần.');
    }
    const res = await authFetch(
      `/api/courses/${selectedCourse.id}/materials/${materialId}/sync-assistant`,
      { method: 'POST' },
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể đồng bộ học liệu sang Bài học.');
    }
    await Promise.all([
      loadCourseMaterials(selectedCourse.id, 'source'),
      loadCourseMaterials(selectedCourse.id, 'ai'),
      loadCourseOverview(selectedCourse.id),
    ]);
    return {
      created: Boolean(data.created),
      assistantTitle: String(data.assistant?.title ?? ''),
    };
  };

  const handleSyncSourceAndAssistants = async (
    direction: 'source_to_assistants' | 'assistants_to_source' | 'both' = 'both',
  ) => {
    if (!selectedCourse) {
      throw new Error('Chưa chọn học phần.');
    }
    const res = await authFetch(`/api/courses/${selectedCourse.id}/sync-source-assistants`, {
      method: 'POST',
      body: JSON.stringify({ direction }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể đồng bộ Học liệu gốc và Bài học.');
    }
    await Promise.all([
      loadCourseMaterials(selectedCourse.id, 'source'),
      loadCourseOverview(selectedCourse.id),
    ]);
    return {
      createdAssistantsCount: Number(data.createdAssistantsCount ?? 0),
      updatedAssistantsCount: Number(data.updatedAssistantsCount ?? 0),
      createdSourceMaterialsCount: Number(data.createdSourceMaterialsCount ?? 0),
    };
  };

  const isAuthenticated = Boolean(fbUser || localToken);

  // Loading auth state
  if ((!authReady && !localToken) || (isAuthenticated && profileLoading && !appUser)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9]">
        <div className="flex items-center gap-3 rounded-2xl bg-white px-7 py-5 shadow-lg">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
          <div>
            <div className="text-sm font-semibold text-slate-900">Đang xử lý đăng nhập...</div>
            <div className="text-xs text-slate-500">Vui lòng chờ trong giây lát</div>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !appUser) {
    return <LoginScreen />;
  }

  const usesCircuitBackdrop =
    (!selectedCourse && (globalRoute === 'courses' || globalRoute === 'classes')) ||
    (selectedCourse !== null &&
      (courseRoute === 'assistants' || courseRoute === 'materials-ai'));

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[#F8FAFC]">
      <Sidebar
        user={appUser}
        selectedCourse={selectedCourse}
        globalRoute={globalRoute}
        courseRoute={courseRoute}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectGlobalRoute={(route) => {
          setSelectedCourse(null);
          setGlobalRoute(route);
          setMobileSidebarOpen(false);
          pushNavHistory({ globalRoute: route, course: null, courseRoute: 'assistants' });
        }}
        onSelectCourseRoute={(route) => {
          setCourseRoute(route);
          setMobileSidebarOpen(false);
          if (selectedCourse) {
            pushNavHistory({ globalRoute, course: selectedCourse, courseRoute: route });
          }
        }}
        onBackToCourses={() => {
          setSelectedCourse(null);
          setGlobalRoute('courses');
          setMobileSidebarOpen(false);
          pushNavHistory({ globalRoute: 'courses', course: null, courseRoute: 'assistants' });
        }}
        onSwitchRole={handleSwitchRole}
        onUpdateProfile={handleUpdateProfile}
        onLogout={logOut}
      />

      <main
        className={`relative flex flex-1 flex-col overflow-hidden ${
          usesCircuitBackdrop ? 'circuit-canvas' : 'bg-[#F8FAFC]'
        }`}
      >
        {usesCircuitBackdrop && <CircuitSvgOverlay />}

        {/* Mobile Top Navigation Bar */}
        <header className="relative z-20 flex items-center justify-between border-b border-white/15 bg-[#0F3C96] px-4 py-3 text-white md:hidden">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
            aria-label="Mở menu điều hướng"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate px-3 text-sm font-bold tracking-wide">
            {selectedCourse ? selectedCourse.title : 'AI TRỢ GIẢNG'}
          </span>
          <div className="w-9" aria-hidden="true" />
        </header>

        {globalError && (
          <div className="relative z-20 mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {globalError}
          </div>
        )}

        <div className="relative z-10 min-h-0 flex-1 w-full">
          {!selectedCourse ? (
            <>
              {globalRoute === 'courses' && (
                <CoursesCatalogView
                  courses={courses}
                  classes={classes}
                  loading={coursesLoading}
                  userRole={appUser.activeRole}
                  onOpenCourse={handleOpenCourse}
                  onGetCourseClassIds={handleGetCourseClassIds}
                  onCreateCourse={handleCreateCourse}
                  onUpdateCourse={handleUpdateCourse}
                  onDeleteCourse={handleDeleteCourse}
                />
              )}
              {globalRoute === 'classes' && (
                <ClassesDirectoryView
                  classes={classes}
                  courses={courses}
                  loading={classesLoading}
                  userRole={appUser.activeRole}
                  onOpenCourse={handleOpenCourse}
                  onLoadClassStudents={handleLoadClassStudents}
                  onCreateClass={handleCreateClass}
                  onUpdateClass={handleUpdateClass}
                  onDeleteClass={handleDeleteClass}
                  onAddClassStudent={handleAddClassStudent}
                  onUpdateClassStudent={handleUpdateClassStudent}
                  onDeleteClassStudent={handleDeleteClassStudent}
                />
              )}
              {globalRoute === 'analytics' && (
                <GlobalAnalyticsView data={globalAnalytics} loading={globalAnalyticsLoading} />
              )}
            </>
          ) : (
            <>
              {courseRoute === 'assistants' && (
                <AssistantsListView
                  assistants={assistants}
                  loading={assistantsLoading}
                  userRole={appUser.activeRole}
                  settings={assistantSettings}
                  onSaveSettings={handleSaveAssistantSettings}
                  onOpenLecture={(a) => {
                    setLectureAssistant(a);
                    if (selectedCourse) {
                      pushNavHistory({
                        globalRoute,
                        course: selectedCourse,
                        courseRoute,
                        modal: 'lecture',
                        assistant: a,
                      });
                    }
                  }}
                  onOpenExercise={(a) => {
                    setExerciseAssistant(a);
                    if (selectedCourse) {
                      pushNavHistory({
                        globalRoute,
                        course: selectedCourse,
                        courseRoute,
                        modal: 'exercise',
                        assistant: a,
                      });
                    }
                  }}
                  onOpenReading={(a) => {
                    setReadingAssistant(a);
                    if (selectedCourse) {
                      pushNavHistory({
                        globalRoute,
                        course: selectedCourse,
                        courseRoute,
                        modal: 'reading',
                        assistant: a,
                      });
                    }
                  }}
                  onCreateAssistant={handleCreateAssistant}
                  onRenameAssistant={handleRenameAssistant}
                  onDeleteAssistant={handleDeleteAssistant}
                  onSyncWithSource={() => handleSyncSourceAndAssistants('both')}
                />
              )}
              {courseRoute === 'monitoring' && (
                <MonitoringDashboardView
                  courseTitle={selectedCourse.title}
                  data={courseAnalytics}
                  loading={courseAnalyticsLoading}
                />
              )}
              {courseRoute === 'chat-feedback' && (
                <ChatFeedbackView
                  feedback={chatFeedback}
                  classes={courseClasses}
                  assistants={assistants}
                  loading={feedbackLoading}
                  onUpdateStatus={handleUpdateFeedbackStatus}
                  onDeleteFeedback={handleDeleteFeedback}
                />
              )}
              {courseRoute === 'grades' && (
                <GradebookView
                  classes={courseClasses}
                  grades={grades}
                  selectedClassId={selectedGradeClassId}
                  loading={gradesLoading}
                  onSelectClass={setSelectedGradeClassId}
                  onSaveGrades={handleSaveGrades}
                  onSyncClassGrades={handleSyncClassGrades}
                  onDeleteGrade={handleDeleteGrade}
                  onExportCsv={handleExportGradesCsv}
                />
              )}
              {courseRoute === 'materials-source' && (
                <MaterialsView
                  kind="source"
                  materials={sourceMaterials}
                  loading={materialsLoading}
                  userRole={appUser.activeRole}
                  onUploadMaterial={handleUploadMaterial}
                  onUpdateMaterial={handleUpdateMaterial}
                  onDeleteMaterial={handleDeleteMaterial}
                  onOpenMaterialFile={handleOpenMaterialFile}
                  onSyncSingleMaterial={handleSyncSingleMaterial}
                  onSyncAllWithAssistants={handleSyncSourceAndAssistants}
                  onGoToAssistants={() => setCourseRoute('assistants')}
                />
              )}
              {courseRoute === 'materials-ai' && (
                <MaterialsView
                  kind="ai"
                  materials={aiMaterials}
                  loading={materialsLoading}
                  userRole={appUser.activeRole}
                  onUploadMaterial={handleUploadMaterial}
                  onUpdateMaterial={handleUpdateMaterial}
                  onDeleteMaterial={handleDeleteMaterial}
                  onOpenMaterialFile={handleOpenMaterialFile}
                  onSyncSingleMaterial={handleSyncSingleMaterial}
                  onSyncAllWithAssistants={handleSyncSourceAndAssistants}
                  onGoToAssistants={() => setCourseRoute('assistants')}
                />
              )}
              {courseRoute === 'course-analytics' && (
                <CourseAnalyticsView
                  courseTitle={selectedCourse.title}
                  data={courseAnalytics}
                  loading={courseAnalyticsLoading}
                />
              )}
            </>
          )}
        </div>
      </main>

      {/* Full-Viewport Overlays */}
      {lectureAssistant && (
        <LectureViewerModal
          assistant={lectureAssistant}
          classes={courseClasses.length > 0 ? courseClasses : classes}
          userRole={appUser.activeRole}
          autoTrack={assistantSettings.autoTrack}
          onClose={() => {
            if (window.history.state?.modal === 'lecture') window.history.back();
            else setLectureAssistant(null);
          }}
          onLoadClassStudents={handleLoadClassStudents}
        />
      )}

      {exerciseAssistant && (
        <ExerciseModal
          assistant={exerciseAssistant}
          classes={courseClasses.length > 0 ? courseClasses : classes}
          userRole={appUser.activeRole}
          strictQuizTab={assistantSettings.strictQuizTab}
          onClose={() => {
            if (window.history.state?.modal === 'exercise') window.history.back();
            else setExerciseAssistant(null);
          }}
          onLoadClassStudents={handleLoadClassStudents}
        />
      )}

      {readingAssistant && (
        <ReadingMaterialModal
          assistant={readingAssistant}
          userRole={appUser.activeRole}
          onClose={() => {
            if (window.history.state?.modal === 'reading') window.history.back();
            else setReadingAssistant(null);
          }}
          onSaveReading={handleSaveReading}
        />
      )}
    </div>
  );
}
