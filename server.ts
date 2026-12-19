import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createApiApp, isOriginAllowed } from './server/api-app.ts';
import { getDB, saveDB } from './server/store.ts';
import { verifySessionToken } from './server/auth.ts';
import { validateSafeThumbnailUrl } from './server/security.ts';

const PORT = Number(process.env.PORT || 3000);
const app = createApiApp();
const server = http.createServer(app);

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;
function sanitizeRoomId(raw: unknown, fallback = 'conv_public_study'): string {
  const s = String(raw || '').trim();
  return ROOM_ID_RE.test(s) ? s : fallback;
}

// Real-Time WebSocket Server for Chats, Study Groups, Notifications, and Live Competitions
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 8 * 1024 * 1024,
  verifyClient: ({ origin, req }, cb) => {
    if (!origin) {
      cb(true);
      return;
    }
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    cb(isOriginAllowed(origin, host), 403, 'Origin not allowed');
  },
});

interface ClientMeta {
  ws: WebSocket;
  uid?: string;
  displayName?: string;
  aiId?: string;
  tier?: number;
  roomId: string;
  isAlive: boolean;
  msgCount: number;
  msgWindowStart: number;
}

const clients = new Set<ClientMeta>();

function broadcastRoom(roomId: string, payload: any, exclude?: ClientMeta) {
  const encoded = JSON.stringify(payload);
  for (const c of clients) {
    if (c === exclude) continue;
    if (c.roomId === roomId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(encoded);
    }
  }
}

function broadcastRoomPresence(roomId: string) {
  const map = new Map<string, { uid: string; displayName: string; aiId: string }>();
  for (const c of clients) {
    if (c.roomId === roomId && c.uid && c.ws.readyState === WebSocket.OPEN) {
      map.set(c.uid, {
        uid: c.uid,
        displayName: c.displayName || 'طالب',
        aiId: c.aiId || '',
      });
    }
  }
  broadcastRoom(roomId, {
    type: 'presence:update',
    roomId,
    users: Array.from(map.values()),
  });
}

wss.on('connection', (ws) => {
  const meta: ClientMeta = {
    ws,
    roomId: 'conv_public_study',
    isAlive: true,
    msgCount: 0,
    msgWindowStart: Date.now(),
  };
  clients.add(meta);

  ws.on('pong', () => {
    meta.isAlive = true;
  });

  ws.on('message', (raw) => {
    try {
      const now = Date.now();
      if (now - meta.msgWindowStart > 5000) {
        meta.msgWindowStart = now;
        meta.msgCount = 0;
      }
      meta.msgCount += 1;
      if (meta.msgCount > 30) {
        ws.send(JSON.stringify({ type: 'error', message: 'تم تجاوز معدل الرسائل المسموح مؤقتاً، انتظر لحظة.' }));
        return;
      }

      const msg = JSON.parse(String(raw));
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'auth' && typeof msg.token === 'string' && msg.token.length <= 4096) {
        const verified = verifySessionToken(msg.token);
        if (verified) {
          const db = getDB();
          const u = db.users[verified.uid];
          if (u && !u.isSuspended) {
            meta.uid = u.uid;
            meta.displayName = u.displayName;
            meta.aiId = u.aiId;
            meta.tier = u.tier;
            ws.send(JSON.stringify({ type: 'auth:ok', uid: u.uid }));
            const history = db.messages[meta.roomId] || [];
            ws.send(JSON.stringify({ type: 'room:history', roomId: meta.roomId, messages: history.slice(-100) }));
            broadcastRoomPresence(meta.roomId);
          }
        }
      } else if (msg.type === 'join_room' && msg.roomId) {
        if (!meta.uid) {
          ws.send(JSON.stringify({ type: 'error', message: 'يرجى تسجيل الدخول للانضمام إلى غرف الدردشة.' }));
          return;
        }
        const nextRoom = sanitizeRoomId(msg.roomId, meta.roomId);
        const prevRoom = meta.roomId;
        meta.roomId = nextRoom;
        const db = getDB();
        const history = db.messages[meta.roomId] || [];
        ws.send(JSON.stringify({ type: 'room:history', roomId: meta.roomId, messages: history.slice(-100) }));
        if (prevRoom && prevRoom !== meta.roomId) {
          broadcastRoomPresence(prevRoom);
        }
        broadcastRoomPresence(meta.roomId);
      } else if (msg.type === 'typing:set' && meta.uid) {
        const roomId = sanitizeRoomId(msg.roomId, meta.roomId);
        broadcastRoom(
          roomId,
          {
            type: 'typing:update',
            roomId,
            uid: meta.uid,
            displayName: meta.displayName || 'طالب',
            isTyping: Boolean(msg.isTyping),
          },
          meta
        );
      } else if (msg.type === 'chat:send' && meta.uid) {
        const text = String(msg.text || '').trim();
        let safeImageUrl: string | undefined;
        if (typeof msg.imageUrl === 'string' && msg.imageUrl.trim()) {
          const checked = validateSafeThumbnailUrl(msg.imageUrl);
          if (checked === null) {
            ws.send(JSON.stringify({ type: 'error', message: 'صيغة أو رابط الصورة المرفقة غير آمن.' }));
            return;
          }
          safeImageUrl = checked || undefined;
        }
        const roomId = sanitizeRoomId(msg.roomId, meta.roomId);
        if (!text && !safeImageUrl && !msg.attachmentFileId) return;
        const db = getDB();
        const conv = db.conversations.find((c) => c.id === roomId);
        const sender = db.users[meta.uid];
        if (!sender || sender.isSuspended) return;
        const isStaff = sender.tier >= 1 && sender.tier <= 10;
        if (conv?.type === 'channel' && !isStaff) {
          ws.send(JSON.stringify({ type: 'error', message: 'فقط المشرفون يمكنهم النشر في القنوات الإعلانية.' }));
          return;
        }
        if (conv?.isLocked && !isStaff) {
          ws.send(JSON.stringify({ type: 'error', message: 'هذه الغرفة مقفلة مؤقتاً من قِبل الإدارة.' }));
          return;
        }
        let safeAttachmentId: string | null = null;
        let safeAttachmentTitle: string | null = null;
        if (typeof msg.attachmentFileId === 'string' && msg.attachmentFileId.trim()) {
          const fileRec = db.files.find((f: any) => f.id === msg.attachmentFileId.trim());
          if (fileRec && (fileRec.visibility === 'public' || fileRec.ownerUid === meta.uid || isStaff)) {
            safeAttachmentId = fileRec.id;
            safeAttachmentTitle = String(msg.attachmentTitle || fileRec.title || 'ملف مرفق').slice(0, 180);
          }
        }
        if (!text && !safeImageUrl && !safeAttachmentId) return;
        const entryId =
          typeof msg.id === 'string' && /^msg_[a-zA-Z0-9_-]{3,60}$/.test(msg.id)
            ? msg.id
            : `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        if (!db.messages[roomId]) db.messages[roomId] = [];
        if (db.messages[roomId].some((m: any) => m.id === entryId)) return;
        const entry: any = {
          id: entryId,
          roomId,
          senderUid: meta.uid,
          senderName: meta.displayName || 'مستخدم',
          senderAiId: meta.aiId || '',
          senderTier: sender.tier ?? meta.tier ?? 0,
          senderRoleName: sender.roleName || undefined,
          text: text.slice(0, 2500),
          imageUrl: safeImageUrl,
          attachmentFileId: safeAttachmentId,
          attachmentTitle: safeAttachmentTitle,
          replyTo:
            msg.replyTo && msg.replyTo.id
              ? {
                  id: String(msg.replyTo.id).slice(0, 80),
                  senderName: String(msg.replyTo.senderName || '').slice(0, 80),
                  text: String(msg.replyTo.text || '').slice(0, 180),
                }
              : undefined,
          reactions: {},
          isPinned: false,
          createdAt: new Date().toISOString(),
        };
        db.messages[roomId].push(entry);
        if (db.messages[roomId].length > 300) {
          db.messages[roomId] = db.messages[roomId].slice(-300);
        }
        saveDB(db);
        broadcastRoom(roomId, { type: 'chat:message', roomId, message: entry });
      } else if (msg.type === 'chat:react' && meta.uid) {
        const roomId = sanitizeRoomId(msg.roomId, meta.roomId);
        const messageId = String(msg.messageId || '').slice(0, 80);
        const emoji = String(msg.emoji || '').trim();
        if (
          !messageId ||
          !emoji ||
          emoji.length > 8 ||
          emoji === '__proto__' ||
          emoji === 'constructor' ||
          emoji === 'prototype'
        ) {
          return;
        }
        const db = getDB();
        const list = db.messages[roomId] || [];
        const target = list.find((m: any) => m.id === messageId);
        if (!target) return;
        const reactions: Record<string, string[]> = { ...(target.reactions || {}) };
        const users: string[] = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
        const idx = users.indexOf(meta.uid);
        if (idx >= 0) users.splice(idx, 1);
        else users.push(meta.uid);
        if (users.length > 0) reactions[emoji] = users;
        else delete reactions[emoji];
        target.reactions = reactions;
        saveDB(db);
        broadcastRoom(roomId, { type: 'chat:updated', roomId, message: target });
      } else if (msg.type === 'chat:pin' && meta.uid) {
        const roomId = sanitizeRoomId(msg.roomId, meta.roomId);
        const messageId = String(msg.messageId || '').slice(0, 80);
        const db = getDB();
        const sender = db.users[meta.uid];
        if (!sender || sender.tier < 1 || sender.tier > 10) return;
        const list = db.messages[roomId] || [];
        const target = list.find((m: any) => m.id === messageId);
        if (!target) return;
        const nextPinned = !Boolean(target.isPinned);
        for (const m of list) {
          if (m.id === messageId) m.isPinned = nextPinned;
          else if (nextPinned && m.isPinned) {
            m.isPinned = false;
            broadcastRoom(roomId, { type: 'chat:updated', roomId, message: m });
          }
        }
        saveDB(db);
        broadcastRoom(roomId, { type: 'chat:updated', roomId, message: target });
      } else if (msg.type === 'chat:delete' && meta.uid) {
        const roomId = sanitizeRoomId(msg.roomId, meta.roomId);
        const messageId = String(msg.messageId || '').slice(0, 80);
        const db = getDB();
        const sender = db.users[meta.uid];
        const isStaff = Boolean(sender && sender.tier >= 1 && sender.tier <= 10);
        const list = db.messages[roomId] || [];
        const target = list.find((m: any) => m.id === messageId);
        if (!target) return;
        if (target.senderUid !== meta.uid && !isStaff) return;
        db.messages[roomId] = list.filter((m: any) => m.id !== messageId);
        saveDB(db);
        broadcastRoom(roomId, { type: 'chat:deleted', roomId, messageId });
      } else if (msg.type === 'quiz:buzz' && meta.uid) {
        const safeScore = Math.max(0, Math.min(1_000_000, Math.trunc(Number(msg.score) || 0)));
        broadcastRoom(meta.roomId, {
          type: 'quiz:buzz',
          uid: meta.uid,
          displayName: meta.displayName,
          score: safeScore,
        });
      }
    } catch {
      // ignore malformed ws message
    }
  });

  ws.on('close', () => {
    const prevRoom = meta.roomId;
    clients.delete(meta);
    broadcastRoomPresence(prevRoom);
  });
});

// Clean up disconnected WebSocket clients periodically
const wsHeartbeat = setInterval(() => {
  for (const c of clients) {
    if (!c.isAlive) {
      clients.delete(c);
      try {
        c.ws.terminate();
      } catch {
        // ignore
      }
      continue;
    }
    c.isAlive = false;
    try {
      c.ws.ping();
    } catch {
      // ignore
    }
  }
}, 30_000);
wsHeartbeat.unref?.();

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
