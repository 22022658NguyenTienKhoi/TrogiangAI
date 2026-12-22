import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface CourseAnalyticsData {
  courseCode: string;
  classes: Array<{ id: number; name: string }>;
  scoreDistribution: Array<{ score: number; count: number }>;
  progressByAssistant: Array<{ name: string; donePct: number; remainingPct: number }>;
  quizCompletion: Array<{ name: string; value: number; color: string }>;
  classAverages: Array<{ className: string; shortName: string; avgScore: number }>;
  topScores: Array<{
    assistantTitle: string;
    className: string;
    fullName: string;
    email: string;
    highestScore: number;
  }>;
  monitoringRows: Array<{
    index: number;
    fullName: string;
    email: string;
    className: string;
    assistantTitle: string;
    totalSlides: number;
    completedSlides: number;
    progressPct: number;
    selfStudyScore: number;
    quizAvgScore: number;
  }>;
}

export interface GlobalAnalyticsData {
  courseCount: number;
  classCount: number;
  classHeadcounts: Array<{ name: string; shortName: string; studentCount: number }>;
  completionBreakdown: Array<{ name: string; value: number; color: string }>;
  totalAttempts: number;
  passFailBreakdown: Array<{ name: string; value: number; color: string }>;
  topScoresByModule: Array<{
    assistantTitle: string;
    email: string;
    fullName: string;
    score: number;
  }>;
  averageScores: Array<{
    email: string;
    fullName: string;
    avgScore: number;
    quizAvg: number;
  }>;
}

/* =========================================================
 * 1. INSTRUCTOR MONITORING (GIÁM SÁT - DÀNH CHO GIẢNG VIÊN)
 * ========================================================= */
export function MonitoringDashboardView({
  courseTitle,
  data,
  loading,
}: {
  courseTitle: string;
  data: CourseAnalyticsData | null;
  loading: boolean;
}) {
  const [activeTab, setActiveTab] = useState<'self-study' | 'exercises' | 'summary'>('self-study');
  const [classFilter, setClassFilter] = useState('all');
  const [nameFilter, setNameFilter] = useState('');
  const [emailFilter, setEmailFilter] = useState('');

  const availableClasses = useMemo(() => {
    const names = new Set<string>();
    data?.classes?.forEach((c) => names.add(c.name));
    data?.monitoringRows?.forEach((r) => {
      if (r.className) names.add(r.className);
    });
    return Array.from(names);
  }, [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const nq = nameFilter.trim().toLowerCase();
    const eq = emailFilter.trim().toLowerCase();
    return data.monitoringRows.filter((r) => {
      if (classFilter !== 'all' && r.className !== classFilter) return false;
      if (nq && !r.fullName.toLowerCase().includes(nq)) return false;
      if (eq && !r.email.toLowerCase().includes(eq)) return false;
      return true;
    });
  }, [data, classFilter, nameFilter, emailFilter]);

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-slate-200 px-6 pt-5 pb-3">
        <h2 className="text-lg font-bold text-slate-900">Giám sát (dành cho giảng viên)</h2>

        {/* Tabs: Tự học | Bài tập | Tổng hợp điểm */}
        <div className="mt-4 flex items-center gap-6 border-b border-slate-100">
          {[
            { id: 'self-study', label: 'Tự học' },
            { id: 'exercises', label: 'Bài tập' },
            { id: 'summary', label: 'Tổng hợp điểm' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'self-study' | 'exercises' | 'summary')}
              className={`border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {data?.courseCode && (
            <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono">
              Mã: {data.courseCode}
            </span>
          )}
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1">
            Học phần: <strong className="font-semibold text-slate-800">{courseTitle}</strong>
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Lọc theo lớp"
            className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Lớp: Tất cả</option>
            {availableClasses.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={nameFilter}
            onChange={(e) => setNameFilter(e.target.value)}
            placeholder="Lọc theo họ tên..."
            className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <input
            type="text"
            value={emailFilter}
            onChange={(e) => setEmailFilter(e.target.value)}
            placeholder="Lọc theo email..."
            className="h-8 rounded-md border border-slate-200 px-2.5 text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Main data table */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-800">
            {activeTab === 'self-study'
              ? 'Tiến độ học tập của từng sinh viên'
              : activeTab === 'exercises'
                ? 'Kết quả hoàn thành bài tập theo sinh viên'
                : 'Tổng hợp điểm tự học và bài tập'}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="w-12 px-4 py-3">#</th>
                  <th className="px-4 py-3">Họ và tên</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Lớp</th>
                  <th className="px-4 py-3">Trợ giảng</th>
                  {activeTab === 'self-study' ? (
                    <>
                      <th className="px-4 py-3 text-right">Số slide</th>
                      <th className="px-4 py-3 text-right">Đã làm</th>
                      <th className="px-4 py-3 text-right">Tiến độ</th>
                    </>
                  ) : activeTab === 'exercises' ? (
                    <>
                      <th className="px-4 py-3 text-right">Điểm TB bài tập</th>
                      <th className="px-4 py-3 text-right">Xếp loại</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3 text-right">Điểm tự học</th>
                      <th className="px-4 py-3 text-right">Điểm bài tập</th>
                      <th className="px-4 py-3 text-right">Tổng kết</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sm text-slate-500">
                      Đang tải báo cáo giám sát...
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => {
                    const combined = Number(((r.selfStudyScore + r.quizAvgScore) / 2).toFixed(2));
                    return (
                      <tr key={r.email} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                          {r.index}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.fullName}</td>
                        <td className="px-4 py-3 text-xs text-blue-600">{r.email}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{r.className}</td>
                        <td className="px-4 py-3 text-xs text-slate-700">{r.assistantTitle}</td>
                        {activeTab === 'self-study' ? (
                          <>
                            <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                              {r.totalSlides}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                              {r.completedSlides}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                              <span
                                className={
                                  r.progressPct >= 80
                                    ? 'text-emerald-600'
                                    : r.progressPct >= 30
                                      ? 'text-amber-600'
                                      : 'text-slate-600'
                                }
                              >
                                {r.progressPct}%
                              </span>
                            </td>
                          </>
                        ) : activeTab === 'exercises' ? (
                          <>
                            <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                              {r.quizAvgScore}
                            </td>
                            <td className="px-4 py-3 text-right text-xs font-medium">
                              {r.quizAvgScore >= 8
                                ? 'Giỏi'
                                : r.quizAvgScore >= 5
                                  ? 'Đạt'
                                  : 'Cần ôn tập'}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              {r.selfStudyScore}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              {r.quizAvgScore}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-bold text-blue-700 tabular-nums">
                              {combined}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })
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
 * 2. COURSE ANALYTICS (PHÂN TÍCH HỌC PHẦN)
 * ========================================================= */
export function CourseAnalyticsView({
  courseTitle,
  data,
  loading,
}: {
  courseTitle: string;
  data: CourseAnalyticsData | null;
  loading: boolean;
}) {
  if (loading || !data) {
    return (
      <div className="flex h-full items-center justify-center bg-white text-sm text-slate-500">
        Đang tải dữ liệu phân tích học phần...
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[#F8FAFC]">
      <div className="border-b border-slate-200 bg-white px-6 py-4">
        <h2 className="text-lg font-bold text-slate-900">Phân tích học phần</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono">
            Mã: {data.courseCode}
          </span>
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1">
            Học phần: <strong className="text-slate-800">{courseTitle}</strong>
          </span>
        </div>
      </div>

      <div className="space-y-5 p-6">
        {/* Top row: Score distribution + Progress stacked horizontal bar */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-bold text-slate-800">
              Phân bố điểm số của sinh viên theo thang điểm 1–10
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.scoreDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="score" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="count"
                    name="Số lượng sinh viên"
                    stroke="#F59E0B"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#F59E0B' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-bold text-slate-800">Tiến độ học theo trợ giảng</h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.progressByAssistant} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="donePct" stackId="a" name="Phần trăm đã làm" fill="#F59E0B" />
                  <Bar dataKey="remainingPct" stackId="a" name="Phần trăm chưa làm" fill="#E2E8F0" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Second row: Quiz completion pie + Class average bar */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-bold text-slate-800">Tỷ lệ sinh viên làm bài</h3>
            <div className="h-56 w-full">
              {data.quizCompletion.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Chưa có dữ liệu làm bài
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.quizCompletion}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label={({ name, value }) => `${name}: ${value}%`}
                    >
                      {data.quizCompletion.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-bold text-slate-800">Điểm trung bình các lớp</h3>
            <div className="h-56 w-full">
              {data.classAverages.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Chưa có lớp nào gắn với học phần này
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.classAverages}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="shortName" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="avgScore" name="Điểm trung bình" fill="#2563EB" radius={[6, 6, 0, 0]} barSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Top scores table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-800">
            Điểm cao nhất theo trợ giảng
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Trợ giảng</th>
                  <th className="px-4 py-3">Lớp</th>
                  <th className="px-4 py-3">Họ tên</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3 text-right">Điểm cao nhất</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.topScores.map((row) => (
                  <tr key={`${row.assistantTitle}-${row.email}`} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{row.assistantTitle}</td>
                    <td className="px-4 py-2.5 text-slate-600">{row.className}</td>
                    <td className="px-4 py-2.5 text-slate-800">{row.fullName}</td>
                    <td className="px-4 py-2.5 text-xs text-blue-600">{row.email}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700 tabular-nums">
                      {row.highestScore}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================================================
 * 3. GLOBAL ANALYTICS (PHÂN TÍCH TỔNG QUAN)
 * ========================================================= */
export function GlobalAnalyticsView({
  data,
  loading,
}: {
  data: GlobalAnalyticsData | null;
  loading: boolean;
}) {
  if (loading || !data) {
    return (
      <div className="flex h-full items-center justify-center bg-white text-sm text-slate-500">
        Đang tải dữ liệu phân tích tổng quan...
      </div>
    );
  }

  const totalPassFail = data.passFailBreakdown.reduce((acc, item) => acc + item.value, 0);

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[#F8FAFC]">
      <div className="border-b border-slate-200 bg-white px-6 py-4">
        <h2 className="text-lg font-bold text-slate-900">Phân tích tổng quan</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 tabular-nums">
            Học phần: <strong className="text-slate-800">{data.courseCount}</strong>
          </span>
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 tabular-nums">
            Lớp học: <strong className="text-slate-800">{data.classCount}</strong>
          </span>
          <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 tabular-nums">
            Tổng lượt làm bài: <strong className="text-slate-800">{data.totalAttempts}</strong>
          </span>
        </div>
      </div>

      <div className="space-y-5 p-6">
        {/* Top 3 KPI charts matching video 06:41 */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Student headcount per class */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-800">Số lượng sinh viên của lớp</h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.classHeadcounts}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortName" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="studentCount"
                    name="Số sinh viên"
                    fill="#F59E0B"
                    radius={[5, 5, 0, 0]}
                    barSize={40}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Quiz completion donut */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-800">Tỷ lệ hoàn thành bài kiểm tra</h3>
            <div className="relative h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.completionBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {data.completionBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
                <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {data.totalAttempts}
                </span>
                <span className="text-[10px] font-semibold uppercase text-slate-500">Tổng</span>
              </div>
            </div>
          </div>

          {/* Pass / Fail donut */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-slate-800">Tỷ lệ Pass/Fail</h3>
            <div className="relative h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.passFailBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {data.passFailBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-6">
                <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {totalPassFail}
                </span>
                <span className="text-[10px] font-semibold uppercase text-slate-500">Tổng</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 2 tables */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-800">
              Điểm cao nhất của từng học phần
            </div>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Học phần</th>
                    <th className="px-4 py-2.5">Email</th>
                    <th className="px-4 py-2.5 text-right">Điểm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.topScoresByModule.map((row, idx) => (
                    <tr key={`${row.assistantTitle}-${idx}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {row.assistantTitle}
                      </td>
                      <td className="px-4 py-2.5 text-blue-600">{row.email}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700 tabular-nums">
                        {row.score}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-800">
              Danh sách điểm trung bình
            </div>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">Email</th>
                    <th className="px-4 py-2.5">Họ tên</th>
                    <th className="px-4 py-2.5 text-right">Điểm TB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.averageScores.map((row) => (
                    <tr key={row.email} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-blue-600">{row.email}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{row.fullName}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {row.avgScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
