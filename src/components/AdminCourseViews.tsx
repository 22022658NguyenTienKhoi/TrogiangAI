import React, { useMemo, useState } from 'react';
import { Check, Download, Filter, Pencil, Save, Search, X } from 'lucide-react';
import {
  type AssistantItemSummary,
  type ChatFeedbackRecord,
  type ClassItem,
  FEEDBACK_REASONS,
  type GradeRow,
} from '../types/lms.ts';

/* =========================================================
 * 1. AI CHAT FEEDBACK MODERATION (PHẢN HỒI CHAT AI)
 * ========================================================= */
export function ChatFeedbackView({
  feedback,
  classes,
  assistants,
  loading,
  onUpdateStatus,
}: {
  feedback: ChatFeedbackRecord[];
  classes: ClassItem[];
  assistants: AssistantItemSummary[];
  loading: boolean;
  onUpdateStatus: (id: number, status: 'open' | 'reviewed' | 'resolved') => Promise<void>;
}) {
  const [classFilter, setClassFilter] = useState('all');
  const [assistantFilter, setAssistantFilter] = useState('all');
  const [senderQuery, setSenderQuery] = useState('');
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const toggleReason = (reason: string) => {
    setSelectedReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason],
    );
  };

  const filtered = useMemo(() => {
    const q = senderQuery.trim().toLowerCase();
    return feedback.filter((item) => {
      if (classFilter !== 'all' && String(item.classId) !== classFilter) return false;
      if (assistantFilter !== 'all' && String(item.assistantId) !== assistantFilter) return false;
      if (
        q &&
        !item.senderName.toLowerCase().includes(q) &&
        !item.senderEmail.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (selectedReasons.length > 0) {
        const hasMatch = selectedReasons.some((r) => item.reasons.includes(r));
        if (!hasMatch) return false;
      }
      return true;
    });
  }, [feedback, classFilter, assistantFilter, senderQuery, selectedReasons]);

  const handleStatusChange = async (id: number, status: 'open' | 'reviewed' | 'resolved') => {
    setUpdatingId(id);
    try {
      await onUpdateStatus(id, status);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#F8FAFC]">
      <div className="border-b border-slate-200 bg-white px-6 py-4">
        <h2 className="text-xl font-bold text-slate-900">Phản hồi Chat AI</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Xem và lọc phản hồi về câu trả lời AI trong Trợ giảng
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* Filter card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Lớp</label>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">Tất cả lớp</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Trợ giảng</label>
              <select
                value={assistantFilter}
                onChange={(e) => setAssistantFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">Tất cả trợ giảng</option>
                {assistants.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Người gửi (tên hoặc email)
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={senderQuery}
                  onChange={(e) => setSenderQuery(e.target.value)}
                  placeholder="Tìm theo tên hoặc email..."
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 13 Taxonomy Filter Buttons */}
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Lý do phản hồi (có thể chọn nhiều)
              </span>
              {selectedReasons.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedReasons([])}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Xóa bộ lọc ({selectedReasons.length})
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {FEEDBACK_REASONS.map((reason) => {
                const active = selectedReasons.includes(reason);
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => toggleReason(reason)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/50'
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Queue table */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-100 px-5 py-3.5 text-sm font-semibold text-slate-700 tabular-nums">
            Tổng <span className="text-slate-900">{filtered.length}</span> phản hồi
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Thời gian</th>
                  <th className="px-4 py-3 whitespace-nowrap">Người gửi</th>
                  <th className="px-4 py-3 whitespace-nowrap">Lớp</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trợ giảng</th>
                  <th className="px-4 py-3 whitespace-nowrap">Slide</th>
                  <th className="px-4 py-3">Lý do</th>
                  <th className="px-4 py-3 whitespace-nowrap">Trạng thái</th>
                  <th className="px-4 py-3 whitespace-nowrap">Người xử lý</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                      Đang tải dữ liệu...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center text-sm text-slate-400">
                      Chưa có phản hồi nào
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {new Date(row.createdAt).toLocaleString('vi-VN', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">{row.senderName}</div>
                        <div className="text-xs text-slate-500">{row.senderEmail}</div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                        {row.className || 'ArgiBank'}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                        {row.assistantTitle}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {row.slideLabel}
                      </td>
                      <td className="max-w-xs px-4 py-3.5">
                        <div className="text-xs font-medium text-slate-800">
                          {row.reasons.join(' · ')}
                        </div>
                        {row.comment && (
                          <div className="mt-1 text-xs text-slate-500">{row.comment}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <select
                          disabled={updatingId === row.id}
                          value={row.status}
                          onChange={(e) =>
                            void handleStatusChange(
                              row.id,
                              e.target.value as 'open' | 'reviewed' | 'resolved',
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold focus:outline-none ${
                            row.status === 'resolved'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : row.status === 'reviewed'
                                ? 'border-amber-200 bg-amber-50 text-amber-700'
                                : 'border-red-200 bg-red-50 text-red-700'
                          }`}
                        >
                          <option value="open">Chờ xử lý</option>
                          <option value="reviewed">Đang xem xét</option>
                          <option value="resolved">Đã xử lý</option>
                        </select>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {row.handlerName || '—'}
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
  );
}

/* =========================================================
 * 2. GRADEBOOK (ĐIỂM SỐ)
 * ========================================================= */
export function GradebookView({
  classes,
  grades,
  selectedClassId,
  loading,
  onSelectClass,
  onSaveGrades,
  onExportCsv,
}: {
  classes: ClassItem[];
  grades: GradeRow[];
  selectedClassId: number | null;
  loading: boolean;
  onSelectClass: (classId: number | null) => void;
  onSaveGrades: (
    updates: Array<{ id: number; selfStudyScore: number; quizAvgScore: number }>,
  ) => Promise<void>;
  onExportCsv: (classId: number) => Promise<void>;
}) {
  const [nameFilter, setNameFilter] = useState('all');
  const [emailFilter, setEmailFilter] = useState('all');
  const [isEditing, setIsEditing] = useState(false);
  const [draftScores, setDraftScores] = useState<
    Record<number, { selfStudyScore: string; quizAvgScore: string }>
  >({});
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;

  const filteredRows = useMemo(() => {
    return grades.filter((r) => {
      if (nameFilter !== 'all' && r.fullName !== nameFilter) return false;
      if (emailFilter !== 'all' && r.email !== emailFilter) return false;
      return true;
    });
  }, [grades, nameFilter, emailFilter]);

  const startEditing = () => {
    const initial: Record<number, { selfStudyScore: string; quizAvgScore: string }> = {};
    for (const r of grades) {
      initial[r.id] = {
        selfStudyScore: String(r.selfStudyScore),
        quizAvgScore: String(r.quizAvgScore),
      };
    }
    setDraftScores(initial);
    setIsEditing(true);
    setSavedNotice(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updates = Object.entries(draftScores).map(([idStr, vals]) => ({
        id: Number(idStr),
        selfStudyScore: Number(vals.selfStudyScore) || 0,
        quizAvgScore: Number(vals.quizAvgScore) || 0,
      }));
      await onSaveGrades(updates);
      setIsEditing(false);
      setSavedNotice('Đã lưu bảng điểm thành công.');
      setTimeout(() => setSavedNotice(null), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    if (!selectedClassId) return;
    setExporting(true);
    try {
      await onExportCsv(selectedClassId);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#F8FAFC]">
      <div className="border-b border-slate-200 bg-white px-6 py-4">
        <h2 className="text-xl font-bold text-slate-900">Điểm số</h2>
        <p className="mt-0.5 text-sm text-slate-500">Quản lý điểm số sinh viên</p>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* Filter bar */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Lớp <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedClassId ? String(selectedClassId) : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setNameFilter('all');
                  setEmailFilter('all');
                  setIsEditing(false);
                  onSelectClass(val ? Number(val) : null);
                }}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Chọn lớp...</option>
                {classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Họ tên</label>
              <select
                disabled={!selectedClassId}
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Tất cả sinh viên</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.fullName}>
                    {g.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Email</label>
              <select
                disabled={!selectedClassId}
                value={emailFilter}
                onChange={(e) => setEmailFilter(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">Tất cả email</option>
                {grades.map((g) => (
                  <option key={g.id} value={g.email}>
                    {g.email}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Summary & Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <div className="space-y-0.5 text-sm">
              <div className="text-slate-600">
                Lớp:{' '}
                <span className="font-semibold text-blue-600">
                  {selectedClass ? selectedClass.name : 'Chưa chọn'}
                </span>
              </div>
              <div className="text-slate-600 tabular-nums">
                Sinh viên:{' '}
                <span className="font-semibold text-blue-600">
                  {selectedClass ? selectedClass.studentCount : 0}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {savedNotice && (
                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                  <Check className="h-4 w-4" /> {savedNotice}
                </span>
              )}

              <button
                type="button"
                disabled={!selectedClassId || exporting}
                onClick={() => void handleExport()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                <span>{exporting ? 'Đang xuất...' : 'Tải xuống'}</span>
              </button>

              {isEditing ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-4 w-4" /> Hủy
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!selectedClassId || filteredRows.length === 0}
                  onClick={startEditing}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#5B5CE6] px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Pencil className="h-4 w-4" />
                  <span>Chỉnh sửa</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Grade Table or Empty Filter State matching video 05:58 */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {!selectedClassId ? (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <Filter className="h-9 w-9 text-slate-300" />
              <h3 className="mt-3 text-base font-bold text-slate-800">Chọn bộ lọc để xem điểm</h3>
              <p className="mt-1 text-sm text-slate-500">
                Sử dụng các bộ lọc bên trên để hiển thị điểm số sinh viên.
              </p>
            </div>
          ) : loading ? (
            <div className="py-16 text-center text-sm text-slate-500">Đang tải bảng điểm...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="w-14 px-4 py-3.5 text-center">#</th>
                    <th className="px-4 py-3.5">Mã sinh viên</th>
                    <th className="px-4 py-3.5">Họ đệm</th>
                    <th className="px-4 py-3.5">Tên</th>
                    <th className="px-4 py-3.5">Lớp</th>
                    <th className="px-4 py-3.5 text-center">Điểm tự học</th>
                    <th className="px-4 py-3.5 text-center">Điểm TB các bài tập</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row, idx) => {
                    const draft = draftScores[row.id];
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-center font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                          {row.studentCode}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.lastName || '—'}</td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{row.firstName}</td>
                        <td className="px-4 py-3 text-slate-600">{row.className}</td>
                        <td className="px-4 py-3 text-center font-mono text-sm text-slate-800 tabular-nums">
                          {isEditing && draft ? (
                            <input
                              type="number"
                              min={0}
                              max={10}
                              step={0.01}
                              value={draft.selfStudyScore}
                              onChange={(e) =>
                                setDraftScores((prev) => ({
                                  ...prev,
                                  [row.id]: { ...prev[row.id], selfStudyScore: e.target.value },
                                }))
                              }
                              className="h-8 w-20 rounded border border-blue-400 px-2 text-center text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                            />
                          ) : (
                            row.selfStudyScore
                          )}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-sm font-medium text-slate-900 tabular-nums">
                          {isEditing && draft ? (
                            <input
                              type="number"
                              min={0}
                              max={10}
                              step={0.01}
                              value={draft.quizAvgScore}
                              onChange={(e) =>
                                setDraftScores((prev) => ({
                                  ...prev,
                                  [row.id]: { ...prev[row.id], quizAvgScore: e.target.value },
                                }))
                              }
                              className="h-8 w-20 rounded border border-blue-400 px-2 text-center text-sm focus:outline-none focus:ring-2 focus:ring-blue-200"
                            />
                          ) : (
                            row.quizAvgScore
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
