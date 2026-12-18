import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import { createApiApp } from './server/api-app.ts';
import { getDB, saveDB } from './server/store.ts';
import { verifySessionToken } from './server/auth.ts';

const PORT = Number(process.env.PORT || 3000);
const app = createApiApp();
const server = http.createServer(app);

// Real-Time WebSocket Server for Chats, Study Groups, Notifications, and Live Competitions
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  ws: WebSocket;
  uid?: string;
  displayName?: string;
  aiId?: string;
  tier?: number;
  roomId: string;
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
            meta.tier = u.tier;
            ws.send(JSON.stringify({ type: 'auth:ok', uid: u.uid }));
            broadcastRoomPresence(meta.roomId);
          }
        }
      } else if (msg.type === 'join_room' && msg.roomId) {
        const prevRoom = meta.roomId;
        meta.roomId = String(msg.roomId);
        const db = getDB();
        const history = db.messages[meta.roomId] || [];
        ws.send(JSON.stringify({ type: 'room:history', roomId: meta.roomId, messages: history.slice(-100) }));
        if (prevRoom && prevRoom !== meta.roomId) {
          broadcastRoomPresence(prevRoom);
        }
        broadcastRoomPresence(meta.roomId);
      } else if (msg.type === 'typing:set' && meta.uid) {
        const roomId = String(msg.roomId || meta.roomId);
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
        const imageUrl = typeof msg.imageUrl === 'string' ? msg.imageUrl : undefined;
        const roomId = String(msg.roomId || meta.roomId);
        if (!text && !imageUrl && !msg.attachmentFileId) return;
        const db = getDB();
        const conv = db.conversations.find((c) => c.id === roomId);
        const sender = db.users[meta.uid];
        if (conv?.type === 'channel' && sender && sender.tier === 0) {
          ws.send(JSON.stringify({ type: 'error', message: 'فقط المشرفون يمكنهم النشر في القنوات الإعلانية.' }));
          return;
        }
        const entryId =
          typeof msg.id === 'string' && msg.id.startsWith('msg_')
            ? msg.id.slice(0, 64)
            : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        if (!db.messages[roomId]) db.messages[roomId] = [];
        if (db.messages[roomId].some((m: any) => m.id === entryId)) return;
        const entry: any = {
          id: entryId,
          roomId,
          senderUid: meta.uid,
          senderName: meta.displayName || 'مستخدم',
          senderAiId: meta.aiId || '',
          senderTier: sender?.tier ?? meta.tier ?? 0,
          senderRoleName: sender?.roleName || undefined,
          text: text.slice(0, 2500),
          imageUrl: imageUrl || undefined,
          attachmentFileId: msg.attachmentFileId || null,
          attachmentTitle: msg.attachmentTitle || null,
          replyTo:
            msg.replyTo && msg.replyTo.id
              ? {
                  id: String(msg.replyTo.id),
                  senderName: String(msg.replyTo.senderName || ''),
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
        const roomId = String(msg.roomId || meta.roomId);
        const messageId = String(msg.messageId || '');
        const emoji = String(msg.emoji || '').slice(0, 8);
        if (!messageId || !emoji) return;
        const db = getDB();
        const list = db.messages[roomId] || [];
        const target = list.find((m: any) => m.id === messageId);
        if (!target) return;
        const reactions = { ...(target.reactions || {}) };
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
        const roomId = String(msg.roomId || meta.roomId);
        const messageId = String(msg.messageId || '');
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
        const roomId = String(msg.roomId || meta.roomId);
        const messageId = String(msg.messageId || '');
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
    const prevRoom = meta.roomId;
    clients.delete(meta);
    broadcastRoomPresence(prevRoom);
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
