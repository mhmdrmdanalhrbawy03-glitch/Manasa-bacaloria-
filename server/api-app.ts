import 'dotenv/config';
import express, { type Express } from 'express';
import quranRouter from './quran.ts';
import aiRouter from './ai.ts';
import filesRouter from './files.ts';
import platformRouter from './platform.ts';

const ALLOWED_ORIGINS = new Set<string>([
  'https://manasa-bacaloria.vercel.app',
  'https://mhmdrmdanalhrbawy03-glitch.github.io',
  'http://localhost:3000',
  'https://localhost:3000',
  'http://127.0.0.1:3000',
]);

if (process.env.APP_URL) {
  try {
    ALLOWED_ORIGINS.add(new URL(process.env.APP_URL).origin);
  } catch {
    // ignore malformed APP_URL
  }
}

if (process.env.VERCEL_URL) {
  ALLOWED_ORIGINS.add(`https://${process.env.VERCEL_URL}`);
}

export function isOriginAllowed(origin: string | undefined, hostHeader?: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host.toLowerCase() === hostHeader.toLowerCase()) {
      return true;
    }
    if (parsed.protocol !== 'https:') return false;
    return (
      /^manasa-bacaloria(-[a-z0-9-]+)?\.vercel\.app$/i.test(parsed.hostname) ||
      /^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(parsed.hostname) ||
      /^[a-z0-9-]+\.scf\.usercontent\.goog$/i.test(parsed.hostname) ||
      /^[a-z0-9-]+\.googleusercontent\.com$/i.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers & CORS
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin, host)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    // CSRF check on cookie-authenticated API mutations
    if (
      req.path.startsWith('/api/') &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      req.headers.cookie?.includes('manara_session=') &&
      !req.headers.authorization
    ) {
      const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
      let sameOrigin = false;
      if (origin && host) {
        try {
          sameOrigin = new URL(origin).host.toLowerCase() === host.toLowerCase();
        } catch {
          sameOrigin = false;
        }
      }
      if (!hasCustomHeader && !sameOrigin && !(origin && isOriginAllowed(origin, host))) {
        res.status(403).json({ error: 'طلب مرفوض أمنياً (التحقق من مصدر الطلب).' });
        return;
      }
    }

    next();
  });

  // Lightweight per-IP rate limiter for API routes to prevent flooding without affecting normal browsing
  const apiBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    if (apiBuckets.size > 2000) {
      for (const [k, v] of apiBuckets) {
        if (v.resetAt <= now) apiBuckets.delete(k);
      }
    }
    const entry = apiBuckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      apiBuckets.set(ip, { count: 1, resetAt: now + 30_000 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > 220) {
      res.status(429).json({ error: 'طلبات كثيرة جداً في وقت قصير، يرجى الانتظار بضع ثوانٍ ثم المحاولة مجدداً.' });
      return;
    }
    next();
  });

  // Scope large payload parsing strictly to file upload and owner backup restore routes
  app.use('/api/files/upload', express.json({ limit: '150mb' }));
  app.use('/api/platform/admin/backup/restore', express.json({ limit: '150mb' }));
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.MANARA_AI_API_KEY || process.env.GEMINI_API_KEY),
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/quran', quranRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/files', filesRouter);
  app.use('/api/platform', platformRouter);

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API Error:', err?.message || err);
    if (res.headersSent) return;
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    const clientMsg = status >= 400 && status < 500 && typeof err?.message === 'string' && err.message.length < 300
      ? err.message
      : 'حدث خطأ غير متوقع في الخادم.';
    res.status(status).json({ error: clientMsg });
  });

  return app;
}
