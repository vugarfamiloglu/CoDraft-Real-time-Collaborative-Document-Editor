import type { User } from './types';

const TOKEN_KEY = 'codraft_token';
const USER_KEY = 'codraft_user';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function getStoredUser(): User | null {
  const v = localStorage.getItem(USER_KEY);
  return v ? (JSON.parse(v) as User) : null;
}

export function setStoredUser(u: User) {
  localStorage.setItem(USER_KEY, JSON.stringify(u));
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function isLoggedIn(): boolean {
  return !!getToken();
}
