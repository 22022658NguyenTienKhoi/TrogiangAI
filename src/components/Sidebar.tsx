import React, { useEffect, useState } from 'react';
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
  Plus,
  Repeat,
  ShieldCheck,
  Table2,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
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
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onSelectGlobalRoute: (route: GlobalRoute) => void;
  onSelectCourseRoute: (route: CourseRoute) => void;
  onBackToCourses: () => void;
  onSwitchRole: (role: UserRole) => Promise<void>;
  onUpdateProfile: (payload: { fullName: string; studentCode: string | null }) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function Sidebar({
  user,
  selectedCourse,
  globalRoute,
  courseRoute,
  mobileOpen = false,
  onCloseMobile,
  onSelectGlobalRoute,
  onSelectCourseRoute,
  onBackToCourses,
  onSwitchRole,
  onUpdateProfile,
  onLogout,
}: SidebarProps) {
  const [materialsExpanded, setMaterialsExpanded] = useState(true);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [pendingRole, setPendingRole] = useState<UserRole>(user.activeRole);
  const [switchingRole, setSwitchingRole] = useState(false);

  // Profile & change password modal state
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileName, setProfileName] = useState(user.fullName);
  const [profileCode, setProfileCode] = useState(user.studentCode ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  // Admin user management modal state
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [usersList, setUsersList] = useState<AppUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserCode, setNewUserCode] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('instructor');
  const [creatingUser, setCreatingUser] = useState(false);
  const [userMgmtError, setUserMgmtError] = useState<string | null>(null);

  const effectiveBaseRole: UserRole = user.baseRole ?? user.activeRole;
  const isBaseAdmin = effectiveBaseRole === 'admin';
  const allowedSwitchRoles: UserRole[] = isBaseAdmin
    ? ['admin', 'instructor', 'student']
    : effectiveBaseRole === 'instructor'
      ? ['instructor', 'student']
      : ['student'];
  const isInstructor = user.activeRole === 'instructor' || user.activeRole === 'admin';
  const initialLetter = (user.fullName || user.email || 'U').trim().charAt(0).toUpperCase();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (usersModalOpen) setUsersModalOpen(false);
      else if (profileModalOpen) setProfileModalOpen(false);
      else if (roleModalOpen) setRoleModalOpen(false);
      else if (accountMenuOpen) setAccountMenuOpen(false);
      else if (mobileOpen) onCloseMobile?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [usersModalOpen, profileModalOpen, roleModalOpen, accountMenuOpen, mobileOpen, onCloseMobile]);

  const handleConfirmRole = async () => {
    setSwitchingRole(true);
    try {
      await onSwitchRole(pendingRole);
      setRoleModalOpen(false);
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    if (!profileName.trim()) {
      setProfileError('Vui lòng nhập họ và tên.');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setProfileError('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        fullName: profileName.trim(),
        studentCode: profileCode.trim() || null,
      });
      if (newPassword) {
        const res = await authFetch('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Không thể đổi mật khẩu.');
        }
        setCurrentPassword('');
        setNewPassword('');
      }
      setProfileSuccess('Đã cập nhật hồ sơ thành công.');
      setTimeout(() => {
        setProfileSuccess(null);
        setProfileModalOpen(false);
      }, 900);
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ.');
    } finally {
      setSavingProfile(false);
    }
  };

  const openUsersModal = async () => {
    setUsersModalOpen(true);
    setUserMgmtError(null);
    setCreateUserOpen(false);
    setLoadingUsers(true);
    try {
      const res = await authFetch('/api/users');
      const data = await res.json();
      if (res.ok && Array.isArray(data.users)) {
        setUsersList(data.users);
      }
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserMgmtError(null);
    if (!newUserName.trim() || !newUserEmail.trim() || newUserPassword.length < 6) {
      setUserMgmtError('Vui lòng nhập họ tên, email và mật khẩu tối thiểu 6 ký tự.');
      return;
    }
    setCreatingUser(true);
    try {
      const res = await authFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: newUserName.trim(),
          email: newUserEmail.trim(),
          password: newUserPassword,
          role: newUserRole,
          studentCode: newUserCode.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể tạo tài khoản.');
      }
      setUsersList((prev) => [...prev, data.user]);
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserCode('');
      setNewUserRole('instructor');
      setCreateUserOpen(false);
    } catch (err: unknown) {
      setUserMgmtError(err instanceof Error ? err.message : 'Không thể tạo tài khoản.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleChangeUserRole = async (targetUserId: number, role: UserRole) => {
    setUpdatingUserId(targetUserId);
    setUserMgmtError(null);
    try {
      const res = await authFetch(`/api/users/${targetUserId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể cập nhật vai trò.');
      }
      if (data.user) {
        setUsersList((prev) => prev.map((u) => (u.id === targetUserId ? data.user : u)));
      }
    } catch (err: unknown) {
      setUserMgmtError(err instanceof Error ? err.message : 'Lỗi phân quyền.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleDeleteUser = async (targetUser: AppUser) => {
    setUpdatingUserId(targetUser.id);
    setUserMgmtError(null);
    try {
      const res = await authFetch(`/api/users/${targetUser.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Không thể xóa tài khoản.');
      }
      setUsersList((prev) => prev.filter((u) => u.id !== targetUser.id));
    } catch (err: unknown) {
      setUserMgmtError(err instanceof Error ? err.message : 'Lỗi xóa tài khoản.');
    } finally {
      setUpdatingUserId(null);
    }
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[1px] md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-dvh w-[232px] shrink-0 flex-col bg-gradient-to-b from-[#1346A8] via-[#0F3C96] to-[#0B2E78] text-white shadow-xl transition-transform duration-200 md:static md:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Top brand lockup */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-3">
            <RobotLogo size={38} />
            <span className="text-[15px] font-bold tracking-wide text-white whitespace-nowrap">
              AI TRỢ GIẢNG
            </span>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1 text-blue-200 hover:bg-white/10 hover:text-white md:hidden"
              aria-label="Đóng menu"
            >
              <X className="h-5 w-5" />
            </button>
          )}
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
                <div className="truncate text-xs font-semibold text-slate-900">{user.fullName}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Vai trò: {ROLE_LABELS[user.activeRole]}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  setProfileName(user.fullName);
                  setProfileCode(user.studentCode ?? '');
                  setCurrentPassword('');
                  setNewPassword('');
                  setProfileError(null);
                  setProfileSuccess(null);
                  setProfileModalOpen(true);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
              >
                <UserCog className="h-4 w-4 text-slate-500" />
                <span>Hồ sơ cá nhân</span>
              </button>
              {(isBaseAdmin || user.activeRole === 'admin') && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    void openUsersModal();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <ShieldCheck className="h-4 w-4 text-slate-500" />
                  <span>Quản lý người dùng</span>
                </button>
              )}
              {allowedSwitchRoles.length > 1 && (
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
              )}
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
            aria-label="Mở menu tài khoản"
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
              {allowedSwitchRoles.map((role) => (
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

      {/* Profile Modal */}
      {profileModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <UserCog className="h-5 w-5 text-blue-600" />
                <h3 className="text-lg font-semibold text-slate-900">Hồ sơ cá nhân</h3>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {profileError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {profileError}
                </div>
              )}
              {profileSuccess && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  {profileSuccess}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  readOnly
                  value={user.email}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Họ và tên <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Mã số (Sinh viên / Giảng viên)
                </label>
                <input
                  type="text"
                  value={profileCode}
                  onChange={(e) => setProfileCode(e.target.value)}
                  placeholder="Tùy chọn"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="border-t border-slate-100 pt-3">
                <div className="mb-2 text-xs font-bold text-slate-700">
                  Đổi mật khẩu (để trống nếu không đổi)
                </div>
                <div className="space-y-2.5">
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Mật khẩu hiện tại"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingProfile ? 'Đang lưu...' : 'Lưu hồ sơ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin User Management Modal */}
      {usersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="flex max-h-[86vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Quản lý tài khoản & Phân quyền
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUserMgmtError(null);
                    setCreateUserOpen((p) => !p);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tạo tài khoản</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUsersModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  aria-label="Đóng"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {createUserOpen && (
              <form
                onSubmit={handleCreateUser}
                className="border-b border-blue-100 bg-blue-50/50 px-6 py-4"
              >
                <div className="mb-3 text-xs font-bold text-blue-900">Tạo tài khoản mới</div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Họ và tên *"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  />
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="Email *"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Mật khẩu (>=6 ký tự) *"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  />
                  <input
                    type="text"
                    value={newUserCode}
                    onChange={(e) => setNewUserCode(e.target.value)}
                    placeholder="Mã số (tùy chọn)"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
                  />
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    aria-label="Vai trò tài khoản mới"
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="student">Sinh viên</option>
                    <option value="instructor">Giảng viên</option>
                    <option value="admin">Quản trị viên</option>
                  </select>
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateUserOpen(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {creatingUser ? 'Đang tạo...' : 'Lưu tài khoản'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex-1 overflow-y-auto p-6">
              {userMgmtError && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {userMgmtError}
                </div>
              )}
              {loadingUsers ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Đang tải danh sách người dùng...
                </div>
              ) : usersList.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Chưa có tài khoản nào trong hệ thống.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Họ tên</th>
                      <th className="px-3 py-2.5">Email</th>
                      <th className="px-3 py-2.5">Mã số</th>
                      <th className="px-3 py-2.5 text-right">Phân quyền</th>
                      <th className="w-12 px-3 py-2.5 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-medium text-slate-900">{u.fullName}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{u.email}</td>
                        <td className="px-3 py-2.5 font-mono text-xs text-slate-500">
                          {u.studentCode || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <select
                            disabled={updatingUserId === u.id}
                            value={u.baseRole ?? u.activeRole}
                            onChange={(e) =>
                              void handleChangeUserRole(u.id, e.target.value as UserRole)
                            }
                            aria-label={`Vai trò của ${u.fullName}`}
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
                          >
                            <option value="student">Sinh viên</option>
                            <option value="instructor">Giảng viên</option>
                            <option value="admin">Quản trị viên</option>
                          </select>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={updatingUserId === u.id || u.id === user.id}
                            onClick={() => void handleDeleteUser(u)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                            title={
                              u.id === user.id
                                ? 'Không thể tự xóa tài khoản đang dùng'
                                : 'Xóa tài khoản'
                            }
                            aria-label={`Xóa tài khoản ${u.fullName}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
