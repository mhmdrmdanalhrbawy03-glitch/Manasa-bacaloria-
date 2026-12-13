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

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.vercel.app') || parsed.hostname.endsWith('.run.app'))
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
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin)) {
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
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      let sameOrigin = false;
      if (origin && host) {
        try {
          sameOrigin = new URL(origin).host === host;
        } catch {
          sameOrigin = false;
        }
      }
      if (!hasCustomHeader && !sameOrigin && !(origin && isOriginAllowed(origin))) {
        res.status(403).json({ error: 'طلب مرفوض أمنياً (التحقق من مصدر الطلب).' });
        return;
      }
    }

    next();
  });

  app.use(express.json({ limit: '250mb' }));
  app.use(express.urlencoded({ extended: true, limit: '250mb' }));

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

  return app;
}
