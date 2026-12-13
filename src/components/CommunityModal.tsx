import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Flag,
  HelpCircle,
  Heart,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  ShieldBan,
  UserCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, getSessionToken, isStaticHostMode } from '../lib/api';
import type { UserProfile } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onOpenDigitalCity: (identifier: string) => void;
}

type CommunityTab = 'chats' | 'posts' | 'friends' | 'calendar' | 'help';

export default function CommunityModal({
  open,
  onClose,
  user,
  onRequireAuth,
  onOpenDigitalCity,
}: Props) {
  const [tab, setTab] = useState<CommunityTab>('chats');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Overview data
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState('conv_public_study');
  const [roomMessages, setRoomMessages] = useState<Record<string, any[]>>({});
  const [posts, setPosts] = useState<any[]>([]);
  const [friendships, setFriendships] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [peopleList, setPeopleList] = useState<UserProfile[]>([]);
  const [peopleQuery, setPeopleQuery] = useState('');

  // Chat compose
  const [chatText, setChatText] = useState('');
  const [selectedFileId, setSelectedFileId] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomType, setNewRoomType] = useState<'group' | 'channel'>('group');
  const wsRef = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Posts compose
  const [postText, setPostText] = useState('');
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  // Calendar compose
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [calCat, setCalCat] = useState('مذاكرة');

  // Help / Report / Suggestion
  const [reportKind, setReportKind] = useState<'suggestion' | 'report'>('suggestion');
  const [reportReason, setReportReason] = useState('');
  const [reportAttachments, setReportAttachments] = useState<Array<{ name: string; mimeType: string; size: number; dataUrl: string }>>([]);

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<any>('/api/platform/community/overview');
      setConversations(data.conversations || []);
      setRoomMessages(data.messages || {});
      setPosts(data.posts || []);
      setFriendships(data.friendships || []);
      setCalendarEvents(data.calendarEvents || []);

      if (user) {
        try {
          const filesRes = await apiFetch<any>('/api/files');
          setUserFiles(filesRes.files || []);
        } catch {
          // ignore
        }
      }
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل بيانات المجتمع.');
    } finally {
      setLoading(false);
    }
  };

  const searchPeople = async (q = '') => {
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
    loadOverview();
    searchPeople('');
  }, [open, user?.uid]);

  // Real-time WebSocket connection (active when Express backend is present)
  useEffect(() => {
    if (!open || isStaticHostMode()) return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      const tok = getSessionToken();
      if (tok) {
        ws.send(JSON.stringify({ type: 'auth', token: tok }));
      }
      ws.send(JSON.stringify({ type: 'join_room', roomId: selectedRoomId }));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'room:history' && msg.roomId) {
          setRoomMessages((prev) => ({ ...prev, [msg.roomId]: msg.messages || [] }));
        } else if (msg.type === 'chat:message' && msg.roomId && msg.message) {
          setRoomMessages((prev) => ({
            ...prev,
            [msg.roomId]: [...(prev[msg.roomId] || []), msg.message],
          }));
        } else if (msg.type === 'quiz:buzz') {
          setNotice(`تنبيه منافسة مباشرة: ${msg.displayName} سجّل تفاعلاً (${msg.score} نقطة)`);
        } else if (msg.type === 'error' && msg.message) {
          setError(msg.message);
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [open, user?.uid]);

  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'join_room', roomId: selectedRoomId }));
    }
  }, [selectedRoomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages, selectedRoomId]);

  if (!open) return null;

  const sendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const text = chatText.trim();
    if (!text) return;
    const attached = userFiles.find((f) => f.id === selectedFileId);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:send',
          roomId: selectedRoomId,
          text,
          attachmentFileId: attached?.id || null,
          attachmentTitle: attached?.title || null,
        })
      );
      setChatText('');
      setSelectedFileId('');
    } else if (isStaticHostMode()) {
      const localMsg = {
        id: `msg_${Date.now()}`,
        senderUid: user.uid,
        senderName: user.displayName,
        senderAiId: user.aiId,
        text,
        attachmentFileId: attached?.id || null,
        attachmentTitle: attached?.title || null,
        createdAt: new Date().toISOString(),
      };
      setRoomMessages((prev) => ({
        ...prev,
        [selectedRoomId]: [...(prev[selectedRoomId] || []), localMsg],
      }));
      setChatText('');
      setSelectedFileId('');
    } else {
      setError('اتصال الدردشة الفورية غير متاح حالياً، أعد المحاولة.');
    }
  };

  const sendQuizBuzz = () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'quiz:buzz', score: user.points || 10 }));
    }
  };

  const createConversation = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!newRoomName.trim()) return;
    setError('');
    try {
      const res = await apiFetch<any>('/api/platform/community/conversations', {
        method: 'POST',
        body: JSON.stringify({ name: newRoomName.trim(), type: newRoomType, subject: 'عام' }),
      });
      setConversations((prev) => [...prev, res.conversation]);
      setSelectedRoomId(res.conversation.id);
      setNewRoomName('');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const publishPost = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!postText.trim()) return;
    try {
      const res = await apiFetch<any>('/api/platform/community/posts', {
        method: 'POST',
        body: JSON.stringify({ content: postText.trim() }),
      });
      setPosts((prev) => [res.post, ...prev]);
      setPostText('');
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
      setNotice(action === 'block' ? 'تم حظر المستخدم.' : action === 'accept' ? 'تم قبول طلب الصداقة.' : 'تم إرسال طلب الصداقة.');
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
      setCalendarEvents((prev) => [res.event, ...prev]);
      setCalTitle('');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handlePickReportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const picked = Array.from(fileList).slice(0, 4 - reportAttachments.length);
    for (const file of picked) {
      if (file.size > 3 * 1024 * 1024) {
        setError(`الملف "${file.name}" يتجاوز الحد الأقصى للمرفقات (3 ميجابايت).`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => resolve('');
        r.readAsDataURL(file);
      });
      if (dataUrl) {
        setReportAttachments((prev) => [
          ...prev.slice(0, 3),
          { name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, dataUrl },
        ]);
      }
    }
  };

  const submitReportOrSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!reportReason.trim() && reportAttachments.length === 0) return;
    try {
      await apiFetch('/api/platform/reports', {
        method: 'POST',
        body: JSON.stringify({
          kind: reportKind,
          reason: reportReason.trim(),
          attachments: reportAttachments,
        }),
      });
      setReportReason('');
      setReportAttachments([]);
      setNotice(reportKind === 'suggestion' ? 'تم إرسال اقتراحك ومرفقاتك للإدارة بنجاح.' : 'تم استلام البلاغ مع المرفقات وسيتم مراجعته من الإدارة.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const currentMessages = roomMessages[selectedRoomId] || [];
  const activeConv = conversations.find((c) => c.id === selectedRoomId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-sm">
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h2 className="text-lg font-bold">المجتمع والتواصل المباشر والتقويم</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                غرف المذاكرة الفورية · المنشورات والتفاعل · الأصدقاء · التقويم الشخصي · الدعم والبلاغات
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 px-5 py-2.5 dark:border-slate-800">
          {[
            { id: 'chats', label: 'المحادثات والقنوات الفورية', icon: MessageSquare },
            { id: 'posts', label: 'منشورات المجتمع', icon: Bell },
            { id: 'friends', label: 'الأصدقاء والحظر', icon: Users },
            { id: 'calendar', label: 'التقويم الشخصي', icon: Calendar },
            { id: 'help', label: 'الدعم والبلاغات والاقتراحات', icon: HelpCircle },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as CommunityTab)}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-emerald-800 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="mx-5 mt-3 flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span>{notice}</span>
            <button onClick={() => setNotice('')} className="text-xs underline">إخفاء</button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && <div className="py-8 text-center text-sm text-slate-500">جاري تحميل بيانات المجتمع...</div>}

          {/* TAB 1: REALTIME CHATS & CHANNELS */}
          {tab === 'chats' && (
            <div className="grid h-full min-h-[420px] grid-cols-1 gap-4 md:grid-cols-3">
              {/* Rooms Sidebar */}
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">الغرف والقنوات</h3>
                <div className="flex-1 space-y-1.5 overflow-y-auto">
                  {conversations.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setSelectedRoomId(c.id)}
                      className={`w-full rounded-lg border px-3 py-2 text-right transition ${
                        selectedRoomId === c.id
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100'
                          : 'border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-sm font-semibold">{c.name}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {c.type === 'channel' ? 'قناة إعلانات' : 'مجموعة نقاش'} · {c.subject || 'عام'}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Create Room */}
                <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <input
                    value={newRoomName}
                    onChange={(e) => setNewRoomName(e.target.value)}
                    placeholder="اسم غرفة جديدة..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                  <div className="flex items-center gap-2">
                    <select
                      value={newRoomType}
                      onChange={(e) => setNewRoomType(e.target.value as 'group' | 'channel')}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="group">مجموعة مذاكرة</option>
                      <option value="channel">قناة إعلانات (للمشرفين)</option>
                    </select>
                    <button
                      onClick={createConversation}
                      className="flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>إنشاء</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Chat Messages */}
              <div className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950 md:col-span-2">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                  <div>
                    <div className="font-bold">{activeConv?.name || 'المحادثة'}</div>
                    <div className="text-xs text-slate-500">
                      بث فوري عبر WebSocket · يمكن إرفاق الملفات
                    </div>
                  </div>
                  <button
                    onClick={sendQuizBuzz}
                    className="flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>إرسال تفاعل مباشر</span>
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4 max-h-[340px]">
                  {currentMessages.length === 0 ? (
                    <div className="py-12 text-center text-sm text-slate-400">لا توجد رسائل بعد في هذه الغرفة.</div>
                  ) : (
                    currentMessages.map((m) => {
                      const mine = user && m.senderUid === user.uid;
                      return (
                        <div key={m.id} className={`flex flex-col ${mine ? 'items-start' : 'items-end'}`}>
                          <div
                            className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-sm ${
                              mine
                                ? 'bg-emerald-800 text-white'
                                : 'border border-slate-200 bg-slate-100 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                            }`}
                          >
                            <div className="mb-1 flex items-center gap-2 text-xs opacity-80">
                              <span dir="auto" className="font-bold bidi-safe">{m.senderName}</span>
                              {m.senderAiId && <span className="font-code-ltr">{m.senderAiId}</span>}
                            </div>
                            <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                            {m.attachmentTitle && (
                              <a
                                href={`/api/files/${m.attachmentFileId}/content`}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-2 flex items-center gap-1.5 rounded-md bg-black/15 px-2.5 py-1 text-xs underline"
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                                <span>{m.attachmentTitle}</span>
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <form onSubmit={sendChatMessage} className="border-t border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {userFiles.length > 0 && (
                      <select
                        value={selectedFileId}
                        onChange={(e) => setSelectedFileId(e.target.value)}
                        className="max-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="">إرفاق ملف...</option>
                        {userFiles.map((f) => (
                          <option key={f.id} value={f.id}>{f.title}</option>
                        ))}
                      </select>
                    )}
                    <input
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder={user ? 'اكتب رسالتك هنا...' : 'سجل الدخول للمشاركة في المحادثة...'}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
                    >
                      <Send className="h-4 w-4" />
                      <span>إرسال</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* TAB 2: COMMUNITY POSTS */}
          {tab === 'posts' && (
            <div className="mx-auto max-w-3xl space-y-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <textarea
                  value={postText}
                  onChange={(e) => setPostText(e.target.value)}
                  rows={3}
                  placeholder="شارك فائدة علمية، تلخيص درس، أو سؤالاً للمجتمع..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="mt-2.5 flex justify-end">
                  <button
                    onClick={publishPost}
                    className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    نشر في المجتمع
                  </button>
                </div>
              </div>

              {posts.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">لا توجد منشورات بعد. كن أول من يشارك فائدة!</div>
              ) : (
                posts.map((post) => {
                  const liked = user && post.likes?.includes(user.uid);
                  return (
                    <div key={post.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
                      <div className="flex items-center justify-between">
                        <button
                          onClick={() => onOpenDigitalCity(post.authorAiId || post.authorUid)}
                          className="text-right hover:underline"
                        >
                          <div dir="auto" className="font-bold bidi-safe">{post.authorName}</div>
                          <div className="text-xs text-slate-500">
                            <span className="font-code-ltr">{post.authorAiId}</span> · {new Date(post.createdAt).toLocaleDateString('ar-EG')}
                          </div>
                        </button>
                        <button
                          onClick={() => toggleLike(post.id)}
                          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold ${
                            liked
                              ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <Heart className="h-3.5 w-3.5" />
                          <span>{post.likes?.length || 0}</span>
                        </button>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{post.content}</p>

                      {/* Comments */}
                      <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        {(post.comments || []).map((c: any) => (
                          <div key={c.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-900">
                            <span dir="auto" className="font-bold bidi-safe">{c.authorName}: </span>
                            <span>{c.text}</span>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <input
                            value={commentMap[post.id] || ''}
                            onChange={(e) => setCommentMap((prev) => ({ ...prev, [post.id]: e.target.value }))}
                            placeholder="أضف تعليقاً..."
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                          />
                          <button
                            onClick={() => addComment(post.id)}
                            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                          >
                            تعليق
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: FRIENDS & DIRECTORY */}
          {tab === 'friends' && (
            <div className="space-y-6">
              {friendships.length > 0 && (
                <div>
                  <h3 className="mb-2.5 text-sm font-bold">طلبات الصداقة والعلاقات ({friendships.length})</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {friendships.map((f) => {
                      const incoming = user && f.toUid === user.uid && f.status === 'pending';
                      const otherUid = user && f.fromUid === user.uid ? f.toUid : f.fromUid;
                      return (
                        <div key={f.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                          <div>
                            <div className="text-sm font-bold">{f.fromName || otherUid}</div>
                            <div className="text-xs text-slate-500">
                              الحالة: {f.status === 'accepted' ? 'أصدقاء' : f.status === 'blocked' ? 'محظور' : 'بانتظار القبول'}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {incoming && (
                              <button
                                onClick={() => friendAction(otherUid, 'accept')}
                                className="flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs text-white"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>قبول</span>
                              </button>
                            )}
                            <button
                              onClick={() => onOpenDigitalCity(otherUid)}
                              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700"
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
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      onClick={() => searchPeople(peopleQuery)}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      بحث
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {peopleList
                    .filter((p) => p.uid !== user?.uid)
                    .map((p) => (
                      <div key={p.uid} className="flex flex-col justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                        <div>
                          <div dir="auto" className="font-bold bidi-safe">{p.displayName}</div>
                          <div className="text-xs text-slate-500">
                            <span className="font-code-ltr">{p.aiId}</span> · {p.roleName} · <span className="tabular-nums">{p.points}</span> نقطة
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{p.bio}</p>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            onClick={() => friendAction(p.uid)}
                            className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>إضافة صديق</span>
                          </button>
                          <button
                            onClick={() => onOpenDigitalCity(p.aiId)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700"
                          >
                            زيارة
                          </button>
                          <button
                            onClick={() => friendAction(p.uid, 'block')}
                            title="حظر المستخدم"
                            className="rounded-lg border border-rose-300 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/50"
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
              <form onSubmit={addCalendarEvent} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950">
                <input
                  value={calTitle}
                  onChange={(e) => setCalTitle(e.target.value)}
                  placeholder="موعد مذاكرة، اختبار، ورد قرآني..."
                  className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <input
                  type="date"
                  value={calDate}
                  onChange={(e) => setCalDate(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  إضافة للتقويم
                </button>
              </form>

              <div className="space-y-2.5">
                {calendarEvents.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-500">لا توجد مواعيد مسجلة في تقويمك الشخصي.</div>
                ) : (
                  calendarEvents.map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                      <div>
                        <div className="font-bold">{ev.title}</div>
                        <div className="text-xs text-slate-500">{ev.category}</div>
                      </div>
                      <div className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                        {ev.date}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 5: HELP, FAQ, REPORTS & SUGGESTIONS */}
          {tab === 'help' && (
            <div className="mx-auto max-w-3xl space-y-6">
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="mb-3 font-bold">مركز المساعدة والأسئلة الشائعة</h3>
                <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
                  <div>
                    <div className="font-semibold">ما هو نظام AI ID المستقل؟</div>
                    <p className="text-xs text-slate-500">معرّف رقمي فريد (مثل MNR-XXXXXX) يتيح لك تسجيل الدخول برمز PIN مستقل وزيارة مساحتك في المدينة الرقمية ومشاركة ملفاتك.</p>
                  </div>
                  <div>
                    <div className="font-semibold">كيف أحصل على الشهادات والنقاط؟</div>
                    <p className="text-xs text-slate-500">يتم احتساب النقاط تلقائياً عند إتمام جلسات التركيز، تسليم الواجبات، الفوز في المسابقات، واجتياز الاختبارات بنسبة 80% فأعلى لإصدار شهادة فورية.</p>
                  </div>
                </div>
              </div>

              <form onSubmit={submitReportOrSuggestion} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <h3 className="flex items-center gap-2 font-bold">
                  <Flag className="h-4 w-4 text-amber-600" />
                  <span>إرسال بلاغ إداري أو اقتراح لتطوير المنصة</span>
                </h3>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setReportKind('suggestion')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      reportKind === 'suggestion' ? 'bg-emerald-700 text-white' : 'bg-white border border-slate-300 dark:bg-slate-900 dark:border-slate-700'
                    }`}
                  >
                    اقتراح تطوير
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportKind('report')}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${
                      reportKind === 'report' ? 'bg-rose-700 text-white' : 'bg-white border border-slate-300 dark:bg-slate-900 dark:border-slate-700'
                    }`}
                  >
                    بلاغ عن محتوى أو مشكلة
                  </button>
                </div>
                <textarea
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  rows={3}
                  placeholder="اكتب التفاصيل بوضوح..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900">
                      <Paperclip className="h-3.5 w-3.5 text-amber-600" />
                      <span>إرفاق صورة أو ملف (حتى 4 مرفقات)</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,.pdf,.txt,.md,.csv,.json"
                        className="hidden"
                        onChange={(e) => {
                          handlePickReportFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <span className="text-[11px] text-slate-500">يدعم الصور، لقطات الشاشة، PDF والملفات النصية</span>
                  </div>

                  {reportAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {reportAttachments.map((att, idx) => (
                        <div
                          key={`${att.name}_${idx}`}
                          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          {att.mimeType.startsWith('image/') && (
                            <img src={att.dataUrl} alt={att.name} className="h-7 w-7 rounded object-cover" />
                          )}
                          <span dir="auto" className="max-w-[140px] truncate font-medium bidi-safe">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setReportAttachments((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-rose-600 hover:text-rose-500"
                            aria-label="إزالة المرفق"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-emerald-700"
                >
                  إرسال إلى الإدارة
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
