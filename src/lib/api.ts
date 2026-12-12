// In-memory session token (never stored in localStorage) + request cache & deduplication

let sessionTokenInMemory = '';

export function setSessionToken(token: string) {
  sessionTokenInMemory = token;
}

export function getSessionToken(): string {
  return sessionTokenInMemory;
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

    const headers: Record<string, string> = {
      ...(fetchOpts.headers as Record<string, string>),
    };
    if (fetchOpts.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (sessionTokenInMemory && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${sessionTokenInMemory}`;
    }

    const resp = await fetch(url, { ...fetchOpts, headers });
    const text = await resp.text();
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
