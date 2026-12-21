import React, { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  GraduationCap,
  LogOut,
  Menu,
  MessageSquareWarning,
  MonitorCheck,
  Repeat,
  Table2,
  Users,
  X,
} from 'lucide-react';
import { type AppUser, type CourseItem, ROLE_LABELS, type UserRole } from '../types/lms.ts';
import { RobotLogo } from './CircuitBackdrop.tsx';

export type GlobalRoute = 'courses' | 'classes' | 'analytics';
export type CourseRoute =
  | 'assistants'
  | 'monitoring'
  | 'chat-feedback'
  | 'grades'
  | 'materials-source'
  | 'materials-ai'
  | 'course-analytics';

interface SidebarProps {
  user: AppUser;
  selectedCourse: CourseItem | null;
  globalRoute: GlobalRoute;
  courseRoute: CourseRoute;
  onSelectGlobalRoute: (route: GlobalRoute) => void;
  onSelectCourseRoute: (route: CourseRoute) => void;
  onBackToCourses: () => void;
  onSwitchRole: (role: UserRole) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function Sidebar({
  user,
  selectedCourse,
  globalRoute,
  courseRoute,
  onSelectGlobalRoute,
  onSelectCourseRoute,
  onBackToCourses,
  onSwitchRole,
  onLogout,
}: SidebarProps) {
  const [materialsExpanded, setMaterialsExpanded] = useState(true);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [pendingRole, setPendingRole] = useState<UserRole>(user.activeRole);
  const [switchingRole, setSwitchingRole] = useState(false);

  const isInstructor = user.activeRole === 'instructor' || user.activeRole === 'admin';
  const initialLetter = (user.fullName || user.email || 'U').trim().charAt(0).toUpperCase();

  const handleConfirmRole = async () => {
    setSwitchingRole(true);
    try {
      await onSwitchRole(pendingRole);
      setRoleModalOpen(false);
    } finally {
      setSwitchingRole(false);
    }
  };

  return (
    <>
      <aside className="relative z-20 flex h-screen w-[232px] shrink-0 flex-col bg-gradient-to-b from-[#1346A8] via-[#0F3C96] to-[#0B2E78] text-white shadow-xl">
        {/* Top brand lockup */}
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
          <RobotLogo size={38} />
          <span className="text-[15px] font-bold tracking-wide text-white whitespace-nowrap">
            AI TRỢ GIẢNG
          </span>
        </div>

        {/* Navigation scope */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3">
          {!selectedCourse ? (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectGlobalRoute('courses')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  globalRoute === 'courses'
                    ? 'bg-white/18 text-white shadow-sm'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="truncate">Học phần</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectGlobalRoute('classes')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  globalRoute === 'classes'
                    ? 'bg-white/18 text-white shadow-sm'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" />
                <span className="truncate">Lớp học</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectGlobalRoute('analytics')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  globalRoute === 'analytics'
                    ? 'bg-white/18 text-white shadow-sm'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <BarChart3 className="h-4 w-4 shrink-0" />
                <span className="truncate">Phân tích</span>
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              {/* Back to course list */}
              <button
                type="button"
                onClick={onBackToCourses}
                className="mb-2 flex w-full items-center gap-2 rounded-lg border-b border-white/10 px-2.5 py-2.5 text-left text-sm font-semibold text-white transition-colors hover:bg-white/10"
                title={selectedCourse.title}
              >
                <ArrowLeft className="h-4 w-4 shrink-0 text-blue-200" />
                <span className="truncate">{selectedCourse.title}</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectCourseRoute('assistants')}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  courseRoute === 'assistants'
                    ? 'bg-white/18 text-white shadow-sm'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Bot className="h-4 w-4 shrink-0" />
                <span className="truncate">Trợ giảng</span>
              </button>

              {isInstructor && (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectCourseRoute('monitoring')}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      courseRoute === 'monitoring'
                        ? 'bg-white/18 text-white shadow-sm'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <MonitorCheck className="h-4 w-4 shrink-0" />
                    <span className="truncate">Giám sát</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectCourseRoute('chat-feedback')}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      courseRoute === 'chat-feedback'
                        ? 'bg-white/18 text-white shadow-sm'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <MessageSquareWarning className="h-4 w-4 shrink-0" />
                    <span className="truncate">Phản hồi Chat AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectCourseRoute('grades')}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      courseRoute === 'grades'
                        ? 'bg-white/18 text-white shadow-sm'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Table2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">Điểm số</span>
                  </button>

                  <div>
                    <button
                      type="button"
                      onClick={() => setMaterialsExpanded((prev) => !prev)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-blue-100/85 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <span className="flex items-center gap-3">
                        <FolderOpen className="h-4 w-4 shrink-0" />
                        <span>Học liệu</span>
                      </span>
                      {materialsExpanded ? (
                        <ChevronDown className="h-4 w-4 text-blue-200" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-blue-200" />
                      )}
                    </button>

                    {materialsExpanded && (
                      <div className="mt-0.5 space-y-0.5 pl-4">
                        <button
                          type="button"
                          onClick={() => onSelectCourseRoute('materials-source')}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                            courseRoute === 'materials-source'
                              ? 'bg-white/18 text-white'
                              : 'text-blue-100/80 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Học liệu gốc</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectCourseRoute('materials-ai')}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                            courseRoute === 'materials-ai'
                              ? 'bg-white/18 text-white'
                              : 'text-blue-100/80 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Học liệu AI</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectCourseRoute('course-analytics')}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      courseRoute === 'course-analytics'
                        ? 'bg-white/18 text-white shadow-sm'
                        : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <BarChart3 className="h-4 w-4 shrink-0" />
                    <span className="truncate">Phân tích</span>
                  </button>
                </>
              )}
            </div>
          )}
        </nav>

        {/* Footer account bar + popover */}
        <div className="relative border-t border-white/10 p-3">
          {accountMenuOpen && (
            <div className="absolute bottom-[68px] left-3 right-3 z-30 rounded-xl border border-slate-200 bg-white py-2 text-slate-800 shadow-2xl">
              <div className="border-b border-slate-100 px-3.5 py-2">
                <div className="text-xs font-semibold text-slate-900">Tài khoản</div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Vai trò: {ROLE_LABELS[user.activeRole]}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setPendingRole(user.activeRole);
                  setRoleModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
              >
                <Repeat className="h-4 w-4 text-slate-500" />
                <span>Chuyển vai trò</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  void onLogout();
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setAccountMenuOpen((prev) => !prev)}
            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/10"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-[#1346A8]">
              {initialLetter}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-medium text-white">{user.email}</div>
              <div className="truncate text-[11px] text-blue-200/85">
                {ROLE_LABELS[user.activeRole]}
              </div>
            </div>
            <Menu className="h-4 w-4 shrink-0 text-blue-200" />
          </button>
        </div>
      </aside>

      {/* Role Switcher Modal matching video 06:31 */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <Repeat className="h-5 w-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-slate-900">Chuyển đổi vai trò</h3>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2 text-sm text-slate-600">
              Chọn vai trò bạn muốn sử dụng. Giao diện và quyền thao tác sẽ được cập nhật ngay sau
              khi chuyển đổi.
            </p>

            <div className="mt-5 space-y-2.5">
              {(['instructor', 'student', 'admin'] as UserRole[]).map((role) => (
                <label
                  key={role}
                  className={`flex cursor-pointer items-center justify-between rounded-xl border px-4 py-3 transition-colors ${
                    pendingRole === role
                      ? 'border-blue-500 bg-blue-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="role-choice"
                      checked={pendingRole === role}
                      onChange={() => setPendingRole(role)}
                      className="h-4 w-4 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm font-medium text-slate-900">
                      {ROLE_LABELS[role]}
                    </span>
                  </div>
                  {user.activeRole === role && (
                    <span className="text-xs font-medium text-blue-600">(Hiện tại)</span>
                  )}
                </label>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={switchingRole || pendingRole === user.activeRole}
                onClick={handleConfirmRole}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {switchingRole ? 'Đang chuyển...' : 'Chuyển vai trò'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
