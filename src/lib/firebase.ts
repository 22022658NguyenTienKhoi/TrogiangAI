import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AppUser } from '../types/lms.ts';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

const LOCAL_TOKEN_KEY = 'trogiang_auth_token';
const LOCAL_AUTH_EVENT = 'trogiang-local-auth-change';

export function getLocalToken(): string | null {
  try {
    return localStorage.getItem(LOCAL_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setLocalToken(token: string | null) {
  try {
    if (token) localStorage.setItem(LOCAL_TOKEN_KEY, token);
    else localStorage.removeItem(LOCAL_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(LOCAL_AUTH_EVENT));
}

export function onLocalAuthChange(cb: (token: string | null) => void): () => void {
  const handler = () => cb(getLocalToken());
  window.addEventListener(LOCAL_AUTH_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(LOCAL_AUTH_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);

export async function signInWithLocalEmail(email: string, password: string): Promise<AppUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Email hoặc mật khẩu không chính xác.');
  }
  setLocalToken(data.token);
  return data.user as AppUser;
}

export async function signUpWithLocalEmail(
  email: string,
  password: string,
  fullName: string,
): Promise<AppUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, fullName }),
  });
  const data = await res.json();
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Không thể đăng ký tài khoản.');
  }
  setLocalToken(data.token);
  return data.user as AppUser;
}

export const logOut = async () => {
  setLocalToken(null);
  try {
    await signOut(auth);
  } catch {
    // Ignore if not signed into Firebase
  }
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  let token = getLocalToken();
  if (!token) {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    token = await user.getIdToken();
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
