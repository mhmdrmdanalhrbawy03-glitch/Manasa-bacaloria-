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

const PORT = 3000;
const app = express();
app.set('trust proxy', 1);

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
