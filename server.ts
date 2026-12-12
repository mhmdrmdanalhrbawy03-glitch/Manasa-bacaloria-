import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import quranRouter from './server/quran.ts';
import aiRouter from './server/ai.ts';
import filesRouter from './server/files.ts';
import platformRouter from './server/platform.ts';
import { getDB, saveDB } from './server/store.ts';
import { verifySessionToken } from './server/auth.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const ALLOWED_ORIGINS = new Set<string>([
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
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app');
  } catch {
    return false;
  }
}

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

app.use(express.json({ limit: '22mb' }));
app.use(express.urlencoded({ extended: true, limit: '22mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// Mount API routers
app.use('/api/quran', quranRouter);
app.use('/api/ai', aiRouter);
app.use('/api/files', filesRouter);
app.use('/api/platform', platformRouter);

const server = http.createServer(app);

// Real-Time WebSocket Server for Chats, Study Groups, Notifications, and Live Competitions
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  ws: WebSocket;
  uid?: string;
  displayName?: string;
  aiId?: string;
  roomId: string;
}

const clients = new Set<ClientMeta>();

function broadcastRoom(roomId: string, payload: any) {
  const encoded = JSON.stringify(payload);
  for (const c of clients) {
    if (c.roomId === roomId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(encoded);
    }
  }
}

wss.on('connection', (ws) => {
  const meta: ClientMeta = { ws, roomId: 'conv_public_study' };
  clients.add(meta);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'auth' && msg.token) {
        const verified = verifySessionToken(String(msg.token));
        if (verified) {
          const db = getDB();
          const u = db.users[verified.uid];
          if (u && !u.isSuspended) {
            meta.uid = u.uid;
            meta.displayName = u.displayName;
            meta.aiId = u.aiId;
            ws.send(JSON.stringify({ type: 'auth:ok', uid: u.uid }));
          }
        }
      } else if (msg.type === 'join_room' && msg.roomId) {
        meta.roomId = String(msg.roomId);
        const db = getDB();
        const history = db.messages[meta.roomId] || [];
        ws.send(JSON.stringify({ type: 'room:history', roomId: meta.roomId, messages: history.slice(-60) }));
      } else if (msg.type === 'chat:send' && meta.uid) {
        const text = String(msg.text || '').trim();
        const roomId = String(msg.roomId || meta.roomId);
        if (!text) return;
        const db = getDB();
        const conv = db.conversations.find((c) => c.id === roomId);
        const sender = db.users[meta.uid];
        if (conv?.type === 'channel' && sender && sender.tier === 0) {
          ws.send(JSON.stringify({ type: 'error', message: 'فقط المشرفون يمكنهم النشر في القنوات الإعلانية.' }));
          return;
        }
        const entry = {
          id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          senderUid: meta.uid,
          senderName: meta.displayName || 'مستخدم',
          senderAiId: meta.aiId || '',
          text: text.slice(0, 2000),
          attachmentFileId: msg.attachmentFileId || null,
          attachmentTitle: msg.attachmentTitle || null,
          createdAt: new Date().toISOString(),
        };
        if (!db.messages[roomId]) db.messages[roomId] = [];
        db.messages[roomId].push(entry);
        if (db.messages[roomId].length > 300) {
          db.messages[roomId] = db.messages[roomId].slice(-300);
        }
        saveDB(db);
        broadcastRoom(roomId, { type: 'chat:message', roomId, message: entry });
      } else if (msg.type === 'quiz:buzz' && meta.uid) {
        broadcastRoom(meta.roomId, {
          type: 'quiz:buzz',
          uid: meta.uid,
          displayName: meta.displayName,
          score: Number(msg.score) || 0,
        });
      }
    } catch {
      // ignore malformed ws message
    }
  });

  ws.on('close', () => {
    clients.delete(meta);
  });
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const idx = path.resolve(distDir, 'index.html');
      if (fs.existsSync(idx)) {
        res.sendFile(idx);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Al-Manara Platform running on http://0.0.0.0:${PORT}`);
  });
}

start();
