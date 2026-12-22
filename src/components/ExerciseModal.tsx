import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  FileSpreadsheet,
  Info,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  buildQuizTemplateCsv,
  buildQuizTemplateJson,
  parseQuizImportContent,
  type ParsedQuizDraft,
} from '../lib/quiz-import.ts';
import {
  type AssistantItemSummary,
  type ClassItem,
  type ClassStudent,
  type ColdCallStat,
  type LectureSlideItem,
  type QuizQuestion,
  type StudentAttemptSummary,
  type UserRole,
} from '../types/lms.ts';

interface ExerciseModalProps {
  assistant: AssistantItemSummary;
  classes: ClassItem[];
  userRole: UserRole;
  strictQuizTab?: boolean;
  onClose: () => void;
  onLoadClassStudents: (classId: number) => Promise<ClassStudent[]>;
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function ExerciseModal({
  assistant,
  classes,
  userRole,
  strictQuizTab = true,
  onClose,
  onLoadClassStudents,
}: ExerciseModalProps) {
  const [mainTab, setMainTab] = useState<'quiz' | 'cold-call' | 'questions'>('quiz');

  // Lobby state
  const [studentsSummary, setStudentsSummary] = useState<StudentAttemptSummary[]>([]);
  const [loadingLobby, setLoadingLobby] = useState(true);
  const [studentSearch, setStudentSearch] = useState('');
  const [historyStudent, setHistoryStudent] = useState<StudentAttemptSummary | null>(null);

  // Active Quiz Runner state
  const [quizPhase, setQuizPhase] = useState<'lobby' | 'running' | 'result' | 'aborted'>('lobby');
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [timeLeftSec, setTimeLeftSec] = useState(3600);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [showUnansweredPopover, setShowUnansweredPopover] = useState(false);
  const [quizResult, setQuizResult] = useState<{
    score: number;
    correctCount: number;
    totalQuestions: number;
    review: Array<{
      questionId: number;
      stem: string;
      selectedOption: string | null;
      correctOption: string;
      isCorrect: boolean;
      explanation: string;
    }>;
  } | null>(null);

  // Tab 2: Gọi trả lời
  const [callSubTab, setCallSubTab] = useState<'call' | 'stats'>('call');
  const [callClassId, setCallClassId] = useState<number>(classes[0]?.id ?? 0);
  const [callStudents, setCallStudents] = useState<ClassStudent[]>([]);
  const [callQuestions, setCallQuestions] = useState<QuizQuestion[]>([]);
  const [selectedSet, setSelectedSet] = useState('all');
  const [selectedCallQId, setSelectedCallQId] = useState<number | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<string>('all');
  const [callTimerSec, setCallTimerSec] = useState(20);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [callCountdown, setCallCountdown] = useState<number | null>(null);
  const [callStats, setCallStats] = useState<ColdCallStat[]>([]);
  const [assigningCall, setAssigningCall] = useState(false);
  const [lastCallSessionId, setLastCallSessionId] = useState<number | null>(null);
  const [lastCallResult, setLastCallResult] = useState<{
    correctOption: string;
    explanation: string;
    totalResponded: number;
    correctResponded: number;
    optionCounts: Record<'A' | 'B' | 'C' | 'D', number>;
  } | null>(null);

  const isInstructor = userRole === 'instructor' || userRole === 'admin';

  // Tab 3: Ngân hàng câu hỏi (CRUD)
  const [bankSearch, setBankSearch] = useState('');
  const [bankSetFilter, setBankSetFilter] = useState('all');
  const [slidesList, setSlidesList] = useState<LectureSlideItem[]>([]);
  const [qModalOpen, setQModalOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<QuizQuestion | null>(null);
  const [qStem, setQStem] = useState('');
  const [qSetTitle, setQSetTitle] = useState('Bộ đề tiêu chuẩn');
  const [qSlideId, setQSlideId] = useState<string>('');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qCorrect, setQCorrect] = useState<'A' | 'B' | 'C' | 'D'>('A');
  const [qExplanation, setQExplanation] = useState('');
  const [savingQ, setSavingQ] = useState(false);
  const [qError, setQError] = useState<string | null>(null);
  const [deletingQ, setDeletingQ] = useState<QuizQuestion | null>(null);
  const [deletingQBusy, setDeletingQBusy] = useState(false);
  const [bankNotice, setBankNotice] = useState<string | null>(null);

  // AI Question Generator Modal (from lecture slides/materials)
  const [aiGenOpen, setAiGenOpen] = useState(false);
  const [aiGenCountInput, setAiGenCountInput] = useState('5');
  const [aiGenDifficulty, setAiGenDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [aiGenSlideId, setAiGenSlideId] = useState('');
  const [aiGenSetTitle, setAiGenSetTitle] = useState(`Bộ đề AI - ${assistant.title}`);
  const [aiGenFocus, setAiGenFocus] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiDrafts, setAiDrafts] = useState<Array<ParsedQuizDraft & { selected: boolean }>>([]);

  // Import Questions from File Modal (CSV/JSON with template guide)
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importDrafts, setImportDrafts] = useState<Array<ParsedQuizDraft & { selected: boolean }>>(
    [],
  );
  const [importing, setImporting] = useState(false);
  const [importServerError, setImportServerError] = useState<string | null>(null);

  // Fetch lobby attempts
  const loadLobby = async () => {
    setLoadingLobby(true);
    try {
      const res = await authFetch(`/api/assistants/${assistant.id}/attempts`);
      const data = await res.json();
      if (Array.isArray(data.students)) {
        setStudentsSummary(data.students);
      }
    } finally {
      setLoadingLobby(false);
    }
  };

  useEffect(() => {
    void loadLobby();
  }, [assistant.id]);

  // Fetch questions & stats for Gọi trả lời & Ngân hàng câu hỏi tabs
  useEffect(() => {
    if (mainTab !== 'cold-call' && mainTab !== 'questions') return;
    void authFetch(`/api/assistants/${assistant.id}/questions`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.questions)) {
          setCallQuestions(d.questions);
          if (d.questions[0] && !selectedCallQId) {
            setSelectedCallQId(d.questions[0].id);
          }
        }
      });

    if (mainTab === 'cold-call') {
      void authFetch(`/api/assistants/${assistant.id}/cold-call`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.sessions)) setCallStats(d.sessions);
        });
    }

    if (mainTab === 'questions' && slidesList.length === 0) {
      void authFetch(`/api/assistants/${assistant.id}/items`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.items)) setSlidesList(d.items);
        });
    }
  }, [mainTab, assistant.id]);

  useEffect(() => {
    if (mainTab !== 'cold-call' || !callClassId) return;
    void onLoadClassStudents(callClassId).then(setCallStudents);
  }, [mainTab, callClassId, onLoadClassStudents]);

  // Quiz countdown timer
  useEffect(() => {
    if (quizPhase !== 'running') return;
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void handleSubmitQuiz();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [quizPhase]);

  // Tab switch integrity protection (visibilitychange) matching spec Section 4.E & 7.2
  useEffect(() => {
    if (quizPhase !== 'running' || !attemptId || !strictQuizTab) return;
    const handleVisibilityChange = () => {
      if (document.hidden) {
        void authFetch(`/api/attempts/${attemptId}/abort`, { method: 'POST' });
        setQuizPhase('aborted');
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [quizPhase, attemptId, strictQuizTab]);

  // Cold call countdown
  useEffect(() => {
    if (callCountdown === null) return;
    if (callCountdown <= 0) {
      setCallCountdown(null);
      return;
    }
    const id = window.setTimeout(() => {
      setCallCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [callCountdown]);

  const handleStartQuiz = async () => {
    setStartingQuiz(true);
    try {
      const res = await authFetch(`/api/assistants/${assistant.id}/attempts/start`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.questions)) {
        setAttemptId(data.attemptId);
        setQuizQuestions(data.questions);
        setAnswers({});
        setCurrentQIdx(0);
        setTimeLeftSec(data.timeLimitSec || 3600);
        setQuizResult(null);
        setQuizPhase('running');
        setShowSuccessToast(true);
        setTimeout(() => setShowSuccessToast(false), 3000);
      }
    } finally {
      setStartingQuiz(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!attemptId || submittingQuiz) return;
    setSubmittingQuiz(true);
    try {
      const payloadAnswers: Record<string, string> = {};
      for (const [qId, opt] of Object.entries(answers)) {
        payloadAnswers[String(qId)] = opt;
      }
      const res = await authFetch(`/api/attempts/${attemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers: payloadAnswers }),
      });
      const data = await res.json();
      if (res.ok) {
        setQuizResult({
          score: data.attempt.score,
          correctCount: data.attempt.correctCount,
          totalQuestions: data.attempt.totalQuestions,
          review: data.review,
        });
        setQuizPhase('result');
        void loadLobby();
      }
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleAssignCallQuestion = async () => {
    const q = callQuestions.find((item) => item.id === selectedCallQId);
    if (!q) return;
    setAssigningCall(true);
    setLastCallResult(null);
    const chosenStudent =
      selectedTarget === 'all'
        ? null
        : callStudents.find((s) => String(s.userId) === selectedTarget) ?? null;

    try {
      const res = await authFetch('/api/cold-call/assign', {
        method: 'POST',
        body: JSON.stringify({
          assistantId: assistant.id,
          classId: callClassId,
          questionId: q.id,
          targetUserId: chosenStudent?.userId ?? null,
          targetLabel: chosenStudent ? chosenStudent.fullName : 'Cả lớp',
          durationSec: callTimerSec,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setCallCountdown(callTimerSec);
        setLastCallSessionId(data.session.id);
        setLastCallResult({
          correctOption: data.correctOption,
          explanation: data.explanation,
          totalResponded: data.session.totalResponded,
          correctResponded: data.session.correctResponded,
          optionCounts: data.session.optionCounts,
        });
        // Refresh stats
        const statsRes = await authFetch(`/api/assistants/${assistant.id}/cold-call`);
        const statsData = await statsRes.json();
        if (Array.isArray(statsData.sessions)) setCallStats(statsData.sessions);
      }
    } finally {
      setAssigningCall(false);
    }
  };

  const handleRecordCallOption = async (optKey: 'A' | 'B' | 'C' | 'D') => {
    if (!lastCallSessionId || !isInstructor) return;
    const res = await authFetch(`/api/cold-call/${lastCallSessionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ recordedOption: optKey }),
    });
    const data = await res.json();
    if (res.ok && data.session && lastCallResult) {
      setLastCallResult({
        ...lastCallResult,
        totalResponded: data.session.totalResponded,
        correctResponded: data.session.correctResponded,
        optionCounts: data.session.optionCounts,
      });
      setCallStats((prev) =>
        prev.map((s) =>
          s.id === data.session.id
            ? {
                ...s,
                totalResponded: data.session.totalResponded,
                correctResponded: data.session.correctResponded,
                optionCounts: data.session.optionCounts,
              }
            : s,
        ),
      );
    }
  };

  const filteredLobbyStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return studentsSummary.filter(
      (s) =>
        !q || s.studentName.toLowerCase().includes(q) || s.email.toLowerCase().includes(q),
    );
  }, [studentsSummary, studentSearch]);

  const answeredCount = Object.keys(answers).length;
  const unansweredList = useMemo(
    () => quizQuestions.map((q, idx) => ({ q, idx })).filter(({ q }) => !answers[q.id]),
    [quizQuestions, answers],
  );
  const currentQ = quizQuestions[currentQIdx] ?? null;

  const questionSets = useMemo(() => {
    const set = new Set(callQuestions.map((q) => q.questionSetTitle || 'Bộ đề tiêu chuẩn'));
    return Array.from(set);
  }, [callQuestions]);

  const filteredCallQuestions = useMemo(() => {
    if (selectedSet === 'all') return callQuestions;
    return callQuestions.filter(
      (q) => (q.questionSetTitle || 'Bộ đề tiêu chuẩn') === selectedSet,
    );
  }, [callQuestions, selectedSet]);

  const filteredBankQuestions = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    return callQuestions.filter((item) => {
      const setName = item.questionSetTitle || 'Bộ đề tiêu chuẩn';
      if (bankSetFilter !== 'all' && setName !== bankSetFilter) return false;
      if (
        q &&
        !item.stem.toLowerCase().includes(q) &&
        !(item.explanation ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [callQuestions, bankSearch, bankSetFilter]);

  const openCreateQuestionModal = () => {
    setEditingQ(null);
    setQStem('');
    setQSetTitle('Bộ đề tiêu chuẩn');
    setQSlideId('');
    setQOptA('');
    setQOptB('');
    setQOptC('');
    setQOptD('');
    setQCorrect('A');
    setQExplanation('');
    setQError(null);
    setQModalOpen(true);
  };

  const openEditQuestionModal = (q: QuizQuestion) => {
    setEditingQ(q);
    setQStem(q.stem);
    setQSetTitle(q.questionSetTitle || 'Bộ đề tiêu chuẩn');
    setQSlideId(q.assistantItemId ? String(q.assistantItemId) : '');
    setQOptA(q.options.find((o) => o.key === 'A')?.text ?? '');
    setQOptB(q.options.find((o) => o.key === 'B')?.text ?? '');
    setQOptC(q.options.find((o) => o.key === 'C')?.text ?? '');
    setQOptD(q.options.find((o) => o.key === 'D')?.text ?? '');
    setQCorrect((q.correctOption as 'A' | 'B' | 'C' | 'D') || 'A');
    setQExplanation(q.explanation ?? '');
    setQError(null);
    setQModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setQError(null);
    if (!qStem.trim() || !qOptA.trim() || !qOptB.trim() || !qOptC.trim() || !qOptD.trim()) {
      setQError('Vui lòng nhập nội dung câu hỏi và đầy đủ 4 đáp án A, B, C, D.');
      return;
    }
    setSavingQ(true);
    try {
      const payload = {
        assistantItemId: qSlideId ? Number(qSlideId) : null,
        questionSetTitle: qSetTitle.trim() || 'Bộ đề tiêu chuẩn',
        stem: qStem.trim(),
        options: [
          { key: 'A', text: qOptA.trim() },
          { key: 'B', text: qOptB.trim() },
          { key: 'C', text: qOptC.trim() },
          { key: 'D', text: qOptD.trim() },
        ],
        correctOption: qCorrect,
        explanation: qExplanation.trim() || 'Đáp án đúng theo nội dung bài giảng.',
      };
      if (editingQ) {
        const res = await authFetch(`/api/questions/${editingQ.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Không thể cập nhật câu hỏi.');
        setCallQuestions((prev) =>
          prev.map((item) => (item.id === editingQ.id ? data.question : item)),
        );
      } else {
        const res = await authFetch(`/api/assistants/${assistant.id}/questions`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Không thể thêm câu hỏi.');
        setCallQuestions((prev) => [...prev, data.question]);
      }
      setQModalOpen(false);
    } catch (err: unknown) {
      setQError(err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.');
    } finally {
      setSavingQ(false);
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!deletingQ) return;
    setDeletingQBusy(true);
    try {
      const res = await authFetch(`/api/questions/${deletingQ.id}`, { method: 'DELETE' });
      if (res.ok) {
        setCallQuestions((prev) => prev.filter((item) => item.id !== deletingQ.id));
        if (selectedCallQId === deletingQ.id) setSelectedCallQId(null);
        setDeletingQ(null);
      }
    } finally {
      setDeletingQBusy(false);
    }
  };

  const openAiGenModal = () => {
    setAiGenError(null);
    setAiDrafts([]);
    setAiGenSetTitle(`Bộ đề AI - ${assistant.title}`);
    setAiGenSlideId('');
    setAiGenFocus('');
    setAiGenOpen(true);
  };

  const handleGenerateAiQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiGenError(null);
    const parsedCount = Math.min(30, Math.max(1, Math.round(Number(aiGenCountInput) || 5)));
    setAiGenCountInput(String(parsedCount));
    setAiGenerating(true);
    try {
      const res = await authFetch(
        `/api/assistants/${assistant.id}/questions/generate-from-material`,
        {
          method: 'POST',
          body: JSON.stringify({
            count: parsedCount,
            difficulty: aiGenDifficulty,
            questionSetTitle: aiGenSetTitle.trim() || `Bộ đề AI - ${assistant.title}`,
            assistantItemId: aiGenSlideId ? Number(aiGenSlideId) : null,
            focusNote: aiGenFocus.trim() || undefined,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tạo câu hỏi từ tài liệu bài giảng.');
      }
      const list = Array.isArray(data.questions) ? (data.questions as ParsedQuizDraft[]) : [];
      setAiDrafts(list.map((q) => ({ ...q, selected: true })));
    } catch (err: unknown) {
      setAiGenError(err instanceof Error ? err.message : 'Lỗi kết nối AI tạo câu hỏi.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleDownloadTemplate = (format: 'csv' | 'json') => {
    const content = format === 'csv' ? buildQuizTemplateCsv() : buildQuizTemplateJson();
    const mime =
      format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json;charset=utf-8;';
    const fileName =
      format === 'csv' ? 'mau-cau-hoi-trac-nghiem.csv' : 'mau-cau-hoi-trac-nghiem.json';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const openImportModal = () => {
    setImportFileName('');
    setImportErrors([]);
    setImportDrafts([]);
    setImportServerError(null);
    setImportOpen(true);
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportServerError(null);
    setImportFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseQuizImportContent(text, file.name, `Bộ đề ${assistant.title}`);
      setImportErrors(parsed.errors);
      setImportDrafts(parsed.questions.map((q) => ({ ...q, selected: true })));
    } catch {
      setImportErrors(['Không thể đọc nội dung tệp đã chọn.']);
      setImportDrafts([]);
    }
  };

  const handleBatchSaveQuestions = async (
    drafts: Array<ParsedQuizDraft & { selected: boolean }>,
    mode: 'ai' | 'import',
  ) => {
    const selected = drafts.filter((d) => d.selected);
    if (selected.length === 0) return;

    if (mode === 'ai') {
      setAiSaving(true);
      setAiGenError(null);
    } else {
      setImporting(true);
      setImportServerError(null);
    }

    try {
      const res = await authFetch(`/api/assistants/${assistant.id}/questions/import`, {
        method: 'POST',
        body: JSON.stringify({
          questions: selected.map(({ selected: _s, ...rest }) => rest),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể lưu danh sách câu hỏi.');
      }
      if (Array.isArray(data.questions)) {
        setCallQuestions((prev) => [...prev, ...data.questions]);
      }
      if (mode === 'ai') {
        setAiGenOpen(false);
        setBankNotice(`AI đã tạo và lưu ${data.importedCount ?? selected.length} câu hỏi từ tài liệu.`);
      } else {
        setImportOpen(false);
        setBankNotice(`Đã nhập ${data.importedCount ?? selected.length} câu hỏi từ tệp ${importFileName}.`);
      }
      setTimeout(() => setBankNotice(null), 5000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.';
      if (mode === 'ai') setAiGenError(msg);
      else setImportServerError(msg);
    } finally {
      if (mode === 'ai') setAiSaving(false);
      else setImporting(false);
    }
  };

  const handleDeleteColdCallStat = async (sessionId: number) => {
    const res = await authFetch(`/api/cold-call/${sessionId}`, { method: 'DELETE' });
    if (res.ok) {
      setCallStats((prev) => prev.filter((s) => s.id !== sessionId));
    }
  };

  const activeCallQ = callQuestions.find((q) => q.id === selectedCallQId) ?? null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      {/* Top success toast matching video 04:08 */}
      {showSuccessToast && (
        <div className="fixed left-1/2 top-4 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-5 py-3 text-sm font-semibold text-emerald-700 shadow-xl">
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          <span>Tạo câu hỏi thành công</span>
        </div>
      )}

      {/* Modal Top Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <Edit3 className="h-5 w-5 text-purple-600" />
          <h2 className="text-base font-bold text-slate-900">Bài tập AI - {assistant.title}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Đóng bài tập AI"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Tabs (hidden during active quiz runner to prevent accidental exits) */}
      {quizPhase === 'lobby' && (
        <div className="flex items-center gap-6 border-b border-slate-200 px-6">
          <button
            type="button"
            onClick={() => setMainTab('quiz')}
            className={`border-b-2 py-3 text-sm font-semibold transition-colors ${
              mainTab === 'quiz'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Bài tập AI
          </button>
          <button
            type="button"
            onClick={() => setMainTab('cold-call')}
            className={`border-b-2 py-3 text-sm font-semibold transition-colors ${
              mainTab === 'cold-call'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Gọi trả lời
          </button>
          {isInstructor && (
            <button
              type="button"
              onClick={() => setMainTab('questions')}
              className={`border-b-2 py-3 text-sm font-semibold transition-colors ${
                mainTab === 'questions'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Ngân hàng câu hỏi
            </button>
          )}
        </div>
      )}

      {/* =================================================
          TAB 1: BÀI TẬP AI (LOBBY / ACTIVE RUNNER / RESULT)
         ================================================= */}
      {mainTab === 'quiz' && quizPhase === 'lobby' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-6xl">
            <div className="flex justify-center py-6">
              <button
                type="button"
                disabled={startingQuiz}
                onClick={() => void handleStartQuiz()}
                className="inline-flex items-center gap-2.5 rounded-full bg-[#2563EB] px-8 py-3.5 text-sm font-bold text-white shadow-md transition-all hover:bg-blue-700 disabled:opacity-60"
              >
                {startingQuiz ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang tạo câu hỏi...</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Làm bài tập</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
                <h3 className="text-sm font-bold text-slate-900">Sinh viên đã làm bài</h3>
                <div className="relative w-full max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Nhập tên sinh viên..."
                    className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">Tên sinh viên</th>
                      <th className="px-5 py-3">Email</th>
                      <th className="px-5 py-3">Lớp</th>
                      <th className="px-5 py-3 text-center">Số lần làm</th>
                      <th className="px-5 py-3 text-center">Điểm cao nhất</th>
                      <th className="px-5 py-3 text-center">Làm lần cuối</th>
                      <th className="px-5 py-3 text-center">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingLobby ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                          Đang tải danh sách...
                        </td>
                      </tr>
                    ) : filteredLobbyStudents.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                          Chưa có sinh viên nào hoàn thành bài tập này.
                        </td>
                      </tr>
                    ) : (
                      filteredLobbyStudents.map((st) => (
                        <tr key={st.userId} className="hover:bg-slate-50">
                          <td className="px-5 py-3.5 font-medium text-slate-900">
                            {st.studentName}
                          </td>
                          <td className="px-5 py-3.5 text-slate-600">{st.email}</td>
                          <td className="px-5 py-3.5 text-slate-600">{st.className}</td>
                          <td className="px-5 py-3.5 text-center font-mono tabular-nums">
                            {st.attemptCount}
                          </td>
                          <td className="px-5 py-3.5 text-center font-mono font-bold text-blue-600 tabular-nums">
                            {st.highestScore}
                          </td>
                          <td className="px-5 py-3.5 text-center font-mono text-xs text-slate-600 tabular-nums">
                            {new Date(st.lastAttemptAt).toLocaleDateString('vi-VN')}
                          </td>
                          <td className="px-5 py-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => setHistoryStudent(st)}
                              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              Xem lịch sử
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE QUIZ RUNNER matching video 04:08 - 04:26 */}
      {mainTab === 'quiz' && quizPhase === 'running' && currentQ && (
        <div className="flex flex-1 flex-col overflow-hidden bg-slate-50/40">
          <div className="flex flex-col items-center border-b border-slate-100 bg-white px-6 py-4">
            <div className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-1.5 font-mono text-sm font-bold text-blue-700 tabular-nums">
              <Clock className="h-4 w-4" />
              <span>Thời gian còn lại: {formatClock(timeLeftSec)}</span>
            </div>

            {/* Progress bar */}
            <div className="mt-4 w-full max-w-5xl">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <button
                  type="button"
                  onClick={() => setShowUnansweredPopover((prev) => !prev)}
                  className="font-medium text-blue-600 hover:underline"
                >
                  Xem câu chưa làm ({unansweredList.length})
                </button>
                <span className="font-mono font-semibold tabular-nums">
                  {answeredCount}/{quizQuestions.length} câu
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all"
                  style={{
                    width: `${(answeredCount / Math.max(1, quizQuestions.length)) * 100}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Question body + right jump helper */}
          <div className="flex-1 overflow-y-auto px-6 py-6">
            <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 lg:grid-cols-[1fr_260px]">
              <div className="space-y-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-base font-bold text-slate-900">Câu {currentQIdx + 1}</span>
                  <span className="text-xs font-medium text-slate-500">Trắc nghiệm</span>
                  <span className="text-slate-300">·</span>
                  <h3 className="text-base font-semibold leading-snug text-slate-900">
                    {currentQ.stem}
                  </h3>
                </div>

                <div className="space-y-3">
                  {currentQ.options.map((opt) => {
                    const selected = answers[currentQ.id] === opt.key;
                    return (
                      <label
                        key={opt.key}
                        className={`flex cursor-pointer items-center gap-3.5 rounded-xl border px-4 py-3.5 text-sm transition-colors ${
                          selected
                            ? 'border-blue-500 bg-blue-50/70 text-slate-900 font-medium'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${currentQ.id}`}
                          checked={selected}
                          onChange={() =>
                            setAnswers((prev) => ({ ...prev, [currentQ.id]: opt.key }))
                          }
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500"
                        />
                        <span>
                          <strong className="font-semibold">{opt.key}. </strong>
                          {opt.text}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Red integrity warning banner matching video 04:08 */}
                {strictQuizTab && (
                  <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-2.5 text-xs font-medium text-red-700">
                    * Lưu ý: Chuyển hoặc đóng tab sẽ mất tiến trình làm bài hiện tại.
                  </div>
                )}
              </div>

              {/* Right-side instructions & quick jump panel */}
              <div className="space-y-4">
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 text-xs text-blue-900">
                  <div className="flex items-center gap-1.5 font-bold text-blue-700">
                    <Info className="h-4 w-4" />
                    <span>Hướng dẫn</span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 leading-relaxed text-blue-800">
                    <li>Nhấn vào số câu hỏi bên dưới để chuyển nhanh.</li>
                    <li>Hệ thống tự động lưu lựa chọn tạm thời trong phiên làm bài.</li>
                    <li>Không chuyển sang tab khác khi đang làm bài.</li>
                  </ul>
                </div>

                {(showUnansweredPopover || true) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs font-bold text-slate-800">
                      Câu hỏi chưa làm ({unansweredList.length})
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {quizQuestions.map((q, idx) => {
                        const isDone = Boolean(answers[q.id]);
                        const isCurrent = idx === currentQIdx;
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => setCurrentQIdx(idx)}
                            className={`h-8 w-8 rounded-lg font-mono text-xs font-semibold tabular-nums transition-colors ${
                              isCurrent
                                ? 'bg-blue-600 text-white'
                                : isDone
                                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom pagination & submit bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-3.5">
            <button
              type="button"
              disabled={currentQIdx <= 0}
              onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-sky-100 px-4 text-xs font-semibold text-sky-800 hover:bg-sky-200 disabled:opacity-45"
            >
              <ChevronLeft className="h-4 w-4" /> Câu trước
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submittingQuiz}
                onClick={() => void handleSubmitQuiz()}
                className="h-9 rounded-lg bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submittingQuiz ? 'Đang chấm điểm...' : `Nộp bài (${answeredCount}/${quizQuestions.length})`}
              </button>
              <button
                type="button"
                disabled={currentQIdx >= quizQuestions.length - 1}
                onClick={() => setCurrentQIdx((i) => Math.min(quizQuestions.length - 1, i + 1))}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#0EA5E9] px-4 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-45"
              >
                Câu tiếp <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ABORTED ON TAB SWITCH */}
      {mainTab === 'quiz' && quizPhase === 'aborted' && (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <AlertTriangle className="h-12 w-12 text-red-500" />
          <h3 className="mt-4 text-xl font-bold text-slate-900">
            Phiên làm bài đã bị hủy do rời khỏi tab
          </h3>
          <p className="mt-2 max-w-md text-sm text-slate-600">
            Hệ thống phát hiện bạn vừa chuyển tab hoặc ẩn cửa sổ trình duyệt trong khi đang làm bài
            kiểm tra. Vui lòng bắt đầu lượt làm bài mới.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => setQuizPhase('lobby')}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Về danh sách bài tập
            </button>
            <button
              type="button"
              onClick={() => void handleStartQuiz()}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Làm lại bài tập
            </button>
          </div>
        </div>
      )}

      {/* QUIZ RESULT & EXPLANATION REVIEW */}
      {mainTab === 'quiz' && quizPhase === 'result' && quizResult && (
        <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6">
              <div>
                <div className="text-xs font-semibold text-slate-500">Kết quả bài tập AI</div>
                <div className="mt-1 font-mono text-3xl font-bold text-blue-700 tabular-nums">
                  {quizResult.score} / 10 điểm
                </div>
                <div className="mt-1 text-sm text-slate-600 tabular-nums">
                  Trả lời đúng {quizResult.correctCount} / {quizResult.totalQuestions} câu hỏi
                </div>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setQuizPhase('lobby')}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Quay lại danh sách
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartQuiz()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  Làm lượt mới
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {quizResult.review.map((r, idx) => (
                <div
                  key={r.questionId}
                  className={`rounded-xl border bg-white p-4 ${
                    r.isCorrect ? 'border-emerald-200' : 'border-red-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-semibold text-slate-900">
                      Câu {idx + 1}: {r.stem}
                    </div>
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 text-xs font-bold ${
                        r.isCorrect
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {r.isCorrect ? 'Đúng' : 'Sai'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
                    <span>
                      Bạn chọn: <strong>{r.selectedOption || 'Chưa chọn'}</strong>
                    </span>
                    <span>
                      Đáp án đúng: <strong className="text-emerald-700">{r.correctOption}</strong>
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">{r.explanation}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================
          TAB 2: GỌI TRẢ LỜI & THỐNG KÊ TRẢ LỜI (video 04:03)
         ================================================= */}
      {mainTab === 'cold-call' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center gap-6 border-b border-slate-100 px-6">
            <button
              type="button"
              onClick={() => setCallSubTab('call')}
              className={`border-b-2 py-2.5 text-xs font-bold transition-colors ${
                callSubTab === 'call'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Gọi trả lời
            </button>
            <button
              type="button"
              onClick={() => setCallSubTab('stats')}
              className={`border-b-2 py-2.5 text-xs font-bold transition-colors ${
                callSubTab === 'stats'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Thống kê trả lời ({callStats.length})
            </button>
          </div>

          {callSubTab === 'call' ? (
            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[320px_1fr]">
              {/* Left control sidebar matching video 04:03 */}
              <div className="space-y-4 overflow-y-auto border-r border-slate-200 bg-slate-50/50 p-5">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Chọn lớp
                  </label>
                  <select
                    value={callClassId}
                    onChange={(e) => {
                      setCallClassId(Number(e.target.value));
                      setSelectedTarget('all');
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Chọn bộ đề
                  </label>
                  <select
                    value={selectedSet}
                    onChange={(e) => setSelectedSet(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="all">Tất cả bộ đề</option>
                    {questionSets.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Chọn câu hỏi
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedCallQId ?? ''}
                      onChange={(e) => {
                        setSelectedCallQId(e.target.value ? Number(e.target.value) : null);
                        setLastCallResult(null);
                      }}
                      className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
                    >
                      <option value="">Chọn câu hỏi...</option>
                      {filteredCallQuestions.map((q, idx) => (
                        <option key={q.id} value={q.id}>
                          Câu {idx + 1}: {q.stem.slice(0, 42)}...
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (filteredCallQuestions.length === 0) return;
                        const rnd =
                          filteredCallQuestions[
                            Math.floor(Math.random() * filteredCallQuestions.length)
                          ];
                        setSelectedCallQId(rnd.id);
                        setLastCallResult(null);
                      }}
                      title="Chọn ngẫu nhiên câu hỏi"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Đối tượng gọi trả lời
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={selectedTarget}
                      onChange={(e) => setSelectedTarget(e.target.value)}
                      className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
                    >
                      <option value="all">Cả lớp</option>
                      {callStudents.map((st) => (
                        <option key={st.userId} value={String(st.userId)}>
                          {st.fullName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (callStudents.length === 0) return;
                        const rnd = callStudents[Math.floor(Math.random() * callStudents.length)];
                        setSelectedTarget(String(rnd.userId));
                      }}
                      title="Chọn ngẫu nhiên sinh viên"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Timer + Sound + Settings */}
                <div className="flex items-center gap-2">
                  <div className="flex h-10 flex-1 items-center justify-between rounded-lg border border-slate-300 bg-white px-3 text-xs">
                    <span className="text-slate-500">Thời gian:</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={callTimerSec}
                        onChange={(e) => setCallTimerSec(Number(e.target.value) || 20)}
                        className="w-10 text-right font-mono font-bold text-slate-800 focus:outline-none"
                      />
                      <span className="text-slate-500">s</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((p) => !p)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                    title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-4 w-4" />
                    ) : (
                      <VolumeX className="h-4 w-4" />
                    )}
                  </button>
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
                    <Settings className="h-4 w-4" />
                  </span>
                </div>

                {isInstructor && (
                  <button
                    type="button"
                    disabled={!activeCallQ || !callClassId || assigningCall}
                    onClick={() => void handleAssignCallQuestion()}
                    className="h-10 w-full rounded-lg bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {assigningCall ? 'Đang gửi câu hỏi...' : 'Giao bài gọi trả lời'}
                  </button>
                )}
              </div>

              {/* Right stage */}
              <div className="flex flex-1 flex-col overflow-y-auto p-6">
                {!activeCallQ ? (
                  <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
                    Chọn bộ đề và câu hỏi để gọi sinh viên trả lời
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-3xl space-y-5">
                    <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-6">
                      <p className="text-lg font-bold text-slate-900">{activeCallQ.stem}</p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {activeCallQ.options.map((opt) => {
                        const isCorrect = lastCallResult?.correctOption === opt.key;
                        const cnt = lastCallResult?.optionCounts[opt.key] ?? null;
                        return (
                          <div
                            key={opt.key}
                            className={`rounded-xl border p-4 ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-50'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 text-sm text-slate-800">
                              <span>
                                <strong className="text-blue-600">{opt.key}. </strong>
                                {opt.text}
                              </span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {cnt !== null && (
                                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold tabular-nums">
                                    {cnt}
                                  </span>
                                )}
                                {lastCallSessionId && isInstructor && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRecordCallOption(opt.key)}
                                    className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-600 hover:text-white"
                                    title={`Ghi nhận +1 lượt chọn đáp án ${opt.key}`}
                                  >
                                    +1
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {callCountdown !== null && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm font-bold text-amber-800 tabular-nums">
                        Thời gian trả lời còn lại: {callCountdown}s
                      </div>
                    )}

                    {lastCallResult && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                        <div className="font-bold">
                          Đáp án đúng: {lastCallResult.correctOption} ·{' '}
                          {lastCallResult.correctResponded}/{lastCallResult.totalResponded} sinh
                          viên trả lời đúng
                        </div>
                        <p className="mt-1 text-xs text-emerald-800">
                          {lastCallResult.explanation}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Sub-tab: Thống kê trả lời */
            <div className="flex-1 overflow-y-auto p-6">
              {callStats.length === 0 ? (
                <div className="py-16 text-center text-sm text-slate-400">
                  Chưa có phiên gọi trả lời nào được ghi nhận.
                </div>
              ) : (
                <div className="mx-auto max-w-5xl space-y-4">
                  {callStats.map((stat) => {
                    const rate = Math.round(
                      (stat.correctResponded / Math.max(1, stat.totalResponded)) * 100,
                    );
                    return (
                      <div
                        key={stat.id}
                        className="rounded-xl border border-slate-200 bg-white p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span>
                            Lớp: <strong className="text-slate-800">{stat.className}</strong> · Đối
                            tượng: <strong className="text-slate-800">{stat.targetLabel}</strong>
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular-nums">
                              {new Date(stat.createdAt).toLocaleString('vi-VN')}
                            </span>
                            {isInstructor && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteColdCallStat(stat.id)}
                                className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                title="Xóa bản ghi thống kê"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="mt-2 text-sm font-bold text-slate-900">{stat.questionStem}</p>
                        <div className="mt-3 grid grid-cols-4 gap-2 text-center font-mono text-xs tabular-nums">
                          {(['A', 'B', 'C', 'D'] as const).map((k) => (
                            <div
                              key={k}
                              className={`rounded-lg border py-2 ${
                                stat.correctOption === k
                                  ? 'border-emerald-300 bg-emerald-50 font-bold text-emerald-800'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              {k}: {stat.optionCounts[k] ?? 0}
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 text-xs font-semibold text-emerald-700 tabular-nums">
                          Tỷ lệ trả lời đúng: {stat.correctResponded}/{stat.totalResponded} ({rate}
                          %) · Đáp án đúng: {stat.correctOption}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================
          TAB 3: NGÂN HÀNG CÂU HỎI (THÊM / SỬA / XÓA)
         ================================================= */}
      {mainTab === 'questions' && isInstructor && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-50/40">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Tìm kiếm câu hỏi..."
                  className="h-9 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <select
                value={bankSetFilter}
                onChange={(e) => setBankSetFilter(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
              >
                <option value="all">Tất cả bộ đề ({callQuestions.length})</option>
                {questionSets.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openAiGenModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3.5 text-xs font-semibold text-purple-700 hover:bg-purple-100"
              >
                <Sparkles className="h-4 w-4" />
                <span>Tạo câu hỏi AI</span>
              </button>
              <button
                type="button"
                onClick={openImportModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <Upload className="h-4 w-4" />
                <span>Nhập từ file (Mẫu)</span>
              </button>
              <button
                type="button"
                onClick={openCreateQuestionModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm câu hỏi</span>
              </button>
            </div>
          </div>

          {bankNotice && (
            <div className="mx-6 mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              <span>{bankNotice}</span>
              <button
                type="button"
                onClick={() => setBankNotice(null)}
                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-6">
            {filteredBankQuestions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white py-14 text-center text-sm text-slate-400">
                Chưa có câu hỏi nào phù hợp.
              </div>
            ) : (
              <div className="mx-auto max-w-5xl space-y-3">
                {filteredBankQuestions.map((q, idx) => {
                  const linkedSlide = q.assistantItemId
                    ? slidesList.find((s) => s.id === q.assistantItemId)
                    : null;
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                            <span className="rounded bg-blue-50 px-2 py-0.5 text-blue-700">
                              Câu {idx + 1}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">
                              {q.questionSetTitle || 'Bộ đề tiêu chuẩn'}
                            </span>
                            {linkedSlide && (
                              <span className="rounded bg-emerald-50 px-2 py-0.5 text-emerald-700">
                                Slide {linkedSlide.displayLabel}: {linkedSlide.title}
                              </span>
                            )}
                          </div>
                          <h4 className="mt-2 text-sm font-bold text-slate-900">{q.stem}</h4>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditQuestionModal(q)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingQ(q)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {q.options.map((opt) => (
                          <div
                            key={opt.key}
                            className={`rounded-lg border px-3 py-2 text-xs ${
                              q.correctOption === opt.key
                                ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                                : 'border-slate-200 bg-slate-50/70 text-slate-700'
                            }`}
                          >
                            <strong>{opt.key}.</strong> {opt.text}
                          </div>
                        ))}
                      </div>
                      {q.explanation && (
                        <p className="mt-2.5 text-xs text-slate-500">
                          <strong>Giải thích:</strong> {q.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Question Modal */}
      {qModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleSaveQuestion}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingQ ? 'Chỉnh sửa câu hỏi' : 'Thêm câu hỏi trắc nghiệm mới'}
              </h3>
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              {qError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-700">
                  {qError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Bộ đề</label>
                  <input
                    type="text"
                    value={qSetTitle}
                    onChange={(e) => setQSetTitle(e.target.value)}
                    placeholder="Bộ đề tiêu chuẩn"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Gắn vào Slide (Hỏi trên lớp)
                  </label>
                  <select
                    value={qSlideId}
                    onChange={(e) => setQSlideId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="">Không gắn slide cụ thể</option>
                    {slidesList.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        Slide {s.displayLabel}: {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Nội dung câu hỏi <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={qStem}
                  onChange={(e) => setQStem(e.target.value)}
                  placeholder="Nhập câu hỏi trắc nghiệm..."
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Đáp án A *</label>
                  <input
                    type="text"
                    required
                    value={qOptA}
                    onChange={(e) => setQOptA(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Đáp án B *</label>
                  <input
                    type="text"
                    required
                    value={qOptB}
                    onChange={(e) => setQOptB(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Đáp án C *</label>
                  <input
                    type="text"
                    required
                    value={qOptC}
                    onChange={(e) => setQOptC(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Đáp án D *</label>
                  <input
                    type="text"
                    required
                    value={qOptD}
                    onChange={(e) => setQOptD(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Đáp án đúng</label>
                  <select
                    value={qCorrect}
                    onChange={(e) => setQCorrect(e.target.value as 'A' | 'B' | 'C' | 'D')}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-emerald-700"
                  >
                    <option value="A">Đáp án A</option>
                    <option value="B">Đáp án B</option>
                    <option value="C">Đáp án C</option>
                    <option value="D">Đáp án D</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-slate-700">Giải thích</label>
                  <input
                    type="text"
                    value={qExplanation}
                    onChange={(e) => setQExplanation(e.target.value)}
                    placeholder="Giải thích lý do đáp án đúng..."
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingQ}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {savingQ ? 'Đang lưu...' : editingQ ? 'Lưu thay đổi' : 'Thêm câu hỏi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* AI Generate Questions from Lecture Material Modal */}
      {aiGenOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/55 p-4">
          <form
            onSubmit={handleGenerateAiQuestions}
            className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Tạo câu hỏi trắc nghiệm từ tài liệu bài giảng
                  </h3>
                  <p className="text-xs text-slate-500">
                    AI đọc nội dung {slidesList.length} slide của &ldquo;{assistant.title}&rdquo; để sinh câu hỏi bám sát học liệu.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiGenOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              {aiGenError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 font-medium text-red-700">
                  {aiGenError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Số câu hỏi (1–30)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={aiGenCountInput}
                    onChange={(e) => setAiGenCountInput(e.target.value)}
                    placeholder="Nhập số câu..."
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-purple-500 focus:outline-none"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {[3, 5, 8, 10, 15, 20].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAiGenCountInput(String(preset))}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          aiGenCountInput === String(preset)
                            ? 'bg-purple-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-purple-100 hover:text-purple-700'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Mức độ</label>
                  <select
                    value={aiGenDifficulty}
                    onChange={(e) =>
                      setAiGenDifficulty(e.target.value as 'easy' | 'medium' | 'hard')
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="easy">Cơ bản (Nhận biết)</option>
                    <option value="medium">Trung bình (Thông hiểu)</option>
                    <option value="hard">Nâng cao (Vận dụng)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Phạm vi slide</label>
                  <select
                    value={aiGenSlideId}
                    onChange={(e) => setAiGenSlideId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="">Toàn bộ bài giảng ({slidesList.length} slide)</option>
                    {slidesList.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        Slide {s.displayLabel}: {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Tên bộ đề</label>
                  <input
                    type="text"
                    value={aiGenSetTitle}
                    onChange={(e) => setAiGenSetTitle(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Trọng tâm yêu cầu AI (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={aiGenFocus}
                    onChange={(e) => setAiGenFocus(e.target.value)}
                    placeholder="VD: Tập trung vào kiến trúc mô hình và ưu nhược điểm..."
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
              </div>

              {aiDrafts.length > 0 && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">
                      Xem trước {aiDrafts.filter((d) => d.selected).length}/{aiDrafts.length} câu hỏi AI đã sinh:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAiDrafts((prev) => {
                          const allChecked = prev.every((x) => x.selected);
                          return prev.map((x) => ({ ...x, selected: !allChecked }));
                        })
                      }
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      Chọn / Bỏ chọn tất cả
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {aiDrafts.map((q, idx) => (
                      <label
                        key={idx}
                        className={`block cursor-pointer rounded-xl border p-3.5 transition-colors ${
                          q.selected
                            ? 'border-purple-300 bg-purple-50/40'
                            : 'border-slate-200 bg-slate-50 opacity-60'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={q.selected}
                            onChange={(e) =>
                              setAiDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: e.target.checked } : item,
                                ),
                              )
                            }
                            className="mt-0.5 h-4 w-4 rounded text-purple-600"
                          />
                          <div className="flex-1">
                            <div className="font-bold text-slate-900">
                              Câu {idx + 1}: {q.stem}
                              {q.slideOrder && (
                                <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  Slide {q.slideOrder}
                                </span>
                              )}
                            </div>
                            <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                              {q.options.map((o) => (
                                <div
                                  key={o.key}
                                  className={`rounded border px-2 py-1 ${
                                    q.correctOption === o.key
                                      ? 'border-emerald-300 bg-emerald-50 font-semibold text-emerald-900'
                                      : 'border-slate-200 bg-white text-slate-700'
                                  }`}
                                >
                                  {o.key}. {o.text}
                                </div>
                              ))}
                            </div>
                            {q.explanation && (
                              <p className="mt-1.5 text-[11px] text-slate-500">
                                <strong>Giải thích:</strong> {q.explanation}
                              </p>
                            )}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="submit"
                disabled={aiGenerating || aiSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-700 disabled:opacity-60"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang phân tích tài liệu...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{aiDrafts.length > 0 ? 'Sinh lại bộ khác' : 'Sinh câu hỏi bằng AI'}</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiGenOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>
                {aiDrafts.length > 0 && (
                  <button
                    type="button"
                    disabled={aiSaving || aiDrafts.every((d) => !d.selected)}
                    onClick={() => void handleBatchSaveQuestions(aiDrafts, 'ai')}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {aiSaving
                      ? 'Đang lưu...'
                      : `Lưu ${aiDrafts.filter((d) => d.selected).length} câu vào ngân hàng`}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Import Questions from File Modal + Standard Template */}
      {importOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/55 p-4">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Nhập câu hỏi trắc nghiệm từ file (Quy chuẩn mẫu)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Hỗ trợ tệp CSV chuẩn Excel (UTF-8) hoặc JSON theo đúng mẫu cột bên dưới.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              {/* Template Standard Card */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-blue-900">Quy chuẩn các cột trong file mẫu</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate('csv')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-emerald-700 shadow-2xs ring-1 ring-emerald-200 hover:bg-emerald-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Tải file mẫu Excel (.csv)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate('json')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 font-semibold text-blue-700 shadow-2xs ring-1 ring-blue-200 hover:bg-blue-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Tải file mẫu (.json)</span>
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 overflow-x-auto rounded-lg border border-blue-100 bg-white">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 font-bold text-slate-700">
                      <tr>
                        <th className="px-2.5 py-1.5">Bo_de</th>
                        <th className="px-2.5 py-1.5">Cau_hoi *</th>
                        <th className="px-2.5 py-1.5">Dap_an_A..D *</th>
                        <th className="px-2.5 py-1.5">Dap_an_dung *</th>
                        <th className="px-2.5 py-1.5">Giai_thich</th>
                        <th className="px-2.5 py-1.5">Thu_tu_slide</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-600">
                      <tr className="border-t border-slate-100">
                        <td className="px-2.5 py-1.5">Bộ đề Chương 1</td>
                        <td className="px-2.5 py-1.5">Nội dung câu hỏi...</td>
                        <td className="px-2.5 py-1.5">Đủ 4 cột A, B, C, D</td>
                        <td className="px-2.5 py-1.5 font-mono font-bold text-emerald-700">A / B / C / D</td>
                        <td className="px-2.5 py-1.5">Lý do đáp án đúng</td>
                        <td className="px-2.5 py-1.5 font-mono">1 (tùy chọn)</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Upload input */}
              <div>
                <label className="mb-1.5 block font-semibold text-slate-700">
                  Chọn tệp câu hỏi (.csv hoặc .json)
                </label>
                <input
                  type="file"
                  accept=".csv,.json"
                  onChange={(e) => void handleImportFileSelected(e)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-4 file:py-2 file:text-xs font-semibold file:text-emerald-700 hover:file:bg-emerald-100"
                />
                {importFileName && (
                  <p className="mt-1 text-slate-500">Đã chọn tệp: {importFileName}</p>
                )}
              </div>

              {importServerError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 font-medium text-red-700">
                  {importServerError}
                </div>
              )}

              {importErrors.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <div className="font-bold">Các dòng có lỗi cần kiểm tra ({importErrors.length}):</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {importErrors.slice(0, 8).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {importDrafts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span>
                      Xem trước {importDrafts.filter((d) => d.selected).length}/{importDrafts.length} câu hỏi hợp lệ:
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setImportDrafts((prev) => {
                          const allChecked = prev.every((x) => x.selected);
                          return prev.map((x) => ({ ...x, selected: !allChecked }));
                        })
                      }
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      Chọn / Bỏ chọn tất cả
                    </button>
                  </div>
                  <div className="space-y-2">
                    {importDrafts.map((q, idx) => (
                      <label
                        key={idx}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                      >
                        <input
                          type="checkbox"
                          checked={q.selected}
                          onChange={(e) =>
                            setImportDrafts((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, selected: e.target.checked } : item,
                              ),
                            )
                          }
                          className="mt-0.5 h-4 w-4 rounded text-emerald-600"
                        />
                        <div className="flex-1">
                          <div className="font-bold text-slate-900">
                            {idx + 1}. {q.stem}
                            <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700">
                              {q.questionSetTitle}
                            </span>
                            <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              Đáp án: {q.correctOption}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600">
                            {q.options.map((o) => `${o.key}: ${o.text}`).join(' · ')}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={importing || importDrafts.every((d) => !d.selected)}
                onClick={() => void handleBatchSaveQuestions(importDrafts, 'import')}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {importing
                  ? 'Đang nhập...'
                  : `Nhập ${importDrafts.filter((d) => d.selected).length} câu hỏi`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Question Modal */}
      {deletingQ && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Xóa câu hỏi</h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc muốn xóa câu hỏi &ldquo;{deletingQ.stem}&rdquo;?
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingQBusy}
                onClick={() => setDeletingQ(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingQBusy}
                onClick={() => void handleConfirmDeleteQuestion()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingQBusy ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attempt History Modal (Xem lịch sử) */}
      {historyStudent && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Lịch sử làm bài — {historyStudent.studentName}
                </h3>
                <p className="text-xs text-slate-500">{historyStudent.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryStudent(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Lần</th>
                    <th className="px-3 py-2.5">Thời gian nộp</th>
                    <th className="px-3 py-2.5 text-center">Số câu đúng</th>
                    <th className="px-3 py-2.5 text-center">Điểm số</th>
                    <th className="px-3 py-2.5 text-center">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyStudent.history.map((h, i) => (
                    <tr key={h.attemptId}>
                      <td className="px-3 py-2.5 font-mono">{historyStudent.history.length - i}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-600">
                        {new Date(h.submittedAt ?? h.startedAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono">
                        {h.correctCount}/{h.totalQuestions}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-blue-700">
                        {h.score}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={
                            h.status === 'submitted'
                              ? 'font-semibold text-emerald-600'
                              : 'font-semibold text-red-600'
                          }
                        >
                          {h.status === 'submitted' ? 'Hoàn thành' : 'Đã hủy'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
