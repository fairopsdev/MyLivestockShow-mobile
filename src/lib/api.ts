import * as SecureStore from 'expo-secure-store';

import { API_URL, APP_ID, EDGE_URL, WEB_URL } from './config';

// A small client for Fair Central. The app talks to the same backend
// functions as the website, signed in with the same Fair Central account.

const TOKEN_KEY = 'fair-central-token';
let token: string | null = null;
let onSignedOut: (() => void) | null = null;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function setSignedOutHandler(handler: (() => void) | null) {
  onSignedOut = handler;
}

export async function loadToken() {
  token = await SecureStore.getItemAsync(TOKEN_KEY);
  return token;
}

export async function saveToken(next: string | null) {
  token = next;
  if (next) await SecureStore.setItemAsync(TOKEN_KEY, next);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

function messageFrom(data: any, status: number) {
  const e = data?.error;
  return (typeof e === 'string' && e) || e?.message || data?.message || data?.detail || `Something went wrong (${status}).`;
}

// Fair Central (Base44) allows each person a set number of database reads a
// minute. When a busy moment goes over, a request comes back "Rate limit
// exceeded … Retry after 44s". Instead of showing that, wait the time it gives
// (at most 30 seconds, twice) and ask again: the screen keeps what it already
// shows and just updates a little later.
const RATE_LIMIT = /rate limit exceeded/i;
function rateLimitWait(e: unknown) {
  if (!(e instanceof ApiError) || (e.status !== 429 && !RATE_LIMIT.test(e.message))) return 0;
  const said = Number((e.message.match(/retry after (\d+)\s*s/i) || [])[1]);
  return Math.min(30, said > 0 ? said : 5) * 1000 + Math.floor(Math.random() * 1500);
}

async function request<T>(path: string, init: Parameters<typeof requestOnce>[1] = {}): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce<T>(path, init);
    } catch (e) {
      const wait = attempt < 2 ? rateLimitWait(e) : 0;
      if (!wait) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

async function requestOnce<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const hadToken = !!token;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/apps/${APP_ID}${path}`, {
      method: init.method || 'GET',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-App-Id': APP_ID,
        'X-Base44-App-Url': WEB_URL,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('No connection. Check your signal and try again.', 0);
  }
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    if (res.status === 401 && hadToken) onSignedOut?.();
    throw new ApiError(messageFrom(data, res.status), res.status);
  }
  if (data && typeof data === 'object' && typeof data.error === 'string' && data.error) {
    throw new ApiError(data.error, res.status);
  }
  return data as T;
}

/** Call a Fair Central backend function. */
export function call<T = any>(name: string, payload: Record<string, unknown> = {}) {
  return request<T>(`/functions/${name}`, { method: 'POST', body: payload });
}

type EdgeParams = Record<string, string | number | string[] | null | undefined>;

/**
 * A public, signed-out question (a fair's page, the ring board…) asked of
 * Fair Central's edge cache, where everyone asking the same thing in the
 * same few seconds shares one answer. The answer never depends on who is
 * signed in, so only use this where the signed-out answer is the right one.
 * If the cache can't answer, asks Fair Central directly, as before.
 */
export async function callCached<T = any>(name: string, action: string, params: EdgeParams = {}): Promise<T> {
  const given = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (EDGE_URL) {
    const query = given
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(Array.isArray(v) ? [...v].map(String).sort().join(',') : String(v))}`)
      .join('&');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${EDGE_URL}/v1/${name}/${action}${query ? `?${query}` : ''}`, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object' && !(typeof data.error === 'string' && data.error)) return data as T;
      }
    } catch {
      // Fall through to Fair Central.
    } finally {
      clearTimeout(timer);
    }
  }
  return call<T>(name, { action, ...Object.fromEntries(given) });
}

export type AccountUser = { id: string; email: string; full_name?: string; first_name?: string; last_name?: string; data?: Record<string, any> };

/** The account holder's name: Fair Central's first/last name, never the email's start. */
export function accountName(user?: AccountUser | null) {
  const first = String(user?.first_name ?? user?.data?.first_name ?? '').trim();
  const last = String(user?.last_name ?? user?.data?.last_name ?? '').trim();
  if (first || last) return { first, last, full: `${first} ${last}`.trim() };
  const full = String(user?.full_name ?? '').trim();
  const prefix = String(user?.email || '').split('@')[0].toLowerCase();
  if (full && full.toLowerCase() !== prefix && !full.includes('@')) {
    const parts = full.split(/\s+/);
    return { first: parts[0], last: parts.slice(1).join(' '), full };
  }
  return { first: '', last: '', full: '' };
}

export const auth = {
  login: (email: string, password: string) =>
    request<{ access_token: string; user?: AccountUser }>('/auth/login', { method: 'POST', body: { email, password } }),
  register: (email: string, password: string) => request('/auth/register', { method: 'POST', body: { email, password } }),
  verifyOtp: (email: string, code: string) =>
    request<{ access_token?: string }>('/auth/verify-otp', { method: 'POST', body: { email, otp_code: code } }),
  resendOtp: (email: string) => request('/auth/resend-otp', { method: 'POST', body: { email } }),
  resetRequest: (email: string) => request('/auth/reset-password-request', { method: 'POST', body: { email } }),
  me: () => request<AccountUser>('/entities/User/me'),
  updateMe: (data: Record<string, unknown>) => request<AccountUser>('/entities/User/me', { method: 'PUT', body: data }),
};

export function errorText(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong.';
}
