// Persistent session token (synced with HttpOnly cookie + localStorage) + resilient fetch with retries & Arabic error normalization
import { handleStaticFallback } from './staticAdapter';

const SESSION_STORAGE_KEY = 'manara_session_token_v1';
const COMMUNITY_SNAPSHOT_KEY = 'manara_community_overview_snapshot_v1';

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

export function translateNetworkError(err: unknown): string {
  const raw = String((err as any)?.message || err || '').trim();
  const lower = raw.toLowerCase();
  if (
    !raw ||
    lower.includes('failed to fetch') ||
    lower.includes('load failed') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('fetch') && lower.includes('network')
  ) {
    return 'تعذر الاتصال بخادم المنصة حالياً. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.';
  }
  if (lower.includes('aborted') || lower.includes('timeout') || lower.includes('timed out')) {
    return 'استغرق الاتصال بالخادم وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى.';
  }
  return raw;
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!err) return false;
  const name = String((err as any)?.name || '');
  const msg = String((err as any)?.message || '').toLowerCase();
  return (
    name === 'TypeError' ||
    name === 'AbortError' ||
    msg.includes('failed to fetch') ||
    msg.includes('load failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('aborted')
  );
}

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  fullUrl: string,
  init: RequestInit,
  timeoutMs = 25000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(fullUrl, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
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

    const retryDelays = [0, 250, 650];
    let resp: Response | null = null;
    let lastNetworkErr: unknown = null;

    const isAiRequest =
      url.startsWith('/api/ai/') ||
      url.startsWith('/api/quran/ayah-analysis') ||
      url.startsWith('/api/quran/recognize');
    const requestTimeoutMs = isAiRequest ? 45_000 : 25_000;

    for (let attempt = 0; attempt < retryDelays.length; attempt++) {
      if (retryDelays[attempt] > 0) {
        await delayMs(retryDelays[attempt]);
      }
      try {
        resp = await fetchWithTimeout(
          fullUrl,
          {
            credentials: 'include',
            ...fetchOpts,
            headers,
          },
          requestTimeoutMs
        );
        if (
          !isAiRequest &&
          (resp.status === 502 || resp.status === 503 || resp.status === 504) &&
          attempt < retryDelays.length - 1
        ) {
          continue;
        }
        lastNetworkErr = null;
        break;
      } catch (err) {
        lastNetworkErr = err;
        if (fetchOpts.signal?.aborted || !isRetryableNetworkError(err) || attempt === retryDelays.length - 1) {
          break;
        }
      }
    }

    if (!resp) {
      if (method === 'GET' && url === '/api/platform/community/overview') {
        try {
          const snap = sessionStorage.getItem(COMMUNITY_SNAPSHOT_KEY);
          if (snap) {
            return JSON.parse(snap) as T;
          }
        } catch {
          // ignore snapshot parse error
        }
      }
      throw new Error(translateNetworkError(lastNetworkErr));
    }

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
      if (resp.status === 413) {
        throw new Error('حجم الصورة أو الملف المرفق كبير جداً، يرجى تقليل حجمه أو استخدام رابط مباشر.');
      }
      throw new Error(json.error || `تعذر إتمام الطلب (${resp.status})`);
    }

    if (method === 'GET' && url === '/api/platform/community/overview') {
      try {
        sessionStorage.setItem(COMMUNITY_SNAPSHOT_KEY, JSON.stringify(json));
      } catch {
        // ignore quota errors
      }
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
