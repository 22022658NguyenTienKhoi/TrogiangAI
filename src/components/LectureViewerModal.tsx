import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  Menu,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Trash2,
  Video,
  Volume2,
  X,
  CheckCircle2,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
import { authFetch } from '../lib/firebase.ts';
import {
  type AssistantItemSummary,
  type ChatMessageRecord,
  type ClassItem,
  type ClassStudent,
  FEEDBACK_REASONS,
  type LectureSlideItem,
  type QuizQuestion,
  type SlidePayload,
  type UserRole,
} from '../types/lms.ts';

interface LectureViewerModalProps {
  assistant: AssistantItemSummary;
  classes: ClassItem[];
  userRole: UserRole;
  autoTrack?: boolean;
  onClose: () => void;
  onLoadClassStudents: (classId: number) => Promise<ClassStudent[]>;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function LectureViewerModal({
  assistant,
  classes,
  userRole,
  autoTrack = true,
  onClose,
  onLoadClassStudents,
}: LectureViewerModalProps) {
  const [items, setItems] = useState<LectureSlideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [railExpanded, setRailExpanded] = useState(true);

  // Audio player (backed by Gemini TTS gemini-3.8-flash-lite-tts)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(23);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioUrlMap, setAudioUrlMap] = useState<Record<number, string>>({});

  // Video slide simulated interactive playback
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoTimeSec, setVideoTimeSec] = useState(0);

  // Slide question availability check
  const [checkingQuestions, setCheckingQuestions] = useState(false);
  const [slideQuestions, setSlideQuestions] = useState<QuizQuestion[]>([]);

  // Chat AI drawer
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Chat feedback modal
  const [feedbackMessage, setFeedbackMessage] = useState<ChatMessageRecord | null>(null);
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  // Cold-Call modal (Hỏi trên lớp)
  const [coldCallOpen, setColdCallOpen] = useState(false);
  const [coldCallQIdx, setColdCallQIdx] = useState(0);
  const [selectedClassId, setSelectedClassId] = useState<number>(classes[0]?.id ?? 0);
  const [classStudents, setClassStudents] = useState<ClassStudent[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all');
  const [coldCallDuration, setColdCallDuration] = useState(20);
  const [coldCallAuto, setColdCallAuto] = useState(false);
  const [coldCallCountdown, setColdCallCountdown] = useState<number | null>(null);
  const [coldCallSessionId, setColdCallSessionId] = useState<number | null>(null);
  const [coldCallResult, setColdCallResult] = useState<{
    correctOption: string;
    explanation: string;
    totalResponded: number;
    correctResponded: number;
    optionCounts: Record<'A' | 'B' | 'C' | 'D', number>;
  } | null>(null);
  const [assigningColdCall, setAssigningColdCall] = useState(false);

  // Slide CRUD state (for Instructor/Admin)
  const [slideEditorOpen, setSlideEditorOpen] = useState(false);
  const [editingSlide, setEditingSlide] = useState<LectureSlideItem | null>(null);
  const [slideTitle, setSlideTitle] = useState('');
  const [slideLabel, setSlideLabel] = useState('');
  const [slideType, setSlideType] = useState<'slide' | 'video'>('slide');
  const [slideTheme, setSlideTheme] = useState<NonNullable<SlidePayload['theme']>>('objectives');
  const [slideHeadline, setSlideHeadline] = useState('');
  const [slideSubtitle, setSlideSubtitle] = useState('');
  const [slideKicker, setSlideKicker] = useState('');
  const [slideBulletsText, setSlideBulletsText] = useState('');
  const [slideHighlightBox, setSlideHighlightBox] = useState('');
  const [slideCodeSnippet, setSlideCodeSnippet] = useState('');
  const [slideTranscript, setSlideTranscript] = useState('');
  const [slideDuration, setSlideDuration] = useState(25);
  const [savingSlide, setSavingSlide] = useState(false);
  const [slideEditorError, setSlideEditorError] = useState<string | null>(null);
  const [deletingSlideOpen, setDeletingSlideOpen] = useState(false);
  const [deletingSlideBusy, setDeletingSlideBusy] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [rebuildingSlides, setRebuildingSlides] = useState(false);

  const pdfCacheRef = useRef<Map<string, Promise<pdfjsLib.PDFDocumentProxy>>>(new Map());
  const imageCacheRef = useRef<Map<number, Promise<string>>>(new Map());
  const railItemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  useEffect(() => {
    const pdfCache = pdfCacheRef.current;
    const imgCache = imageCacheRef.current;
    return () => {
      for (const p of pdfCache.values()) {
        void p.then((doc) => doc.destroy()).catch(() => {});
      }
      pdfCache.clear();
      for (const p of imgCache.values()) {
        void p.then((url) => URL.revokeObjectURL(url)).catch(() => {});
      }
      imgCache.clear();
    };
  }, []);

  const loadPdfDocument = useCallback(
    (materialId: number, preferPdfPreview?: boolean) => {
      const cacheKey = `${materialId}:${preferPdfPreview ? 'pdf' : 'raw'}`;
      const existing = pdfCacheRef.current.get(cacheKey);
      if (existing) return existing;

      const promise = (async () => {
        const res = await authFetch(
          `/api/materials/${materialId}/file${preferPdfPreview ? '?preview=pdf' : ''}`,
        );
        if (!res.ok) {
          throw new Error('Không thể tải tệp PDF slide từ máy chủ.');
        }
        const buffer = await res.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        return await loadingTask.promise;
      })().catch((err) => {
        pdfCacheRef.current.delete(cacheKey);
        throw err;
      });

      pdfCacheRef.current.set(cacheKey, promise);
      return promise;
    },
    [],
  );

  const loadImageSlideUrl = useCallback((materialId: number) => {
    const existing = imageCacheRef.current.get(materialId);
    if (existing) return existing;

    const promise = (async () => {
      const res = await authFetch(`/api/materials/${materialId}/file`);
      if (!res.ok) {
        throw new Error('Không thể tải hình ảnh slide.');
      }
      const blob = await res.blob();
      return URL.createObjectURL(blob);
    })().catch((err) => {
      imageCacheRef.current.delete(materialId);
      throw err;
    });

    imageCacheRef.current.set(materialId, promise);
    return promise;
  }, []);

  const currentItem = items[currentIdx] ?? null;
  const isInstructor = userRole === 'instructor' || userRole === 'admin';

  // Load lecture items
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await authFetch(`/api/assistants/${assistant.id}/items`);
        const data = await res.json();
        if (active && Array.isArray(data.items)) {
          setItems(data.items);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [assistant.id]);

  // Track slide progress + check slide questions whenever slide changes
  useEffect(() => {
    if (!currentItem) return;
    // Stop playing previous audio
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setAudioPlaying(false);
    setAudioCurrentTime(0);
    setAudioDuration(currentItem.audioDurationSec || 23);
    setAudioError(null);
    setVideoPlaying(false);
    setVideoTimeSec(0);

    // Save progress silently if autoTrack is enabled
    if (autoTrack) {
      void authFetch(`/api/items/${currentItem.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ assistantId: assistant.id }),
      }).then(() => {
        setItems((prev) =>
          prev.map((it) => (it.id === currentItem.id ? { ...it, completed: true } : it)),
        );
      });
    }

    // Dynamic check for slide questions (shows "Đang kiểm tra..." -> "Hỏi trên lớp" / "Không có câu hỏi")
    let cancelled = false;
    setCheckingQuestions(true);
    setSlideQuestions([]);
    void authFetch(`/api/items/${currentItem.id}/questions`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) {
          setSlideQuestions(Array.isArray(d.questions) ? d.questions : []);
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingQuestions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentItem?.id, assistant.id, autoTrack]);

  // Simulated video playback timer
  useEffect(() => {
    if (!videoPlaying) return;
    const maxDuration = currentItem?.audioDurationSec || 60;
    const id = window.setInterval(() => {
      setVideoTimeSec((prev) => (prev >= maxDuration ? 0 : prev + 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [videoPlaying, currentItem?.audioDurationSec]);

  // Keyboard arrow navigation (Left/Up = previous slide, Right/Down = next slide)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (items.length <= 1) return;
      if (slideEditorOpen || deletingSlideOpen || coldCallOpen || feedbackMessage !== null) return;

      const active = (e.target as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
      if (active) {
        const tag = active.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
          return;
        }
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        setCurrentIdx((idx) => Math.min(items.length - 1, idx + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        setCurrentIdx((idx) => Math.max(0, idx - 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items.length, slideEditorOpen, deletingSlideOpen, coldCallOpen, feedbackMessage]);

  useEffect(() => {
    railItemRefs.current.get(currentIdx)?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [currentIdx]);

  // Load chat messages when Chat AI opens
  useEffect(() => {
    if (!chatOpen) return;
    let active = true;
    setChatLoading(true);
    void authFetch(`/api/assistants/${assistant.id}/chat`)
      .then((r) => r.json())
      .then((d) => {
        if (active && Array.isArray(d.messages)) {
          setChatMessages(d.messages);
        }
      })
      .finally(() => {
        if (active) setChatLoading(false);
      });
    return () => {
      active = false;
    };
  }, [chatOpen, assistant.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, sendingChat]);

  // Load students when cold-call modal opens or class changes
  useEffect(() => {
    if (!coldCallOpen || !selectedClassId) return;
    void onLoadClassStudents(selectedClassId).then(setClassStudents);
  }, [coldCallOpen, selectedClassId, onLoadClassStudents]);

  // Countdown tick for cold call
  useEffect(() => {
    if (coldCallCountdown === null) return;
    if (coldCallCountdown <= 0) {
      setColdCallCountdown(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setColdCallCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [coldCallCountdown]);

  // Play / Pause Gemini TTS audio narration
  const handleToggleAudio = async () => {
    if (!currentItem) return;
    setAudioError(null);

    if (audioPlaying && audioRef.current) {
      audioRef.current.pause();
      setAudioPlaying(false);
      return;
    }

    let src = audioUrlMap[currentItem.id];
    if (!src) {
      setAudioLoading(true);
      try {
        const res = await authFetch(`/api/items/${currentItem.id}/tts`, { method: 'POST' });
        const data = await res.json();
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Không thể tải giọng đọc AI.');
        }
        src = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
        setAudioUrlMap((prev) => ({ ...prev, [currentItem.id]: src }));
      } catch (err: unknown) {
        setAudioError(err instanceof Error ? err.message : 'Lỗi tạo giọng đọc AI.');
        setAudioLoading(false);
        return;
      } finally {
        setAudioLoading(false);
      }
    }

    if (audioRef.current) {
      if (audioRef.current.src !== src) {
        audioRef.current.src = src;
      }
      try {
        await audioRef.current.play();
        setAudioPlaying(true);
      } catch {
        setAudioError('Trình duyệt chặn tự động phát âm thanh. Vui lòng nhấn Play lại.');
      }
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sendingChat) return;
    setChatError(null);
    setChatInput('');
    setSendingChat(true);

    // Optimistic user bubble
    const tempId = Date.now();
    const optimisticUser: ChatMessageRecord = {
      id: tempId,
      userId: 0,
      assistantId: assistant.id,
      assistantItemId: currentItem?.id ?? null,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await authFetch(`/api/assistants/${assistant.id}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message: text, itemId: currentItem?.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Lỗi kết nối Chat AI.');
      }
      setChatMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId),
        data.userMessage,
        data.assistantMessage,
      ]);
    } catch (err: unknown) {
      setChatError(err instanceof Error ? err.message : 'Không thể gửi câu hỏi.');
      setChatMessages((prev) => prev.filter((m) => m.id !== tempId));
    } finally {
      setSendingChat(false);
    }
  };

  const handleSubmitFeedback = async () => {
    if (!feedbackMessage || selectedReasons.length === 0) return;
    setSendingFeedback(true);
    try {
      const res = await authFetch('/api/chat/feedback', {
        method: 'POST',
        body: JSON.stringify({
          messageId: feedbackMessage.id,
          assistantId: assistant.id,
          itemId: currentItem?.id,
          slideLabel: `Slide ${currentItem?.displayLabel ?? '1'} / ${items.length}`,
          reasons: selectedReasons,
          comment: feedbackComment,
        }),
      });
      if (res.ok) {
        setFeedbackMessage(null);
        setSelectedReasons([]);
        setFeedbackComment('');
        setFeedbackToast('Đã gửi phản hồi câu trả lời AI tới giảng viên.');
        setTimeout(() => setFeedbackToast(null), 3000);
      }
    } finally {
      setSendingFeedback(false);
    }
  };

  const handleAssignColdCall = async () => {
    const activeQ = slideQuestions[coldCallQIdx];
    if (!activeQ || !selectedClassId) return;
    setAssigningColdCall(true);
    setColdCallResult(null);
    setColdCallSessionId(null);
    const chosenStudent =
      selectedStudentId === 'all'
        ? null
        : classStudents.find((s) => String(s.userId) === selectedStudentId) ?? null;

    try {
      const res = await authFetch('/api/cold-call/assign', {
        method: 'POST',
        body: JSON.stringify({
          assistantId: assistant.id,
          classId: selectedClassId,
          questionId: activeQ.id,
          targetUserId: chosenStudent?.userId ?? null,
          targetLabel: chosenStudent
            ? `${chosenStudent.studentCode} ${chosenStudent.fullName}`
            : `Tất cả (${classStudents.length} sinh viên)`,
          durationSec: coldCallDuration,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setColdCallCountdown(coldCallDuration);
        setColdCallSessionId(data.session.id);
        setColdCallResult({
          correctOption: data.correctOption,
          explanation: data.explanation,
          totalResponded: data.session.totalResponded,
          correctResponded: data.session.correctResponded,
          optionCounts: data.session.optionCounts,
        });
      }
    } finally {
      setAssigningColdCall(false);
    }
  };

  const handleRecordColdCallOption = async (optKey: 'A' | 'B' | 'C' | 'D') => {
    if (!coldCallSessionId || !isInstructor) return;
    const res = await authFetch(`/api/cold-call/${coldCallSessionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ recordedOption: optKey }),
    });
    const data = await res.json();
    if (res.ok && data.session && coldCallResult) {
      setColdCallResult({
        ...coldCallResult,
        totalResponded: data.session.totalResponded,
        correctResponded: data.session.correctResponded,
        optionCounts: data.session.optionCounts,
      });
    }
  };

  const pickRandomStudent = () => {
    if (classStudents.length === 0) return;
    const random = classStudents[Math.floor(Math.random() * classStudents.length)];
    setSelectedStudentId(String(random.userId));
  };

  const openCreateSlideModal = () => {
    setEditingSlide(null);
    const nextNum = items.length + 1;
    setSlideTitle('');
    setSlideLabel(String(nextNum));
    setSlideType('slide');
    setSlideTheme('objectives');
    setSlideHeadline('');
    setSlideSubtitle('');
    setSlideKicker('NỘI DUNG CHÍNH');
    setSlideBulletsText('');
    setSlideHighlightBox('');
    setSlideCodeSnippet('');
    setSlideTranscript('');
    setSlideDuration(25);
    setSlideEditorError(null);
    setSlideEditorOpen(true);
  };

  const openEditSlideModal = () => {
    if (!currentItem) return;
    const p = currentItem.slidePayload;
    setEditingSlide(currentItem);
    setSlideTitle(currentItem.title);
    setSlideLabel(currentItem.displayLabel);
    setSlideType(currentItem.itemType);
    setSlideTheme(p.theme ?? 'objectives');
    setSlideHeadline(p.headline ?? '');
    setSlideSubtitle(p.subtitle ?? '');
    setSlideKicker(p.kicker ?? '');
    setSlideBulletsText((p.bullets ?? []).map((b) => b.title).join('\n'));
    setSlideHighlightBox(p.highlightBox ?? '');
    setSlideCodeSnippet(p.codeSnippet ?? '');
    setSlideTranscript(currentItem.transcript);
    setSlideDuration(currentItem.audioDurationSec || 25);
    setSlideEditorError(null);
    setSlideEditorOpen(true);
  };

  const handleSaveSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlideEditorError(null);
    if (!slideTitle.trim()) {
      setSlideEditorError('Vui lòng nhập tiêu đề slide.');
      return;
    }
    setSavingSlide(true);
    try {
      const bullets = slideBulletsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, i) => ({ num: String(i + 1), title: line }));

      const existingMeta = editingSlide?.slidePayload;
      const keepOriginalSlideMedia =
        slideType === 'slide' &&
        (existingMeta?.theme === 'pdf_page' || existingMeta?.theme === 'image_slide');

      const payload: SlidePayload = {
        theme:
          slideType === 'video'
            ? 'video'
            : keepOriginalSlideMedia && slideTheme === existingMeta?.theme
              ? existingMeta.theme
              : slideTheme,
        kicker: slideKicker.trim() || undefined,
        headline: slideHeadline.trim() || slideTitle.trim(),
        subtitle: slideSubtitle.trim() || undefined,
        bullets: bullets.length > 0 ? bullets : undefined,
        highlightBox: slideHighlightBox.trim() || undefined,
        codeSnippet: slideCodeSnippet.trim() || undefined,
        videoQuote: slideType === 'video' ? slideHeadline.trim() || slideTitle.trim() : undefined,
        videoSubquote: slideType === 'video' ? slideSubtitle.trim() || undefined : undefined,
        pageTag:
          editingSlide?.slidePayload.pageTag ||
          `${String(items.length + 1).padStart(2, '0')} / ${String(items.length + 1).padStart(2, '0')}`,
        ...(keepOriginalSlideMedia && slideTheme === existingMeta?.theme
          ? {
              materialId: existingMeta?.materialId,
              pdfPage: existingMeta?.pdfPage,
              totalPages: existingMeta?.totalPages,
              fileName: existingMeta?.fileName,
              extractedText: existingMeta?.extractedText,
              preferPdfPreview: existingMeta?.preferPdfPreview,
            }
          : {}),
      };

      if (editingSlide) {
        const res = await authFetch(`/api/items/${editingSlide.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            itemType: slideType,
            displayLabel: slideLabel.trim() || editingSlide.displayLabel,
            title: slideTitle.trim(),
            slidePayload: payload,
            audioDurationSec: slideDuration,
            transcript: slideTranscript.trim() || slideTitle.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Không thể cập nhật slide.');
        setItems((prev) =>
          prev.map((it) =>
            it.id === editingSlide.id
              ? { ...data.item, completed: it.completed, questionCount: it.questionCount }
              : it,
          ),
        );
        setAudioUrlMap((prev) => {
          const copy = { ...prev };
          delete copy[editingSlide.id];
          return copy;
        });
        setFeedbackToast('Đã cập nhật slide bài giảng.');
        setTimeout(() => setFeedbackToast(null), 2500);
      } else {
        const res = await authFetch(`/api/assistants/${assistant.id}/items`, {
          method: 'POST',
          body: JSON.stringify({
            itemType: slideType,
            displayLabel: slideLabel.trim() || String(items.length + 1),
            title: slideTitle.trim(),
            slidePayload: payload,
            audioDurationSec: slideDuration,
            transcript: slideTranscript.trim() || slideTitle.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Không thể thêm slide mới.');
        setItems((prev) => {
          const next = [...prev, data.item];
          setCurrentIdx(next.length - 1);
          return next;
        });
        setFeedbackToast('Đã thêm slide mới.');
        setTimeout(() => setFeedbackToast(null), 2500);
      }
      setSlideEditorOpen(false);
    } catch (err: unknown) {
      setSlideEditorError(err instanceof Error ? err.message : 'Lỗi lưu slide.');
    } finally {
      setSavingSlide(false);
    }
  };

  const handleRebuildSlidesFromMaterial = async () => {
    setRebuildingSlides(true);
    try {
      const res = await authFetch(`/api/assistants/${assistant.id}/rebuild-slides`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể nạp lại slide từ tệp.');
      }
      if (Array.isArray(data.items)) {
        setItems(data.items);
        setCurrentIdx(0);
      }
      setFeedbackToast('Đã trích xuất lại toàn bộ slide từ tệp gốc.');
      setTimeout(() => setFeedbackToast(null), 2500);
    } catch (err: unknown) {
      setFeedbackToast(err instanceof Error ? err.message : 'Không thể nạp lại slide.');
      setTimeout(() => setFeedbackToast(null), 3000);
    } finally {
      setRebuildingSlides(false);
    }
  };

  const handleDeleteCurrentSlide = async () => {
    if (!currentItem) return;
    setDeletingSlideBusy(true);
    try {
      const res = await authFetch(`/api/items/${currentItem.id}`, { method: 'DELETE' });
      if (res.ok) {
        setItems((prev) => {
          const next = prev.filter((it) => it.id !== currentItem.id);
          setCurrentIdx((idx) => Math.max(0, Math.min(idx, next.length - 1)));
          return next;
        });
        setDeletingSlideOpen(false);
        setFeedbackToast('Đã xóa slide bài giảng.');
        setTimeout(() => setFeedbackToast(null), 2500);
      }
    } finally {
      setDeletingSlideBusy(false);
    }
  };

  const handleClearChat = async () => {
    if (clearingChat || chatMessages.length === 0) return;
    setClearingChat(true);
    try {
      const res = await authFetch(`/api/assistants/${assistant.id}/chat`, { method: 'DELETE' });
      if (res.ok) {
        setChatMessages([]);
      }
    } finally {
      setClearingChat(false);
    }
  };

  const activeColdCallQ = slideQuestions[coldCallQIdx] ?? null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F1F5F9]">
      {/* Hidden audio element for Gemini TTS playback */}
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setAudioDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => setAudioPlaying(false)}
      />

      {feedbackToast && (
        <div className="fixed left-1/2 top-4 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-medium text-emerald-700 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{feedbackToast}</span>
        </div>
      )}

      {/* Main 3-zone body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left index rail matching video 01:10 */}
        <aside
          className={`flex shrink-0 flex-col items-center border-r border-slate-200 bg-white py-3 transition-all ${
            railExpanded ? 'w-16' : 'w-12'
          }`}
        >
          <button
            type="button"
            onClick={() => setRailExpanded((prev) => !prev)}
            className="mb-3 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            title="Thu gọn thanh slide"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 pb-4">
            {items.map((item, idx) => {
              const isActive = idx === currentIdx;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    if (el) railItemRefs.current.set(idx, el);
                    else railItemRefs.current.delete(idx);
                  }}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  title={`${item.displayLabel} — ${item.title}`}
                  className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-[#2563EB] text-white shadow-sm ring-2 ring-blue-200'
                      : item.completed
                        ? 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {item.itemType === 'video' ? (
                    <Video className="h-4 w-4" />
                  ) : (
                    <span className="font-mono tabular-nums">{item.displayLabel}</span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center Slide Canvas + Bottom Bar */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          {/* Top slide header */}
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100"
                title="Quay lại danh sách bài học"
                aria-label="Quay lại"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <h2 className="truncate text-base font-bold text-slate-900">
                {currentItem?.title ?? assistant.title}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {isInstructor && (
                <>
                  {assistant.materialId && (
                    <button
                      type="button"
                      disabled={rebuildingSlides}
                      onClick={() => void handleRebuildSlidesFromMaterial()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                      title="Trích xuất lại các trang slide từ tệp học liệu gốc"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${rebuildingSlides ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Nạp lại từ file</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openCreateSlideModal}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
                    title="Thêm slide mới"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Thêm slide</span>
                  </button>
                  {currentItem && (
                    <>
                      <button
                        type="button"
                        onClick={openEditSlideModal}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        title="Sửa slide hiện tại"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Sửa</span>
                      </button>
                      <button
                        type="button"
                        disabled={items.length <= 1}
                        onClick={() => setDeletingSlideOpen(true)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        title="Xóa slide hiện tại"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng bài giảng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Center Canvas + Lesson Content Split */}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
            {/* 16:9 Slide / Video Stage */}
            <div className="flex min-w-0 flex-1 flex-col items-center justify-center bg-slate-100/70 p-3 sm:p-5 lg:overflow-y-auto">
              {loading || !currentItem ? (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                  <span>Đang tải slide bài giảng...</span>
                </div>
              ) : currentItem.itemType === 'video' ? (
                <div className="relative aspect-video w-full max-w-5xl overflow-hidden rounded-2xl bg-[#0F172A] text-white shadow-xl">
                  <div className="flex h-full flex-col justify-between p-6 sm:p-12">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span className="font-semibold uppercase tracking-wider text-amber-400">
                        {assistant.title} · Video giảng dạy
                      </span>
                      <span className="font-mono tabular-nums">{currentItem.slidePayload.pageTag}</span>
                    </div>

                    <div className="my-auto max-w-2xl">
                      <div className="text-4xl font-serif text-emerald-400">“</div>
                      <p className="text-lg font-bold leading-snug text-white sm:text-2xl">
                        {currentItem.slidePayload.videoQuote}
                      </p>
                      <p className="mt-3 text-sm italic text-slate-300">
                        {currentItem.slidePayload.videoSubquote}
                      </p>
                    </div>

                    {/* Video controls */}
                    <div className="space-y-2">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full bg-red-500 transition-all"
                          style={{
                            width: `${Math.min(100, (videoTimeSec / Math.max(1, currentItem.audioDurationSec || 60)) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => setVideoPlaying((prev) => !prev)}
                          className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-3 py-1.5 font-semibold text-white hover:bg-white/25"
                        >
                          {videoPlaying ? (
                            <>
                              <Pause className="h-3.5 w-3.5" /> Tạm dừng
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" /> Phát video bài giảng
                            </>
                          )}
                        </button>
                        <span className="font-mono text-slate-300 tabular-nums">
                          {formatSec(videoTimeSec)} /{' '}
                          {currentItem.slidePayload.videoDuration ||
                            formatSec(currentItem.audioDurationSec || 60)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <SlideCanvas
                  slide={currentItem}
                  assistantTitle={assistant.title}
                  loadPdfDocument={loadPdfDocument}
                  loadImageSlideUrl={loadImageSlideUrl}
                />
              )}
            </div>

            {/* Right panel: Nội dung bài học (TTS Player + Transcript) — shown on non-video slides */}
            {currentItem && currentItem.itemType !== 'video' && (
              <div className="flex w-full shrink-0 flex-col border-t border-slate-200 bg-white lg:w-[320px] lg:border-t-0 lg:border-l xl:w-[340px]">
                <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
                  <Volume2 className="h-4 w-4 text-slate-700" />
                  <h3 className="text-sm font-bold text-slate-900">Nội dung bài học</h3>
                </div>

                {/* Audio Player Bar */}
                <div className="border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-3 rounded-full bg-slate-100 px-3.5 py-2">
                    <button
                      type="button"
                      disabled={audioLoading}
                      onClick={() => void handleToggleAudio()}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white hover:bg-blue-700 disabled:opacity-50"
                      aria-label={audioPlaying ? 'Tạm dừng thuyết minh' : 'Nghe thuyết minh AI'}
                    >
                      {audioLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : audioPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="ml-0.5 h-3.5 w-3.5" />
                      )}
                    </button>

                    <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatSec(audioCurrentTime)} / {formatSec(audioDuration)}
                    </span>

                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, audioDuration)}
                      step={0.5}
                      value={audioCurrentTime}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setAudioCurrentTime(val);
                        if (audioRef.current) audioRef.current.currentTime = val;
                      }}
                      className="h-1 flex-1 accent-blue-600"
                    />
                  </div>
                  {audioError && (
                    <p className="mt-2 text-xs text-red-600">{audioError}</p>
                  )}
                </div>

                {/* Scrollable transcript */}
                <div className="flex-1 overflow-y-auto px-5 py-4">
                  <div className="text-xs font-bold text-slate-800">Nội dung chính</div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {currentItem.transcript}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Control Bar matching video 01:10 & 01:55 */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={currentIdx <= 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Trang trước
              </button>

              <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {currentItem?.displayLabel ?? 1} / {items.length}
              </span>

              <button
                type="button"
                disabled={currentIdx >= items.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(items.length - 1, i + 1))}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                Trang sau <ChevronRight className="h-3.5 w-3.5" />
              </button>

              {/* Dynamic slide question trigger */}
              {checkingQuestions ? (
                <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang kiểm tra...
                </span>
              ) : slideQuestions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setColdCallQIdx(0);
                    setColdCallResult(null);
                    setColdCallCountdown(null);
                    setColdCallOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-500 bg-emerald-50 px-3.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white"
                >
                  Hỏi trên lớp
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex h-9 cursor-not-allowed items-center rounded-lg border border-slate-200 bg-slate-100 px-3.5 text-xs font-medium text-slate-400"
                >
                  Không có câu hỏi
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setChatOpen((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                chatOpen
                  ? 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                  : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>{chatOpen ? 'Tắt chat với AI' : 'Chat với AI'}</span>
            </button>
          </div>
        </div>

        {/* 3rd Column: Chat AI Drawer */}
        {chatOpen && (
          <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[360px] shrink-0 flex-col border-l border-slate-200 bg-white shadow-lg lg:static">
            <div className="border-b border-slate-200 px-4 py-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Cá nhân hóa học tập (Chat AI)</h3>
                <div className="flex items-center gap-1">
                  {chatMessages.length > 0 && (
                    <button
                      type="button"
                      disabled={clearingChat}
                      onClick={() => void handleClearChat()}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      title="Xóa lịch sử trò chuyện"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Xóa lịch sử</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setChatOpen(false)}
                    className="rounded p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Học với AI</span>
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/50 p-4">
              {chatLoading ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Đang tải lịch sử trò chuyện...
                </div>
              ) : chatMessages.length === 0 ? (
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 text-xs leading-relaxed text-slate-700">
                  Xin chào! Hãy đặt câu hỏi về slide{' '}
                  <strong>{currentItem?.title ?? assistant.title}</strong>. AI Trợ giảng sẽ giải
                  thích chi tiết kèm ví dụ thực tế.
                </div>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-800 shadow-2xs'
                      }`}
                    >
                      {msg.content}
                    </div>
                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => {
                          setFeedbackMessage(msg);
                          setSelectedReasons([]);
                          setFeedbackComment('');
                        }}
                        className="mt-1 inline-flex items-center gap-1 px-1 text-[11px] text-slate-400 hover:text-amber-600"
                      >
                        <Flag className="h-3 w-3" /> Phản hồi câu trả lời
                      </button>
                    )}
                  </div>
                ))
              )}

              {sendingChat && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  <span>AI Trợ giảng đang trả lời...</span>
                </div>
              )}

              {chatError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {chatError}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Composer */}
            <div className="border-t border-slate-200 p-3">
              <form onSubmit={handleSendChat} className="flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Nhập câu hỏi hoặc tin nhắn của bạn..."
                  className="h-10 flex-1 rounded-xl border border-slate-300 px-3.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-45"
                  aria-label="Gửi tin nhắn"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
              <p className="mt-2 text-center text-[11px] text-slate-400">
                Chat AI có thể mắc lỗi. Hãy kiểm tra các thông tin quan trọng.
              </p>
            </div>
          </aside>
        )}
      </div>

      {/* In-Class Cold Call Modal (Hỏi trên lớp) matching video 02:01 */}
      {coldCallOpen && activeColdCallQ && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setColdCallOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div>
                  <div className="text-sm font-bold text-slate-900">{currentItem?.title}</div>
                  <div className="text-xs font-medium text-blue-600">
                    Câu hỏi trắc nghiệm (Câu hỏi của Slide {currentItem?.displayLabel}/{items.length})
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                    Chọn lớp
                  </label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => {
                      setSelectedClassId(Number(e.target.value));
                      setSelectedStudentId('all');
                    }}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                    Chọn sinh viên
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={selectedStudentId}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="h-9 max-w-[260px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800"
                    >
                      <option value="all">
                        Tất cả ({classStudents.length} sinh viên)
                      </option>
                      {classStudents.map((st) => (
                        <option key={st.userId} value={String(st.userId)}>
                          {st.fullName} - {st.email}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={pickRandomStudent}
                      title="Chọn ngẫu nhiên 1 sinh viên"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-700"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Question Stem & 2x2 Options */}
            <div className="flex-1 overflow-y-auto p-6">
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-6">
                <p className="text-lg font-bold leading-snug text-slate-900">
                  {activeColdCallQ.stem}
                </p>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                {activeColdCallQ.options.map((opt) => {
                  const isCorrectShown =
                    coldCallResult && coldCallResult.correctOption === opt.key;
                  const countForOpt = coldCallResult?.optionCounts[opt.key] ?? null;
                  return (
                    <div
                      key={opt.key}
                      className={`rounded-xl border p-5 transition-all ${
                        isCorrectShown
                          ? 'border-emerald-500 bg-emerald-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="text-base leading-relaxed text-slate-800">
                          <span className="font-bold text-blue-600">{opt.key}. </span>
                          {opt.text}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {countForOpt !== null && (
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 tabular-nums">
                              {countForOpt} chọn
                            </span>
                          )}
                          {coldCallSessionId && isInstructor && (
                            <button
                              type="button"
                              onClick={() => void handleRecordColdCallOption(opt.key)}
                              className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-600 hover:text-white"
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

              {coldCallCountdown !== null && (
                <div className="mt-5 flex items-center justify-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm font-bold text-amber-800 tabular-nums">
                  <span>Đang chờ sinh viên trả lời: còn {coldCallCountdown} giây</span>
                </div>
              )}

              {coldCallResult && (
                <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900">
                  <div className="font-bold">
                    Đáp án đúng: {coldCallResult.correctOption} · Kết quả lớp:{' '}
                    {coldCallResult.correctResponded}/{coldCallResult.totalResponded} trả lời đúng
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                    {coldCallResult.explanation}
                  </p>
                </div>
              )}
            </div>

            {/* Footer controls matching video 02:01 */}
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={coldCallAuto}
                  onChange={(e) => setColdCallAuto(e.target.checked)}
                  className="h-4 w-4 rounded text-blue-600"
                />
                Tự động
              </label>

              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={coldCallDuration}
                  onChange={(e) => setColdCallDuration(Number(e.target.value) || 20)}
                  className="w-12 text-center font-mono font-semibold text-slate-800 focus:outline-none"
                />
                <span className="text-slate-500">giây</span>
                <Settings className="ml-1 h-3.5 w-3.5 text-slate-400" />
              </div>

              {isInstructor && (
                <button
                  type="button"
                  disabled={assigningColdCall}
                  onClick={() => void handleAssignColdCall()}
                  className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {assigningColdCall ? 'Đang giao...' : 'Giao bài'}
                </button>
              )}

              <button
                type="button"
                disabled={slideQuestions.length <= 1}
                onClick={() => {
                  setColdCallQIdx((prev) => (prev + 1) % slideQuestions.length);
                  setColdCallResult(null);
                  setColdCallCountdown(null);
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45"
              >
                Đổi câu hỏi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Flag AI Message Feedback Modal */}
      {feedbackMessage && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/55 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">Phản hồi câu trả lời Chat AI</h3>
              <button
                type="button"
                onClick={() => setFeedbackMessage(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Chọn lý do phản hồi (có thể chọn nhiều)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FEEDBACK_REASONS.map((reason) => {
                  const active = selectedReasons.includes(reason);
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() =>
                        setSelectedReasons((prev) =>
                          prev.includes(reason)
                            ? prev.filter((r) => r !== reason)
                            : [...prev, reason],
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300'
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>

              <textarea
                rows={3}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Ghi chú thêm cho giảng viên (tùy chọn)..."
                className="mt-4 w-full rounded-lg border border-slate-300 p-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFeedbackMessage(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={sendingFeedback || selectedReasons.length === 0}
                onClick={() => void handleSubmitFeedback()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {sendingFeedback ? 'Đang gửi...' : 'Gửi phản hồi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Slide Modal */}
      {slideEditorOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleSaveSlide}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingSlide ? 'Chỉnh sửa slide bài giảng' : 'Thêm slide bài giảng mới'}
              </h3>
              <button
                type="button"
                onClick={() => setSlideEditorOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 text-xs">
              {slideEditorError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-700">
                  {slideEditorError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-slate-700">
                    Tiêu đề slide <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={slideTitle}
                    onChange={(e) => setSlideTitle(e.target.value)}
                    placeholder="VD: Kiến trúc hệ thống RAG"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Nhãn số</label>
                  <input
                    type="text"
                    value={slideLabel}
                    onChange={(e) => setSlideLabel(e.target.value)}
                    placeholder="VD: 12"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Loại nội dung</label>
                  <select
                    value={slideType}
                    onChange={(e) => setSlideType(e.target.value as 'slide' | 'video')}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800"
                  >
                    <option value="slide">Slide thuyết trình</option>
                    <option value="video">Video bài giảng</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Giao diện slide</label>
                  <select
                    disabled={slideType === 'video'}
                    value={slideTheme}
                    onChange={(e) =>
                      setSlideTheme(e.target.value as NonNullable<SlidePayload['theme']>)
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:bg-slate-100"
                  >
                    <option value="objectives">Danh sách mục tiêu</option>
                    <option value="cover">Trang bìa</option>
                    <option value="callout">Điểm nhấn (Callout)</option>
                    <option value="code">Minh họa Code</option>
                    {editingSlide?.slidePayload.theme === 'pdf_page' && (
                      <option value="pdf_page">Trang slide PDF gốc</option>
                    )}
                    {editingSlide?.slidePayload.theme === 'image_slide' && (
                      <option value="image_slide">Hình ảnh slide gốc</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Thời lượng đọc (giây)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={3600}
                    value={slideDuration}
                    onChange={(e) => setSlideDuration(Number(e.target.value) || 25)}
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Tiêu đề hiển thị</label>
                  <input
                    type="text"
                    value={slideHeadline}
                    onChange={(e) => setSlideHeadline(e.target.value)}
                    placeholder="Tiêu đề lớn trên slide"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Kicker / Nhãn đầu</label>
                  <input
                    type="text"
                    value={slideKicker}
                    onChange={(e) => setSlideKicker(e.target.value)}
                    placeholder="VD: NỘI DUNG CHÍNH"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
              </div>

              {(slideTheme === 'cover' || slideType === 'video') && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Phụ đề / Trích dẫn</label>
                  <input
                    type="text"
                    value={slideSubtitle}
                    onChange={(e) => setSlideSubtitle(e.target.value)}
                    placeholder="Mô tả phụ trên slide"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
                  />
                </div>
              )}

              {slideTheme === 'callout' && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Khung điểm nhấn</label>
                  <textarea
                    rows={2}
                    value={slideHighlightBox}
                    onChange={(e) => setSlideHighlightBox(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900"
                  />
                </div>
              )}

              {slideTheme === 'code' && (
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Đoạn mã minh họa</label>
                  <textarea
                    rows={4}
                    value={slideCodeSnippet}
                    onChange={(e) => setSlideCodeSnippet(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs text-slate-900"
                  />
                </div>
              )}

              {slideType === 'slide' &&
                (slideTheme === 'objectives' ||
                  slideTheme === 'architecture' ||
                  slideTheme === 'comparison') && (
                  <div>
                    <label className="mb-1 block font-semibold text-slate-700">
                      Các gạch đầu dòng (mỗi dòng 1 ý)
                    </label>
                    <textarea
                      rows={4}
                      value={slideBulletsText}
                      onChange={(e) => setSlideBulletsText(e.target.value)}
                      placeholder="Ý chính 1&#10;Ý chính 2&#10;Ý chính 3"
                      className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900"
                    />
                  </div>
                )}

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Nội dung thuyết minh AI (Transcript)
                </label>
                <textarea
                  rows={4}
                  value={slideTranscript}
                  onChange={(e) => setSlideTranscript(e.target.value)}
                  placeholder="Nội dung dùng cho AI đọc thuyết minh và trả lời học viên..."
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setSlideEditorOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingSlide}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {savingSlide ? 'Đang lưu...' : editingSlide ? 'Lưu thay đổi' : 'Thêm slide'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Slide */}
      {deletingSlideOpen && currentItem && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900">Xóa slide bài giảng</h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc muốn xóa slide &ldquo;{currentItem.title}&rdquo;?
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingSlideBusy}
                onClick={() => setDeletingSlideOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingSlideBusy}
                onClick={() => void handleDeleteCurrentSlide()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deletingSlideBusy ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================================================
 * Real PDF Page & Image Slide Renderers
 * ========================================================= */
function PdfSlideCanvas({
  materialId,
  pageNumber,
  preferPdfPreview,
  pageTag,
  loadPdfDocument,
}: {
  materialId: number;
  pageNumber: number;
  preferPdfPreview?: boolean;
  pageTag?: string;
  loadPdfDocument: (materialId: number, preferPdfPreview?: boolean) => Promise<pdfjsLib.PDFDocumentProxy>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] = useState(16 / 9);

  useEffect(() => {
    let cancelled = false;
    let activeRenderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    const renderPage = async () => {
      setRendering(true);
      setError(null);
      try {
        const pdfDoc = await loadPdfDocument(materialId, preferPdfPreview);
        if (cancelled) return;
        const safePageNum = Math.min(Math.max(1, pageNumber), pdfDoc.numPages);
        const page = await pdfDoc.getPage(safePageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        if (baseViewport.width > 0 && baseViewport.height > 0) {
          setAspectRatio(baseViewport.width / baseViewport.height);
        }

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const targetWidth = 1440 * dpr;
        const scale = Math.max(1.4, Math.min(3.8, targetWidth / Math.max(1, baseViewport.width)));
        const viewport = page.getViewport({ scale });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        const task = page.render({ canvasContext: ctx, viewport });
        activeRenderTask = task;
        await task.promise;
      } catch (err: unknown) {
        if (cancelled) return;
        if (err instanceof Error && err.name === 'RenderingCancelledException') return;
        setError(err instanceof Error ? err.message : 'Không thể hiển thị trang slide PDF.');
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      activeRenderTask?.cancel();
    };
  }, [materialId, pageNumber, preferPdfPreview, loadPdfDocument]);

  return (
    <div
      className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      style={{
        width: `min(100%, 1240px, calc((100dvh - 148px) * ${aspectRatio}))`,
        aspectRatio: String(aspectRatio),
      }}
    >
      {error ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-8 text-center">
          <p className="text-sm font-medium text-red-600">{error}</p>
          <p className="text-xs text-slate-500">
            Hãy nhấn &ldquo;Nạp lại từ file&rdquo; hoặc kiểm tra lại tệp học liệu gốc.
          </p>
        </div>
      ) : (
        <canvas ref={canvasRef} className="block h-full w-full bg-white" />
      )}
      {rendering && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/80 backdrop-blur-[1px]">
          <div className="flex items-center gap-2 rounded-full bg-slate-900/80 px-4 py-2 text-xs font-medium text-white shadow">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Đang hiển thị slide {pageTag || pageNumber}...</span>
          </div>
        </div>
      )}
    </div>
  );
}

function ImageSlideCanvas({
  materialId,
  title,
  loadImageSlideUrl,
}: {
  materialId: number;
  title: string;
  loadImageSlideUrl: (materialId: number) => Promise<string>;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    void loadImageSlideUrl(materialId)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Không thể tải hình ảnh slide.');
      });
    return () => {
      active = false;
    };
  }, [materialId, loadImageSlideUrl]);

  return (
    <div className="relative flex w-full max-w-6xl items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
      {error ? (
        <div className="flex aspect-video w-full items-center justify-center p-8 text-sm text-red-600">
          {error}
        </div>
      ) : src ? (
        <img src={src} alt={title} className="max-h-[calc(100dvh-148px)] w-full object-contain bg-slate-950" />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          <span>Đang tải hình ảnh slide...</span>
        </div>
      )}
    </div>
  );
}

/* =========================================================
 * 16:9 Slide Renderer
 * ========================================================= */
function SlideCanvas({
  slide,
  assistantTitle,
  loadPdfDocument,
  loadImageSlideUrl,
}: {
  slide: LectureSlideItem;
  assistantTitle: string;
  loadPdfDocument: (materialId: number, preferPdfPreview?: boolean) => Promise<pdfjsLib.PDFDocumentProxy>;
  loadImageSlideUrl: (materialId: number) => Promise<string>;
}) {
  const p = slide.slidePayload;

  if (p.theme === 'pdf_page' && p.materialId && p.pdfPage) {
    return (
      <PdfSlideCanvas
        materialId={p.materialId}
        pageNumber={p.pdfPage}
        preferPdfPreview={p.preferPdfPreview}
        pageTag={p.pageTag}
        loadPdfDocument={loadPdfDocument}
      />
    );
  }

  if (p.theme === 'image_slide' && p.materialId) {
    return (
      <ImageSlideCanvas
        materialId={p.materialId}
        title={p.headline || slide.title}
        loadImageSlideUrl={loadImageSlideUrl}
      />
    );
  }

  if (p.theme === 'cover') {
    return (
      <div className="relative flex aspect-video w-full max-w-5xl flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#6B0F23] via-[#8F152F] to-[#4C0B19] p-10 text-white shadow-xl">
        <div className="flex items-center justify-between border-b border-white/15 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-white font-bold text-[#8F152F] shadow">
              AI
            </div>
            <div className="text-[11px] font-semibold tracking-wider text-rose-100/90">
              {p.kicker}
            </div>
          </div>
          <span className="font-mono text-xs text-rose-200/80 tabular-nums">{p.pageTag}</span>
        </div>

        <div className="my-auto">
          <div className="text-xs font-bold tracking-widest text-amber-300">{p.moduleTag}</div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-5xl">
            {p.headline}
          </h1>
          <div className="mt-6 h-px w-48 bg-amber-300/60" />
          <div className="mt-4 text-sm font-bold tracking-widest text-amber-300">{p.sessionTag}</div>
          <p className="mt-1.5 text-lg text-rose-50/95 sm:text-xl">{p.subtitle}</p>
        </div>

        <div className="text-xs text-rose-200/70">AI TRỢ GIẢNG · Học liệu số hóa tương tác</div>
      </div>
    );
  }

  if (p.theme === 'callout') {
    return (
      <div className="relative flex aspect-video w-full max-w-5xl flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#6B0F23] via-[#7E142A] to-[#490A17] p-10 text-white shadow-xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tracking-widest text-amber-300">{p.kicker}</span>
          <span className="font-mono text-xs text-rose-200/75 tabular-nums">{p.pageTag}</span>
        </div>

        <div className="my-auto space-y-6">
          <h2 className="text-2xl font-bold leading-snug text-white sm:text-3xl">{p.headline}</h2>
          {p.highlightBox && (
            <div className="rounded-xl border border-amber-300/30 bg-black/25 px-6 py-4 text-base text-rose-100">
              {p.highlightBox}
            </div>
          )}
        </div>

        <div className="h-1 w-24 rounded-full bg-amber-300/70" />
      </div>
    );
  }

  if (p.theme === 'code') {
    return (
      <div className="relative flex aspect-video w-full max-w-5xl flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-10 shadow-xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tracking-widest text-[#8F152F]">{p.kicker}</span>
          <span className="font-mono text-xs text-slate-400 tabular-nums">{p.pageTag}</span>
        </div>

        <div className="my-auto">
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">{p.headline}</h2>
          <pre className="mt-5 overflow-x-auto rounded-xl bg-slate-900 p-5 font-mono text-xs leading-relaxed text-emerald-300 sm:text-sm">
            <code>{p.codeSnippet}</code>
          </pre>
        </div>

        <div className="text-xs text-slate-400">AI TRỢ GIẢNG · Chuẩn hóa dữ liệu tiếng Việt</div>
      </div>
    );
  }

  // Objectives / Architecture / Comparison white-board slide
  return (
    <div className="relative flex aspect-video w-full max-w-5xl flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-10 shadow-xl">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold tracking-widest text-[#8F152F]">
          {p.kicker || 'NỘI DUNG CHÍNH'}
        </span>
        <span className="font-mono text-xs text-slate-400 tabular-nums">{p.pageTag}</span>
      </div>

      <div className="my-auto">
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">{p.headline}</h2>
        <div className="mt-7 space-y-5">
          {(p.bullets ?? []).map((b, i) => (
            <div key={i} className="flex items-center gap-4">
              <div className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full bg-[#8F152F] px-2.5 text-xs font-bold text-white">
                {b.num || i + 1}
              </div>
              <p className="text-base font-medium leading-snug text-slate-800 sm:text-lg">
                {b.title}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-400">
        <span>{assistantTitle}</span>
        <span className="font-mono">{p.pageTag}</span>
      </div>
    </div>
  );
}
