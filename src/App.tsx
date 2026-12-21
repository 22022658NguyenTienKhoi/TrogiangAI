import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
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

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
      if (!u) {
        setAppUser(null);
        setSelectedCourse(null);
      }
    });
    return () => unsub();
  }, []);

  // Sync user with PostgreSQL once authenticated
  useEffect(() => {
    if (!fbUser) return;
    let active = true;
    setProfileLoading(true);
    setGlobalError(null);
    void authFetch('/api/me')
      .then(async (res) => {
        const data = await res.json();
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
  }, [fbUser]);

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

  const loadCourseGrades = useCallback(async (courseId: number, classId: number) => {
    setGradesLoading(true);
    try {
      const res = await authFetch(`/api/courses/${courseId}/grades?classId=${classId}`);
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
    if (!selectedCourse || courseRoute !== 'grades' || !selectedGradeClassId) {
      if (!selectedGradeClassId) setGrades([]);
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
  };

  const handleLoadClassStudents = useCallback(async (classId: number): Promise<ClassStudent[]> => {
    const res = await authFetch(`/api/classes/${classId}/students`);
    const data = await res.json();
    return Array.isArray(data.students) ? data.students : [];
  }, []);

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

  const handleCreateClass = async (payload: {
    name: string;
    description: string;
    studentCount: number;
  }) => {
    const res = await authFetch('/api/classes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Không thể tạo lớp học mới.');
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

  const handleSaveGrades = async (
    updates: Array<{ id: number; selfStudyScore: number; quizAvgScore: number }>,
  ) => {
    if (!selectedCourse || !selectedGradeClassId) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/grades`, {
      method: 'PATCH',
      body: JSON.stringify({ updates }),
    });
    if (res.ok) {
      await loadCourseGrades(selectedCourse.id, selectedGradeClassId);
    }
  };

  const handleExportGradesCsv = async (classId: number) => {
    if (!selectedCourse) return;
    const res = await authFetch(
      `/api/courses/${selectedCourse.id}/grades/export?classId=${classId}`,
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

  const handleUploadMaterial = async (payload: {
    kind: 'source' | 'ai';
    title: string;
    description: string;
    fileName: string;
    fileSizeLabel: string;
    autoSyncAssistant: boolean;
  }) => {
    if (!selectedCourse) return;
    const res = await authFetch(`/api/courses/${selectedCourse.id}/materials`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await loadCourseMaterials(selectedCourse.id, payload.kind);
      if (payload.kind === 'ai' || payload.autoSyncAssistant) {
        await loadCourseOverview(selectedCourse.id);
      }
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
      throw new Error(data.error || 'Không thể đồng bộ học liệu sang Trợ giảng.');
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
      throw new Error(data.error || 'Không thể đồng bộ Học liệu gốc và Trợ giảng.');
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

  // Loading auth state
  if (!authReady || (fbUser && profileLoading && !appUser)) {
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

  if (!fbUser || !appUser) {
    return <LoginScreen />;
  }

  const usesCircuitBackdrop =
    (!selectedCourse && (globalRoute === 'courses' || globalRoute === 'classes')) ||
    (selectedCourse !== null &&
      (courseRoute === 'assistants' || courseRoute === 'materials-ai'));

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F8FAFC]">
      <Sidebar
        user={appUser}
        selectedCourse={selectedCourse}
        globalRoute={globalRoute}
        courseRoute={courseRoute}
        onSelectGlobalRoute={(route) => {
          setSelectedCourse(null);
          setGlobalRoute(route);
        }}
        onSelectCourseRoute={(route) => setCourseRoute(route)}
        onBackToCourses={() => {
          setSelectedCourse(null);
          setGlobalRoute('courses');
        }}
        onSwitchRole={handleSwitchRole}
        onLogout={logOut}
      />

      <main
        className={`relative flex-1 overflow-hidden ${
          usesCircuitBackdrop ? 'circuit-canvas' : 'bg-[#F8FAFC]'
        }`}
      >
        {usesCircuitBackdrop && <CircuitSvgOverlay />}

        {globalError && (
          <div className="relative z-20 mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {globalError}
          </div>
        )}

        <div className="relative z-10 h-full w-full">
          {!selectedCourse ? (
            <>
              {globalRoute === 'courses' && (
                <CoursesCatalogView
                  courses={courses}
                  classes={classes}
                  loading={coursesLoading}
                  userRole={appUser.activeRole}
                  onOpenCourse={handleOpenCourse}
                  onCreateCourse={handleCreateCourse}
                />
              )}
              {globalRoute === 'classes' && (
                <ClassesDirectoryView
                  classes={classes}
                  loading={classesLoading}
                  userRole={appUser.activeRole}
                  onLoadClassStudents={handleLoadClassStudents}
                  onCreateClass={handleCreateClass}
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
                  onOpenLecture={(a) => setLectureAssistant(a)}
                  onOpenExercise={(a) => setExerciseAssistant(a)}
                  onOpenReading={(a) => setReadingAssistant(a)}
                  onRenameAssistant={handleRenameAssistant}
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
          onClose={() => setLectureAssistant(null)}
          onLoadClassStudents={handleLoadClassStudents}
        />
      )}

      {exerciseAssistant && (
        <ExerciseModal
          assistant={exerciseAssistant}
          classes={courseClasses.length > 0 ? courseClasses : classes}
          userRole={appUser.activeRole}
          onClose={() => setExerciseAssistant(null)}
          onLoadClassStudents={handleLoadClassStudents}
        />
      )}

      {readingAssistant && (
        <ReadingMaterialModal
          assistant={readingAssistant}
          userRole={appUser.activeRole}
          onClose={() => setReadingAssistant(null)}
          onSaveReading={handleSaveReading}
        />
      )}
    </div>
  );
}
