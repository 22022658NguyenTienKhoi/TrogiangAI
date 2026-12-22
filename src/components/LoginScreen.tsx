import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, X, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import {
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase.ts';
import { CircuitSvgOverlay, RobotLogo } from './CircuitBackdrop.tsx';

interface LoginScreenProps {
  onSignedIn?: () => void;
}

function mapAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : '';
  if (msg.includes('popup-closed')) return 'Bạn đã đóng cửa sổ đăng nhập Google.';
  if (msg.includes('invalid-credential') || msg.includes('wrong-password') || msg.includes('user-not-found')) {
    return 'Email hoặc mật khẩu không chính xác.';
  }
  if (msg.includes('email-already-in-use')) {
    return 'Email này đã được đăng ký. Vui lòng chuyển sang Đăng nhập.';
  }
  if (msg.includes('weak-password')) {
    return 'Mật khẩu phải có ít nhất 6 ký tự.';
  }
  if (msg.includes('invalid-email')) {
    return 'Địa chỉ email không hợp lệ.';
  }
  if (msg.includes('too-many-requests')) {
    return 'Quá nhiều lần thử. Vui lòng đợi ít phút rồi thử lại.';
  }
  return 'Không thể xác thực tài khoản lúc này. Vui lòng thử lại.';
}

export function LoginScreen({ onSignedIn }: LoginScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);
  const [toastSuccess, setToastSuccess] = useState<string | null>(null);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setToastError(null);
    setToastSuccess(null);
    if (mode === 'signup' && !fullName.trim()) {
      setToastError('Vui lòng nhập họ và tên.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(email.trim(), password, fullName.trim());
      } else {
        await signInWithEmail(email.trim(), password);
      }
      onSignedIn?.();
    } catch (err: unknown) {
      setToastError(mapAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setToastError(null);
    setToastSuccess(null);
    if (!email.trim()) {
      setToastError('Vui lòng nhập địa chỉ email trước khi đặt lại mật khẩu.');
      return;
    }
    try {
      await resetPassword(email.trim());
      setToastSuccess('Đã gửi liên kết đặt lại mật khẩu tới email của bạn.');
    } catch (err: unknown) {
      setToastError(mapAuthError(err));
    }
  };

  const handleGoogleLogin = async () => {
    setToastError(null);
    setToastSuccess(null);
    setOauthLoading(true);
    try {
      await signInWithGoogle();
      onSignedIn?.();
    } catch (err: unknown) {
      setToastError(mapAuthError(err));
    } finally {
      setOauthLoading(false);
    }
  };

  return (
    <div className="circuit-canvas relative flex min-h-dvh w-full overflow-hidden">
      <CircuitSvgOverlay showCenterEmblem />

      {toastError && (
        <div
          role="alert"
          className="fixed left-1/2 top-5 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-red-200 bg-white px-4 py-3.5 text-sm text-slate-800 shadow-xl"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
          <div className="flex-1 leading-snug">{toastError}</div>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Đóng thông báo"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {toastSuccess && (
        <div
          role="status"
          className="fixed left-1/2 top-5 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3.5 text-sm text-slate-800 shadow-xl"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
          <div className="flex-1 leading-snug">{toastSuccess}</div>
          <button
            type="button"
            onClick={() => setToastSuccess(null)}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Đóng thông báo"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Left 58% branded visual canvas */}
      <div className="relative z-10 hidden flex-col justify-between p-12 text-white lg:flex lg:w-[58%]">
        <div className="flex items-center gap-3">
          <RobotLogo size={42} />
          <span className="text-lg font-bold tracking-wide text-white">AI TRỢ GIẢNG</span>
        </div>

        <div className="max-w-lg pb-12">
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
            Nền tảng học tập cá nhân hóa cùng AI Trợ giảng
          </h1>
          <p className="mt-4 text-base leading-relaxed text-blue-100/85">
            Chuyển hóa học liệu giảng dạy thành bài giảng tương tác có giọng đọc AI, hỏi đáp trực
            tiếp theo từng slide, ngân hàng bài tập thông minh và báo cáo giám sát tiến độ lớp học.
          </p>
        </div>
      </div>

      {/* Right 42% translucent auth card */}
      <div className="relative z-10 flex w-full items-center justify-center p-4 sm:p-6 lg:w-[42%] lg:p-10">
        <div className="w-full max-w-[440px] rounded-2xl border border-blue-300/25 bg-[#23499E]/75 p-6 shadow-2xl backdrop-blur-md sm:p-8">
          <div className="flex flex-col items-center text-center">
            <RobotLogo size={68} />
            <h2 className="mt-3 text-2xl font-bold tracking-wide text-white">AI TRỢ GIẢNG</h2>
            <p className="mt-1 text-sm text-blue-100/85">
              Trải nghiệm cá nhân hóa học tập với AI
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 rounded-lg bg-white/10 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setToastError(null);
              }}
              className={`rounded-md py-2 transition-colors ${
                mode === 'signin' ? 'bg-white text-blue-900 shadow-xs' : 'text-blue-100 hover:text-white'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setToastError(null);
              }}
              className={`rounded-md py-2 transition-colors ${
                mode === 'signup' ? 'bg-white text-blue-900 shadow-xs' : 'text-blue-100 hover:text-white'
              }`}
            >
              Đăng ký
            </button>
          </div>

          <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="login-fullname" className="mb-1.5 block text-sm font-medium text-blue-50">
                  Họ và tên
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nhập họ và tên của bạn"
                    className="h-11 w-full rounded-lg border border-transparent bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-blue-50">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Nhập địa chỉ email của bạn"
                  className="h-11 w-full rounded-lg border border-transparent bg-white pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-blue-50"
                >
                  Mật khẩu
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => void handleForgotPassword()}
                    className="text-xs font-medium text-blue-200 hover:text-white hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu của bạn'}
                  className="h-11 w-full rounded-lg border border-transparent bg-white pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#6366F1] text-sm font-semibold text-white shadow-md transition-opacity hover:opacity-95 disabled:opacity-70"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{mode === 'signup' ? 'Đang tạo tài khoản...' : 'Đang đăng nhập...'}</span>
                </>
              ) : (
                <span>{mode === 'signup' ? 'Tạo tài khoản' : 'Đăng nhập'}</span>
              )}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-blue-300/30" />
            <span className="rounded bg-white/95 px-3 py-1 text-xs font-medium text-slate-600">
              Hoặc tiếp tục với
            </span>
            <div className="h-px flex-1 bg-blue-300/30" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={oauthLoading}
            className="flex h-11 w-full items-center justify-center gap-2.5 rounded-lg bg-white px-4 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-70"
          >
            {oauthLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Đăng nhập bằng Google</span>
          </button>
        </div>
      </div>
    </div>
  );
}
