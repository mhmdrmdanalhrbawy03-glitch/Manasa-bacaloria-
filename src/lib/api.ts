// Persistent session token (synced with HttpOnly cookie + localStorage) + request cache & deduplication
import { handleStaticFallback } from './staticAdapter';

const SESSION_STORAGE_KEY = 'manara_session_token_v1';

let sessionTokenInMemory = '';
try {
  if (typeof window !== 'undefined') {
    sessionTokenInMemory = localStorage.getItem(SESSION_STORAGE_KEY) || '';
  }
} catch {
  sessionTokenInMemory = '';
}

export function setSessionToken(token: string) {
  sessionTokenInMemory = token || '';
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        localStorage.setItem(SESSION_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage blocked
  }
}

export function getSessionToken(): string {
  return sessionTokenInMemory;
}

export function getApiBaseUrl(): string {
  return String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');
}

export function isStaticHostMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (getApiBaseUrl()) return false;
  return window.location.hostname.endsWith('github.io');
}

export function withSessionQueryToken(rawUrl?: string | null): string {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  if (!val.startsWith('/api/')) return val;
  const base = getApiBaseUrl();
  const full = base ? `${base}${val}` : val;
  const token = getSessionToken();
  if (!token) return full;
  if (full.includes('access_token=')) return full;
  const sep = full.includes('?') ? '&' : '?';
  return `${full}${sep}access_token=${encodeURIComponent(token)}`;
}

interface CacheEntry {
  data: any;
  expiresAt: number;
}

const clientCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<any>>();

export function clearClientCache(prefix?: string) {
  if (!prefix) {
    clientCache.clear();
    return;
  }
  for (const k of clientCache.keys()) {
    if (k.startsWith(prefix)) clientCache.delete(k);
  }
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit & { cacheTtlMs?: number; dedupeKey?: string } = {}
): Promise<T> {
  const { cacheTtlMs = 0, dedupeKey, ...fetchOpts } = options;
  const method = (fetchOpts.method || 'GET').toUpperCase();

  if (method === 'GET' && cacheTtlMs > 0) {
    const cached = clientCache.get(url);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
  }

  const effectiveKey = dedupeKey || (method === 'GET' ? `GET:${url}` : '');
  if (effectiveKey && inflightRequests.has(effectiveKey)) {
    return inflightRequests.get(effectiveKey) as Promise<T>;
  }

  const run = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('لا يوجد اتصال بالإنترنت حالياً. يرجى التحقق من الشبكة والمحاولة مجدداً.');
    }

    if (isStaticHostMode() && url.startsWith('/api/')) {
      const staticRes = await handleStaticFallback(url, fetchOpts, sessionTokenInMemory);
      if (method === 'GET' && cacheTtlMs > 0) {
        clientCache.set(url, { data: staticRes, expiresAt: Date.now() + cacheTtlMs });
      }
      return staticRes as T;
    }

    const base = getApiBaseUrl();
    const fullUrl = base && url.startsWith('/api/') ? `${base}${url}` : url;

    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...(fetchOpts.headers as Record<string, string>),
    };
    if (fetchOpts.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (sessionTokenInMemory && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${sessionTokenInMemory}`;
    }

    const resp = await fetch(fullUrl, {
      credentials: 'include',
      ...fetchOpts,
      headers,
    });
    const contentType = resp.headers.get('content-type') || '';
    const text = await resp.text();

    if (resp.status === 404 && !contentType.includes('application/json') && url.startsWith('/api/')) {
      const staticRes = await handleStaticFallback(url, fetchOpts, sessionTokenInMemory);
      if (method === 'GET' && cacheTtlMs > 0) {
        clientCache.set(url, { data: staticRes, expiresAt: Date.now() + cacheTtlMs });
      }
      return staticRes as T;
    }

    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }

    if (!resp.ok) {
      throw new Error(json.error || `تعذر إتمام الطلب (${resp.status})`);
    }

    if (method === 'GET' && cacheTtlMs > 0) {
      clientCache.set(url, { data: json, expiresAt: Date.now() + cacheTtlMs });
    }
    return json as T;
  })();

  if (effectiveKey) {
    inflightRequests.set(effectiveKey, run);
  }

  try {
    return await run;
  } finally {
    if (effectiveKey) inflightRequests.delete(effectiveKey);
  }
}
