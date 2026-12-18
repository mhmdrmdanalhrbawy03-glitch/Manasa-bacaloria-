import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Headphones,
  Heart,
  Image as ImageIcon,
  MessageSquare,
  Pin,
  RefreshCw,
  ShieldBan,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, getSessionToken, isStaticHostMode, translateNetworkError } from '../lib/api';
import {
  deleteConversationMessageFromFirestore,
  deletePostFromFirestore,
  ensureConversationRoomInFirestore,
  fetchCalendarEventsFromFirestore,
  fetchConversationsFromFirestore,
  fetchPostsFromFirestore,
  hasVerifiedFirebaseAuth,
  readCommunitySnapshot,
  readFullCommunitySnapshot,
  subscribeConversationsFromFirestore,
  subscribeRoomMessagesFromFirestore,
  syncCalendarEventToFirestore,
  syncCommentToFirestore,
  syncConversationMessageToFirestore,
  syncPostToFirestore,
  writeCommunitySnapshot,
} from '../lib/firestoreSync';
import { prepareCoverImageDataUrl } from '../lib/mediaStorage';
import { sanitizeMediaSrc } from '../lib/urlSafety';
import type { UserProfile } from '../types';
import StudyChatRoom, { type ChatReplyRef } from './StudyChatRoom';

export type CommunityTab = 'posts' | 'chats' | 'friends' | 'calendar' | 'help';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onOpenDigitalCity: (identifier: string) => void;
  onOpenSupport?: () => void;
  initialTab?: CommunityTab;
  initialRoomId?: string;
}

const POST_CATEGORIES = ['الكل', 'نقاش عام', 'استفسار درس', 'ملخصات وفوائد', 'إعلانات الإدارة'] as const;

export default function CommunityModal({
  open,
  onClose,
  user,
  onRequireAuth,
  onOpenDigitalCity,
  onOpenSupport,
  initialTab = 'posts',
  initialRoomId = 'conv_public_study',
}: Props) {
  const isStaff = Boolean(user && !user.isSuspended && user.tier >= 1 && user.tier <= 10);

  const [tab, setTab] = useState<CommunityTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Overview data
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState(initialRoomId || 'conv_public_study');
  const [roomMessages, setRoomMessages] = useState<Record<string, any[]>>({});
  const [posts, setPosts] = useState<any[]>([]);
  const [friendships, setFriendships] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [peopleList, setPeopleList] = useState<UserProfile[]>([]);
  const [peopleQuery, setPeopleQuery] = useState('');

  // Chat realtime state
  const [onlineUsers, setOnlineUsers] = useState<Array<{ uid: string; displayName: string; aiId?: string }>>([]);
  const [typingUsersMap, setTypingUsersMap] = useState<Record<string, string>>({});
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const wsReconnectTimerRef = useRef<number | null>(null);
  const selectedRoomIdRef = useRef(selectedRoomId);
  selectedRoomIdRef.current = selectedRoomId;

  // Posts compose & filtering
  const [postFilterCategory, setPostFilterCategory] = useState<string>('الكل');
  const [postCategory, setPostCategory] = useState<string>('نقاش عام');
  const [postText, setPostText] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');
  const [uploadingPostImg, setUploadingPostImg] = useState(false);
  const [publishingPost, setPublishingPost] = useState(false);
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  // Calendar compose
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calCat, setCalCat] = useState('مذاكرة');

  const loadOverview = async () => {
    if (!user) {
      setLoading(false);
      setError('');
      return;
    }
    const deletedPostKey = 'manara_deleted_post_ids_v1';
    let deletedIds = new Set<string>();
    try {
      const rawDel = JSON.parse(localStorage.getItem(deletedPostKey) || '[]');
      if (Array.isArray(rawDel)) deletedIds = new Set(rawDel.map(String));
    } catch {
      // ignore
    }

    const quickSnap = readCommunitySnapshot();
    if (posts.length === 0 && quickSnap.posts.length > 0) {
      setPosts(quickSnap.posts.filter((p: any) => !deletedIds.has(p.id)));
    }
    if (conversations.length === 0 && quickSnap.conversations.length > 0) {
      setConversations(quickSnap.conversations);
      setRoomMessages(quickSnap.messages || {});
    }

    setLoading(true);
    setError('');
    try {
      const canUseFs = hasVerifiedFirebaseAuth();
      const [fullSnap, data, cloudPosts, cloudConvs, cloudCal] = await Promise.all([
        readFullCommunitySnapshot().catch(() => quickSnap),
        apiFetch<any>('/api/platform/community/overview').catch(() => ({})),
        canUseFs ? fetchPostsFromFirestore(isStaff).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchConversationsFromFirestore().catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchCalendarEventsFromFirestore(isStaff).catch(() => []) : Promise.resolve([]),
      ]);

      const convMap = new Map<string, any>();
      for (const c of [...(fullSnap.conversations || []), ...(data.conversations || []), ...cloudConvs]) {
        if (!c?.id) continue;
        const prev = convMap.get(c.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(c.updatedAt || c.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) convMap.set(c.id, c);
      }
      const convs = Array.from(convMap.values());
      const msgs =
        data.messages && Object.keys(data.messages).length > 0
          ? data.messages
          : fullSnap.messages || {};
      const serverPosts: any[] = Array.isArray(data.posts) ? data.posts : [];

      const postMap = new Map<string, any>();
      for (const p of [...(fullSnap.posts || []), ...cloudPosts, ...serverPosts]) {
        if (!p?.id || deletedIds.has(p.id)) continue;
        const prev = postMap.get(p.id);
        if (!prev) {
          postMap.set(p.id, p);
        } else {
          const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
          const nextTs = new Date(p.updatedAt || p.createdAt || 0).getTime();
          const mergedComments =
            (p.comments?.length || 0) >= (prev.comments?.length || 0) ? p.comments : prev.comments;
          if (nextTs >= prevTs) {
            postMap.set(p.id, { ...p, comments: mergedComments || [] });
          }
        }
      }
      const mergedPosts = Array.from(postMap.values()).sort((a: any, b: any) => {
        if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const calMap = new Map<string, any>();
      for (const ev of [...(data.calendarEvents || []), ...cloudCal]) {
        if (ev?.id) calMap.set(ev.id, ev);
      }

      setConversations(convs);
      setRoomMessages(msgs);
      setPosts(mergedPosts);
      setFriendships(data.friendships || []);
      setCalendarEvents(Array.from(calMap.values()));
      writeCommunitySnapshot(mergedPosts, convs, msgs);

      if (isStaff) {
        const serverIds = new Set(serverPosts.map((p: any) => p.id));
        const missingPostsOnServer = mergedPosts.filter((p: any) => p?.id && !serverIds.has(p.id));
        if (missingPostsOnServer.length > 0) {
          apiFetch('/api/platform/admin/bootstrap-sync', {
            method: 'POST',
            body: JSON.stringify({ posts: missingPostsOnServer }),
          }).catch(() => {});
        }
      }

      if (convs.length > 0 && !convs.some((c: any) => c.id === selectedRoomId)) {
        setSelectedRoomId(convs[0].id);
      }

      try {
        const filesRes = await apiFetch<any>('/api/files');
        setUserFiles(filesRes.files || []);
      } catch {
        // ignore files fetch error
      }
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setLoading(false);
    }
  };

  const fetchRoomMessages = async (roomId: string, showError = false) => {
    if (!roomId || !user) return;
    try {
      const targetConv = conversations.find((c) => c.id === roomId);
      const roomNameParam = targetConv?.name ? `?roomName=${encodeURIComponent(targetConv.name)}` : '';
      const data = await apiFetch<{ room?: any; messages: any[] }>(
        `/api/platform/community/rooms/${encodeURIComponent(roomId)}/messages${roomNameParam}`
      );
      if (data.room) {
        setConversations((prev) =>
          prev.some((c) => c.id === data.room.id) ? prev : [...prev, data.room]
        );
      }
      if (Array.isArray(data.messages)) {
        setRoomMessages((prev) => {
          const existing = prev[roomId] || [];
          const sameLength = existing.length === data.messages.length;
          const sameLast =
            sameLength &&
            (existing.length === 0 || existing[existing.length - 1]?.id === data.messages[data.messages.length - 1]?.id);
          if (sameLast) return prev;
          return { ...prev, [roomId]: data.messages };
        });
      }
      if (showError) setError('');
    } catch (e: any) {
      if (showError) {
        setError(translateNetworkError(e));
      }
    }
  };

  const searchPeople = async (q = '') => {
    if (!user) return;
    try {
      const res = await apiFetch<{ users: UserProfile[] }>(
        `/api/platform/users/search?q=${encodeURIComponent(q)}`
      );
      setPeopleList(res.users || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!open) return;
    setTab(initialTab || 'posts');
    if (initialRoomId) {
      setSelectedRoomId(initialRoomId);
    }
  }, [open, initialTab, initialRoomId]);

  useEffect(() => {
    if (!open) return;
    loadOverview();
    searchPeople('');
  }, [open, user?.uid]);

  useEffect(() => {
    if (!isStaff && postCategory === 'إعلانات الإدارة') {
      setPostCategory('نقاش عام');
    }
  }, [isStaff, postCategory]);

  // Real-time Firestore sync while student chat tab is active, with REST polling fallback
  useEffect(() => {
    if (!open || tab !== 'chats' || !selectedRoomId || !user) return;
    if (hasVerifiedFirebaseAuth()) {
      const currentRoom = conversations.find((c) => c.id === selectedRoomId);
      const unsubRooms = subscribeConversationsFromFirestore((cloudRooms) => {
        if (!cloudRooms.length) return;
        setConversations((prev) => {
          const map = new Map<string, any>();
          for (const r of [...prev, ...cloudRooms]) {
            if (r?.id) map.set(r.id, r);
          }
          return Array.from(map.values());
        });
      });
      const unsubMsgs = subscribeRoomMessagesFromFirestore(
        selectedRoomId,
        (cloudMsgs) => {
          setRoomMessages((prev) => {
            const existing = prev[selectedRoomId] || [];
            const map = new Map<string, any>();
            for (const m of [...existing, ...cloudMsgs]) {
              if (m?.id) map.set(m.id, m);
            }
            const merged = Array.from(map.values()).sort(
              (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
            );
            const next = { ...prev, [selectedRoomId]: merged };
            writeCommunitySnapshot(posts, conversations, next);
            return next;
          });
        },
        currentRoom
      );
      fetchRoomMessages(selectedRoomId, false);
      return () => {
        unsubRooms();
        unsubMsgs();
      };
    }

    fetchRoomMessages(selectedRoomId, false);
    const timer = window.setInterval(() => {
      fetchRoomMessages(selectedRoomId, false);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [open, tab, selectedRoomId, user?.uid]);

  // Real-time WebSocket push with auto-reconnect on Node/Express (skip on Vercel serverless where /ws is unsupported)
  useEffect(() => {
    const isVercelRuntime =
      typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app');
    if (!open || !user || isStaticHostMode() || isVercelRuntime || typeof WebSocket === 'undefined') {
      setWsConnected(false);
      return;
    }
    let disposed = false;
    let ws: WebSocket | null = null;
    let retryDelay = 1200;

    const connect = () => {
      if (disposed) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        ws = new WebSocket(`${proto}://${window.location.host}/ws`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (disposed) return;
          retryDelay = 1200;
          setWsConnected(true);
          const tok = getSessionToken();
          if (tok) {
            ws?.send(JSON.stringify({ type: 'auth', token: tok }));
          }
          ws?.send(JSON.stringify({ type: 'join_room', roomId: selectedRoomIdRef.current }));
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'room:history' && msg.roomId && Array.isArray(msg.messages)) {
              setRoomMessages((prev) => {
                const existing = prev[msg.roomId] || [];
                const serverIds = new Set(msg.messages.map((m: any) => m.id));
                const stillPending = existing.filter((m: any) => m.pending && !serverIds.has(m.id));
                return { ...prev, [msg.roomId]: [...msg.messages, ...stillPending] };
              });
            } else if (msg.type === 'chat:message' && msg.roomId && msg.message) {
              setRoomMessages((prev) => {
                const list = prev[msg.roomId] || [];
                const idx = list.findIndex((m) => m.id === msg.message.id);
                if (idx >= 0) {
                  const next = [...list];
                  next[idx] = { ...msg.message, pending: false };
                  return { ...prev, [msg.roomId]: next };
                }
                return { ...prev, [msg.roomId]: [...list, { ...msg.message, pending: false }] };
              });
            } else if (msg.type === 'chat:updated' && msg.roomId && msg.message) {
              setRoomMessages((prev) => {
                const list = prev[msg.roomId] || [];
                const idx = list.findIndex((m) => m.id === msg.message.id);
                if (idx < 0) return prev;
                const next = [...list];
                next[idx] = { ...next[idx], ...msg.message, pending: false };
                return { ...prev, [msg.roomId]: next };
              });
            } else if (msg.type === 'chat:deleted' && msg.roomId && msg.messageId) {
              setRoomMessages((prev) => {
                const list = prev[msg.roomId] || [];
                return { ...prev, [msg.roomId]: list.filter((m) => m.id !== msg.messageId) };
              });
            } else if (msg.type === 'presence:update' && msg.roomId === selectedRoomIdRef.current) {
              setOnlineUsers(Array.isArray(msg.users) ? msg.users : []);
            } else if (msg.type === 'typing:update' && msg.roomId === selectedRoomIdRef.current && msg.uid) {
              if (msg.uid === user.uid) return;
              setTypingUsersMap((prev) => {
                const next = { ...prev };
                if (msg.isTyping) next[msg.uid] = msg.displayName || 'طالب';
                else delete next[msg.uid];
                return next;
              });
            } else if (msg.type === 'quiz:buzz') {
              setNotice(`تنبيه منافسة مباشرة: ${msg.displayName} سجّل تفاعلاً (${msg.score} نقطة)`);
            } else if (msg.type === 'error' && msg.message) {
              setError(String(msg.message));
            }
          } catch {
            // ignore
          }
        };

        ws.onerror = () => {
          // Silently rely on REST polling / Firestore fallback when WS is unavailable
        };

        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null;
          setWsConnected(false);
          if (!disposed) {
            wsReconnectTimerRef.current = window.setTimeout(connect, retryDelay);
            retryDelay = Math.min(retryDelay * 1.6, 12000);
          }
        };
      } catch {
        ws = null;
        setWsConnected(false);
      }
    };

    connect();

    return () => {
      disposed = true;
      setWsConnected(false);
      if (wsReconnectTimerRef.current !== null) {
        window.clearTimeout(wsReconnectTimerRef.current);
        wsReconnectTimerRef.current = null;
      }
      try {
        ws?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [open, user?.uid]);

  useEffect(() => {
    setTypingUsersMap({});
    setOnlineUsers([]);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'join_room', roomId: selectedRoomId }));
    }
  }, [selectedRoomId]);

  if (!open) return null;

  const handlePickChatImage = async (file?: File | null): Promise<string | null> => {
    if (!file) return null;
    setError('');
    try {
      return await prepareCoverImageDataUrl(file);
    } catch (e: any) {
      setError(e.message || 'تعذر قراءة الصورة المختارة.');
      return null;
    }
  };

  const handleSendChatMessage = async (payload: {
    id: string;
    text: string;
    imageUrl?: string;
    attachmentFileId?: string;
    attachmentTitle?: string;
    replyTo?: ChatReplyRef;
  }) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const targetRoomId = selectedRoomId;
    const currentRoom = conversations.find((c) => c.id === targetRoomId);
    const optimisticMsg = {
      id: payload.id,
      roomId: targetRoomId,
      senderUid: user.uid,
      senderName: user.displayName,
      senderAiId: user.aiId,
      senderTier: user.tier,
      senderRoleName: user.roleName,
      text: payload.text,
      imageUrl: payload.imageUrl || undefined,
      attachmentFileId: payload.attachmentFileId || null,
      attachmentTitle: payload.attachmentTitle || null,
      replyTo: payload.replyTo,
      reactions: {},
      isPinned: false,
      createdAt: new Date().toISOString(),
      pending: true,
    };
    setError('');
    setRoomMessages((prev) => {
      const list = prev[targetRoomId] || [];
      if (list.some((m) => m.id === payload.id)) return prev;
      return { ...prev, [targetRoomId]: [...list, optimisticMsg] };
    });

    const wsOpen = wsRef.current && wsRef.current.readyState === WebSocket.OPEN;
    if (wsOpen) {
      wsRef.current?.send(
        JSON.stringify({
          type: 'chat:send',
          roomId: targetRoomId,
          id: payload.id,
          text: payload.text,
          imageUrl: payload.imageUrl || undefined,
          attachmentFileId: payload.attachmentFileId || undefined,
          attachmentTitle: payload.attachmentTitle || undefined,
          replyTo: payload.replyTo || undefined,
        })
      );
      if (hasVerifiedFirebaseAuth()) {
        syncConversationMessageToFirestore(targetRoomId, { ...optimisticMsg, pending: false }, currentRoom).catch(() => {});
      }
      return;
    }

    try {
      const res = await apiFetch<{ message: any; messages?: any[] }>(
        `/api/platform/community/rooms/${encodeURIComponent(targetRoomId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            text: payload.text,
            roomName: currentRoom?.name || undefined,
            imageUrl: payload.imageUrl || undefined,
            attachmentFileId: payload.attachmentFileId || undefined,
            attachmentTitle: payload.attachmentTitle || undefined,
          }),
        }
      );
      if (res?.message && hasVerifiedFirebaseAuth()) {
        syncConversationMessageToFirestore(targetRoomId, res.message, currentRoom).catch(() => {});
      }
      setRoomMessages((prev) => {
        if (Array.isArray(res.messages)) {
          return { ...prev, [targetRoomId]: res.messages };
        }
        const list = prev[targetRoomId] || [];
        const withoutOpt = list.filter((m) => m.id !== payload.id && m.id !== res.message?.id);
        return {
          ...prev,
          [targetRoomId]: res.message ? [...withoutOpt, res.message] : withoutOpt,
        };
      });
    } catch (e: any) {
      if (hasVerifiedFirebaseAuth()) {
        try {
          const fallbackMsg = { ...optimisticMsg, pending: false };
          await syncConversationMessageToFirestore(targetRoomId, fallbackMsg, currentRoom);
          setRoomMessages((prev) => ({
            ...prev,
            [targetRoomId]: (prev[targetRoomId] || []).map((m) =>
              m.id === payload.id ? fallbackMsg : m
            ),
          }));
          return;
        } catch {
          // fall through
        }
      }
      setRoomMessages((prev) => ({
        ...prev,
        [targetRoomId]: (prev[targetRoomId] || []).filter((m) => m.id !== payload.id),
      }));
      setError(translateNetworkError(e));
    }
  };

  const handleReactMessage = (msgId: string, emoji: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const targetRoomId = selectedRoomId;
    setRoomMessages((prev) => {
      const list = prev[targetRoomId] || [];
      return {
        ...prev,
        [targetRoomId]: list.map((m) => {
          if (m.id !== msgId) return m;
          const reactions = { ...(m.reactions || {}) };
          const users: string[] = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
          const idx = users.indexOf(user.uid);
          if (idx >= 0) users.splice(idx, 1);
          else users.push(user.uid);
          if (users.length > 0) reactions[emoji] = users;
          else delete reactions[emoji];
          return { ...m, reactions };
        }),
      };
    });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'chat:react', roomId: targetRoomId, messageId: msgId, emoji })
      );
    }
  };

  const handlePinMessage = (msgId: string) => {
    if (!user || !isStaff) return;
    const targetRoomId = selectedRoomId;
    setRoomMessages((prev) => {
      const list = prev[targetRoomId] || [];
      const target = list.find((m) => m.id === msgId);
      if (!target) return prev;
      const nextPinned = !Boolean(target.isPinned);
      return {
        ...prev,
        [targetRoomId]: list.map((m) => ({
          ...m,
          isPinned: m.id === msgId ? nextPinned : nextPinned ? false : m.isPinned,
        })),
      };
    });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'chat:pin', roomId: targetRoomId, messageId: msgId })
      );
    }
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!user) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'typing:set', roomId: selectedRoomId, isTyping })
      );
    }
  };

  const deleteChatMessage = async (msgId: string) => {
    const targetRoomId = selectedRoomId;
    setRoomMessages((prev) => ({
      ...prev,
      [targetRoomId]: (prev[targetRoomId] || []).filter((m) => m.id !== msgId),
    }));
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'chat:delete', roomId: targetRoomId, messageId: msgId })
      );
    }
    try {
      await apiFetch<{ messages?: any[] }>(
        `/api/platform/community/rooms/${encodeURIComponent(targetRoomId)}/messages/${encodeURIComponent(msgId)}`,
        { method: 'DELETE' }
      ).catch(() => {});
      if (hasVerifiedFirebaseAuth()) {
        deleteConversationMessageFromFirestore(targetRoomId, msgId).catch(() => {});
      }
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const sendQuizBuzz = () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'quiz:buzz', score: user.points || 10 }));
    } else {
      setNotice(`تفاعل نشط مسجل لـ ${user.displayName} (${user.points || 10} نقطة)!`);
    }
  };

  const handleCreateRoom = async (name: string, type: 'group' | 'channel', subject: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const cleanName = name.trim();
    if (!cleanName) return;
    setError('');
    try {
      const res = await apiFetch<any>('/api/platform/community/conversations', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          type: isStaff ? type : 'group',
          subject: subject || 'الثانية باكالوريا',
        }),
      });
      if (res?.conversation && hasVerifiedFirebaseAuth()) {
        ensureConversationRoomInFirestore(res.conversation).catch(() => {});
      }
      setConversations((prev) =>
        prev.some((c) => c.id === res.conversation.id) ? prev : [...prev, res.conversation]
      );
      setRoomMessages((prev) => ({
        ...prev,
        [res.conversation.id]: prev[res.conversation.id] || [],
      }));
      setSelectedRoomId(res.conversation.id);
      setNotice(`تم إنشاء غرفة "${res.conversation.name}" بنجاح!`);
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const handlePickPostImage = async (file?: File | null) => {
    if (!file) return;
    setUploadingPostImg(true);
    setError('');
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      setPostImageUrl(dataUrl);
    } catch (e: any) {
      setError(e.message || 'تعذر قراءة الصورة المختارة.');
    } finally {
      setUploadingPostImg(false);
    }
  };

  const publishPost = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!postText.trim() && !postImageUrl) {
      setError('يرجى كتابة محتوى المنشور أو إرفاق صورة قبل النشر.');
      return;
    }
    setPublishingPost(true);
    setError('');
    try {
      const res = await apiFetch<any>('/api/platform/community/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: postText.trim(),
          category: postCategory,
          imageUrl: postImageUrl || undefined,
        }),
      });
      setPosts((prev) => {
        const next = [res.post, ...prev];
        const sorted = next.sort((a: any, b: any) => {
          if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
        writeCommunitySnapshot(sorted, conversations, roomMessages);
        return sorted;
      });
      if (res?.post && hasVerifiedFirebaseAuth()) {
        syncPostToFirestore(res.post).catch(() => {});
      }
      setPostText('');
      setPostImageUrl('');
      setNotice('تم نشر مشاركتك في ساحة المجتمع بنجاح.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPublishingPost(false);
    }
  };

  const togglePinPost = async (postId: string) => {
    if (!isStaff) return;
    try {
      const res = await apiFetch<any>(`/api/platform/community/posts/${postId}/pin`, { method: 'POST' });
      if (res?.post && hasVerifiedFirebaseAuth()) {
        syncPostToFirestore(res.post).catch(() => {});
      }
      setPosts((prev) =>
        prev
          .map((p) => (p.id === postId ? res.post : p))
          .sort((a: any, b: any) => {
            if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          })
      );
    } catch (e: any) {
      setError(e.message);
    }
  };

  const deletePost = async (postId: string) => {
    try {
      try {
        const rawDel = JSON.parse(localStorage.getItem('manara_deleted_post_ids_v1') || '[]');
        const nextDel = Array.from(new Set([...(Array.isArray(rawDel) ? rawDel : []), String(postId)])).slice(-200);
        localStorage.setItem('manara_deleted_post_ids_v1', JSON.stringify(nextDel));
      } catch {
        // ignore
      }
      await apiFetch(`/api/platform/community/posts/${postId}`, { method: 'DELETE' });
      if (hasVerifiedFirebaseAuth()) {
        deletePostFromFirestore(postId).catch(() => {});
      }
      setPosts((prev) => {
        const next = prev.filter((p) => p.id !== postId);
        writeCommunitySnapshot(next, conversations, roomMessages);
        return next;
      });
      setNotice('تم حذف المنشور بنجاح.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const toggleLike = async (postId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<any>(`/api/platform/community/posts/${postId}/like`, { method: 'POST' });
      if (res?.post && hasVerifiedFirebaseAuth()) {
        syncPostToFirestore(res.post).catch(() => {});
      }
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const addComment = async (postId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const text = (commentMap[postId] || '').trim();
    if (!text) return;
    try {
      const res = await apiFetch<any>(`/api/platform/community/posts/${postId}/comment`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      const latestComment = Array.isArray(res?.post?.comments)
        ? res.post.comments[res.post.comments.length - 1]
        : null;
      if (latestComment && hasVerifiedFirebaseAuth()) {
        syncCommentToFirestore(postId, latestComment).catch(() => {});
      }
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
      setCommentMap((prev) => ({ ...prev, [postId]: '' }));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const friendAction = async (targetUid: string, action?: 'accept' | 'block') => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch('/api/platform/community/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUid, action }),
      });
      setNotice(
        action === 'block'
          ? 'تم حظر المستخدم.'
          : action === 'accept'
          ? 'تم قبول طلب الصداقة.'
          : 'تم إرسال طلب الصداقة.'
      );
      loadOverview();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const addCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!calTitle.trim()) return;
    try {
      const res = await apiFetch<any>('/api/platform/community/calendar', {
        method: 'POST',
        body: JSON.stringify({ title: calTitle.trim(), date: calDate, category: calCat }),
      });
      if (res?.event && hasVerifiedFirebaseAuth()) {
        syncCalendarEventToFirestore(res.event).catch(() => {});
      }
      setCalendarEvents((prev) => [res.event, ...prev]);
      setCalTitle('');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const filteredPosts = posts.filter((p) =>
    postFilterCategory === 'الكل' ? true : (p.category || 'نقاش عام') === postFilterCategory
  );

  const currentMessages = roomMessages[selectedRoomId] || [];
  const typingUsers = Object.values(typingUsersMap);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-1.5 sm:p-4">
      <div className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-[#0B121E] dark:text-slate-100">
        {/* Clean Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-[#070C15]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-600/30 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base sm:text-lg font-extrabold">مجتمع المنارة التعليمي</h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                ساحة النقاش والمنشورات · غرف المذاكرة الفورية · الأصدقاء · التقويم الشخصي
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onOpenSupport && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSupport();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/35 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
              >
                <Headphones className="h-3.5 w-3.5" />
                <span>الدعم المباشر</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="إغلاق المجتمع"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-5 py-2.5 dark:border-slate-800 dark:bg-[#0B121E]">
          {[
            { id: 'posts', label: 'ساحة النقاش والمنشورات', icon: Bell },
            { id: 'chats', label: 'غرف المذاكرة الفورية', icon: MessageSquare },
            { id: 'friends', label: 'الزملاء والأصدقاء', icon: Users },
            { id: 'calendar', label: 'التقويم الشخصي', icon: Calendar },
            { id: 'help', label: 'الدعم المباشر والإرشادات', icon: Headphones },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as CommunityTab)}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
            <span>{error}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  loadOverview();
                  if (selectedRoomId) fetchRoomMessages(selectedRoomId, true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-600"
              >
                <RefreshCw className="h-3 w-3" />
                <span>إعادة المحاولة</span>
              </button>
              <button
                type="button"
                onClick={() => setError('')}
                className="rounded-lg px-2 py-1 text-[11px] underline hover:opacity-80"
              >
                <span>إخفاء</span>
              </button>
            </div>
          </div>
        )}
        {notice && (
          <div className="mx-5 mt-3 flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="underline">
              إخفاء
            </button>
          </div>
        )}

        {/* Body */}
        <div className={tab === 'chats' ? 'flex-1 overflow-hidden p-0' : 'flex-1 overflow-y-auto p-5'}>
          {loading && tab !== 'chats' && (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              جاري تحميل ساحة المجتمع...
            </div>
          )}

          {/* TAB 1: COMMUNITY POSTS FEED */}
          {tab === 'posts' && (
            <div className="mx-auto max-w-3xl space-y-6">
              {/* Interactive Category Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                  {POST_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setPostFilterCategory(cat)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        postFilterCategory === cat
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-amber-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {filteredPosts.length} مشاركة
                </div>
              </div>

              {/* Clean Single-Elevation Composer */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    نشر مشاركة أو استفسار علمي
                  </span>
                  <select
                    value={postCategory}
                    onChange={(e) => setPostCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="نقاش عام">نقاش عام</option>
                    <option value="استفسار درس">استفسار درس</option>
                    <option value="ملخصات وفوائد">ملخصات وفوائد</option>
                    {isStaff && <option value="إعلانات الإدارة">إعلانات الإدارة</option>}
                  </select>
                </div>

                <textarea
                  dir="auto"
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  rows={3}
                  placeholder="شارك تلخيص درس، مسألة تحتاج حلاً، أو فائدة لزملائك في الباكالوريا..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 bidi-safe"
                />

                {postImageUrl && (
                  <div className="relative inline-block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                    <img
                      src={postImageUrl}
                      alt="معاينة صورة المنشور"
                      className="max-h-48 w-auto object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPostImageUrl('')}
                      className="absolute top-2 left-2 rounded-lg bg-black/70 p-1 text-white hover:bg-black"
                      aria-label="إزالة الصورة"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-emerald-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                    <ImageIcon className="h-4 w-4 text-emerald-600" />
                    <span>{uploadingPostImg ? 'جاري التجهيز...' : 'إرفاق صورة'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handlePickPostImage(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={publishPost}
                    disabled={publishingPost}
                    className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {publishingPost ? 'جاري النشر...' : 'نشر في المجتمع'}
                  </button>
                </div>
              </div>

              {/* Posts Feed */}
              {filteredPosts.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                  لا توجد منشورات في هذا التصنيف بعد. كن أول من يشارك!
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredPosts.map((post) => {
                    const liked = Boolean(user && post.likes?.includes(user.uid));
                    const canDelete = Boolean(user && (post.authorUid === user.uid || isStaff));
                    const safePostImage = sanitizeMediaSrc(post.imageUrl);
                    const isStaffPost = Boolean(post.authorTier >= 1 && post.authorTier <= 10);
                    return (
                      <article
                        key={post.id}
                        className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5 dark:border-slate-800 dark:bg-[#0E1626]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenDigitalCity(post.authorAiId || post.authorUid)}
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-extrabold text-slate-800 hover:ring-2 hover:ring-emerald-600 dark:bg-slate-800 dark:text-amber-300"
                            >
                              {Array.from(String(post.authorName || 'م'))[0] || 'م'}
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onOpenDigitalCity(post.authorAiId || post.authorUid)}
                                className="flex flex-wrap items-center gap-2 text-right hover:underline"
                              >
                                <span dir="auto" className="text-sm font-extrabold bidi-safe">
                                  {post.authorName}
                                </span>
                                {isStaffPost && (
                                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                                    · {post.authorRoleName || 'الإدارة'}
                                  </span>
                                )}
                              </button>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                                <span className="font-code-ltr">{post.authorAiId}</span>
                                <span aria-hidden="true">·</span>
                                <span>{post.category || 'نقاش عام'}</span>
                                <span aria-hidden="true">·</span>
                                <span>{new Date(post.createdAt).toLocaleDateString('ar-EG')}</span>
                                {post.isPinned && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                                      <Pin className="h-3 w-3" />
                                      مثبّت
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isStaff && (
                              <button
                                type="button"
                                onClick={() => togglePinPost(post.id)}
                                title={post.isPinned ? 'إلغاء التثبيت' : 'تثبيت المنشور'}
                                className={`rounded-lg border p-1.5 transition ${
                                  post.isPinned
                                    ? 'border-amber-500/50 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                    : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                                }`}
                              >
                                <Pin className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => deletePost(post.id)}
                                title="حذف المنشور"
                                className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleLike(post.id)}
                              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                                liked
                                  ? 'border-rose-500/60 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Heart className="h-3.5 w-3.5" />
                              <span className="font-mono-num">{post.likes?.length || 0}</span>
                            </button>
                          </div>
                        </div>

                        <p dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200 bidi-safe">
                          {post.content}
                        </p>

                        {safePostImage && (
                          <button
                            type="button"
                            onClick={() => setLightboxImg(safePostImage)}
                            className="group relative block max-w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800"
                          >
                            <img
                              src={safePostImage}
                              alt="صورة مرفقة بالمنشور"
                              referrerPolicy="no-referrer"
                              className="max-h-80 w-auto object-contain bg-slate-100 dark:bg-slate-950"
                            />
                            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-bold text-white opacity-0 transition group-hover:opacity-100">
                              <ZoomIn className="h-3.5 w-3.5" />
                              تكبير
                            </span>
                          </button>
                        )}

                        {/* Comments */}
                        <div className="space-y-2.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                          {(post.comments || []).map((c: any) => (
                            <div
                              key={c.id}
                              className="rounded-xl bg-slate-50 px-3.5 py-2 text-xs leading-relaxed dark:bg-slate-900/80"
                            >
                              <span dir="auto" className="font-bold text-slate-900 dark:text-white bidi-safe">
                                {c.authorName}:{' '}
                              </span>
                              <span dir="auto" className="text-slate-700 dark:text-slate-300 bidi-safe">
                                {c.text}
                              </span>
                            </div>
                          ))}
                          <div className="flex gap-2">
                            <input
                              dir="auto"
                              value={commentMap[post.id] || ''}
                              onChange={(e) => setCommentMap((prev) => ({ ...prev, [post.id]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addComment(post.id);
                                }
                              }}
                              placeholder="أضف تعليقاً أو إجابة..."
                              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 bidi-safe"
                            />
                            <button
                              type="button"
                              onClick={() => addComment(post.id)}
                              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
                            >
                              تعليق
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: REBUILT REALTIME STUDY CHAT ROOM */}
          {tab === 'chats' && (
            <StudyChatRoom
              user={user}
              isStaff={isStaff}
              conversations={conversations}
              selectedRoomId={selectedRoomId}
              onSelectRoom={(id) => {
                setSelectedRoomId(id);
                setError('');
              }}
              messages={currentMessages}
              roomMessagesMap={roomMessages}
              userFiles={userFiles}
              onlineUsers={onlineUsers}
              typingUsers={typingUsers}
              wsConnected={wsConnected}
              onSendMessage={handleSendChatMessage}
              onDeleteMessage={deleteChatMessage}
              onReactMessage={handleReactMessage}
              onPinMessage={handlePinMessage}
              onTypingChange={handleTypingChange}
              onPickImage={handlePickChatImage}
              onCreateRoom={handleCreateRoom}
              onRefreshRoom={() => fetchRoomMessages(selectedRoomId, true)}
              onSendBuzz={sendQuizBuzz}
              onOpenDigitalCity={onOpenDigitalCity}
              onOpenLightbox={(url) => setLightboxImg(url)}
              onRequireAuth={onRequireAuth}
            />
          )}

          {/* TAB 3: FRIENDS & DIRECTORY */}
          {tab === 'friends' && (
            <div className="space-y-6">
              {friendships.length > 0 && (
                <div>
                  <h3 className="mb-3 text-sm font-bold">طلبات الصداقة والعلاقات ({friendships.length})</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {friendships.map((f) => {
                      const incoming = user && f.toUid === user.uid && f.status === 'pending';
                      const otherUid = user && f.fromUid === user.uid ? f.toUid : f.fromUid;
                      return (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0E1626]"
                        >
                          <div>
                            <div dir="auto" className="text-sm font-bold bidi-safe">{f.fromName || otherUid}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {f.status === 'accepted' ? 'أصدقاء' : f.status === 'blocked' ? 'محظور' : 'بانتظار القبول'}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {incoming && (
                              <button
                                type="button"
                                onClick={() => friendAction(otherUid, 'accept')}
                                className="flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>قبول</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenDigitalCity(otherUid)}
                              className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
                            >
                              المدينة
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">دليل أعضاء المنارة</h3>
                  <div className="flex gap-2">
                    <input
                      value={peopleQuery}
                      onChange={(e) => setPeopleQuery(e.target.value)}
                      placeholder="ابحث بالاسم أو AI ID..."
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => searchPeople(peopleQuery)}
                      className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white dark:bg-emerald-700"
                    >
                      بحث
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {peopleList
                    .filter((p) => p.uid !== user?.uid)
                    .map((p) => (
                      <div
                        key={p.uid}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0E1626]"
                      >
                        <div>
                          <div dir="auto" className="font-extrabold bidi-safe">{p.displayName}</div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-code-ltr">{p.aiId}</span> · {p.roleName} ·{' '}
                            <span className="font-mono-num">{p.points}</span> نقطة
                          </div>
                          <p dir="auto" className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400 bidi-safe">
                            {p.bio}
                          </p>
                        </div>
                        <div className="mt-3.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => friendAction(p.uid)}
                            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>إضافة صديق</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenDigitalCity(p.aiId)}
                            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold dark:border-slate-700"
                          >
                            زيارة
                          </button>
                          <button
                            type="button"
                            onClick={() => friendAction(p.uid, 'block')}
                            title="حظر المستخدم"
                            className="rounded-xl border border-rose-300 p-2 text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/50"
                          >
                            <ShieldBan className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: PERSONAL CALENDAR */}
          {tab === 'calendar' && (
            <div className="mx-auto max-w-3xl space-y-5">
              <form
                onSubmit={addCalendarEvent}
                className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-[#0E1626]"
              >
                <input
                  value={calTitle}
                  onChange={(e) => setCalTitle(e.target.value)}
                  placeholder="موعد مذاكرة، اختبار، ورد قرآني..."
                  className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="date"
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-600"
                >
                  إضافة للتقويم
                </button>
              </form>

              <div className="space-y-2.5">
                {calendarEvents.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">
                    لا توجد مواعيد مسجلة في تقويمك الشخصي.
                  </div>
                ) : (
                  calendarEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0E1626]"
                    >
                      <div>
                        <div dir="auto" className="font-bold bidi-safe">{ev.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{ev.category}</div>
                      </div>
                      <div className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {ev.date}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 5: DIRECT SUPPORT & COMMUNITY GUIDELINES */}
          {tab === 'help' && (
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-50/70 p-6 space-y-4 dark:border-emerald-700/40 dark:bg-emerald-950/30">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
                    <Headphones className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      الدعم الفني المباشر — تواصل فوري مع الإدارة
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      تم تحويل نظام الدعم إلى محادثة مباشرة فورية بدلاً من التذاكر التقليدية. يمكنك إرسال سؤالك أو إرفاق لقطات الشاشة والملفات، وسيصل رد المالك أو المشرفين في نفس المحادثة.
                    </p>
                  </div>
                </div>
                {onOpenSupport && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSupport();
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-600 transition"
                  >
                    <Headphones className="h-4 w-4" />
                    <span>فتح الدعم الفني المباشر الآن</span>
                  </button>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#0E1626]">
                <h3 className="text-sm font-extrabold">ضوابط وإرشادات مجتمع المنارة</h3>
                <div className="space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">1. التركيز العلمي والأخلاقي</div>
                    <p>المجتمع مخصص لمناقشة دروس الثانية باكالوريا وتبادل الملخصات والحلول العلمية بروح التعاون والاحترام.</p>
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">2. نشر المحتوى الرسمي والكورسات</div>
                    <p>رفع الملفات الرسمية، إنشاء الكورسات، والاختبارات المعتمدة محصور على المالك والمشرفين لضمان جودة المنهج.</p>
                  </div>
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">3. معرّف AI ID وحماية الخصوصية</div>
                    <p>استخدم معرّفك الرقمي للتواصل بأمان مع زملائك دون الحاجة لمشاركة أرقام أو بيانات شخصية حساسة.</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/92 p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div className="relative max-h-[90vh] max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute -top-10 left-0 rounded-xl bg-white/15 p-2 text-white hover:bg-white/25"
              aria-label="إغلاق الصورة"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxImg}
              alt="معاينة كاملة"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] w-auto rounded-2xl border border-white/15 object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
