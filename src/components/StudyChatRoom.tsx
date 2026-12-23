import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Check,
  Copy,
  Hash,
  Image as ImageIcon,
  Megaphone,
  MessageSquare,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { sanitizeMediaSrc } from '../lib/urlSafety';
import type { UserProfile } from '../types';

export interface ChatReplyRef {
  id: string;
  senderName: string;
  text: string;
}

export interface ChatMessageItem {
  id: string;
  roomId?: string;
  senderUid: string;
  senderName: string;
  senderAiId?: string;
  senderTier?: number;
  senderRoleName?: string;
  text?: string;
  imageUrl?: string;
  attachmentFileId?: string | null;
  attachmentTitle?: string | null;
  replyTo?: ChatReplyRef;
  reactions?: Record<string, string[]>;
  isPinned?: boolean;
  createdAt: string;
  pending?: boolean;
}

interface OnlineUser {
  uid: string;
  displayName: string;
  aiId?: string;
}

interface StudyChatRoomProps {
  user: UserProfile | null;
  isStaff: boolean;
  conversations: any[];
  selectedRoomId: string;
  onSelectRoom: (id: string) => void;
  messages: ChatMessageItem[];
  roomMessagesMap: Record<string, ChatMessageItem[]>;
  userFiles: any[];
  onlineUsers: OnlineUser[];
  typingUsers: string[];
  wsConnected: boolean;
  onSendMessage: (payload: {
    id: string;
    text: string;
    imageUrl?: string;
    attachmentFileId?: string;
    attachmentTitle?: string;
    replyTo?: ChatReplyRef;
  }) => Promise<void> | void;
  onDeleteMessage: (msgId: string) => void;
  onReactMessage: (msgId: string, emoji: string) => void;
  onPinMessage: (msgId: string) => void;
  onTypingChange: (isTyping: boolean) => void;
  onPickImage: (file?: File | null) => Promise<string | null>;
  onCreateRoom: (name: string, type: 'group' | 'channel', subject: string) => Promise<void> | void;
  onRefreshRoom: () => void;
  onSendBuzz: () => void;
  onOpenDigitalCity: (identifier: string) => void;
  onOpenLightbox: (url: string) => void;
  onRequireAuth: () => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '💡', '✅'];
const EMOJI_PALETTE = ['👍', '❤️', '🔥', '💡', '✅', '🎯', '📚', '👏', '🙏', '✨', '🤔', '😊'];
const SUBJECTS = [
  'الثانية باكالوريا',
  'الرياضيات',
  'الفيزياء والكيمياء',
  'علوم الحياة والأرض',
  'اللغة العربية',
  'اللغة الإنجليزية',
  'التربية الإسلامية',
  'الفلسفة',
  'التاريخ والجغرافيا',
  'نقاش عام',
];
const STUDY_TEMPLATES = [
  { label: 'سؤال', prefix: 'سؤال: ' },
  { label: 'ملخص', prefix: 'ملخص مهم: ' },
  { label: 'مساعدة', prefix: 'أحتاج مساعدة في: ' },
  { label: 'تم الفهم', prefix: 'تم الفهم، شكراً لكم ✅ ' },
];

function formatDateHeading(iso: string): string {
  try {
    const d = new Date(iso);
    const today = new Date();
    const yest = new Date();
    yest.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'اليوم';
    if (d.toDateString() === yest.toDateString()) return 'أمس';
    return d.toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'long' });
  } catch {
    return '';
  }
}

function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function StudyChatRoom({
  user,
  isStaff,
  conversations,
  selectedRoomId,
  onSelectRoom,
  messages,
  roomMessagesMap,
  userFiles,
  onlineUsers,
  typingUsers,
  wsConnected,
  onSendMessage,
  onDeleteMessage,
  onReactMessage,
  onPinMessage,
  onTypingChange,
  onPickImage,
  onCreateRoom,
  onRefreshRoom,
  onSendBuzz,
  onOpenDigitalCity,
  onOpenLightbox,
  onRequireAuth,
}: StudyChatRoomProps) {
  const [mobileShowChat, setMobileShowChat] = useState(true);
  const [roomSearch, setRoomSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState<'all' | 'group' | 'channel'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomType, setNewRoomType] = useState<'group' | 'channel'>('group');
  const [newRoomSubject, setNewRoomSubject] = useState('الثانية باكالوريا');
  const [creating, setCreating] = useState(false);

  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearch, setMsgSearch] = useState('');
  const [showOnlineList, setShowOnlineList] = useState(false);

  const [draft, setDraft] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState('');
  const [replyTo, setReplyTo] = useState<ChatReplyRef | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeReactMenuId, setActiveReactMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const activeConv = conversations.find((c) => c.id === selectedRoomId);
  const isReadOnlyChannel = activeConv?.type === 'channel' && !isStaff;

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return conversations.filter((c) => {
      if (roomFilter === 'channel' && c.type !== 'channel') return false;
      if (roomFilter === 'group' && c.type === 'channel') return false;
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.subject || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, roomSearch, roomFilter]);

  const pinnedMessage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.isPinned) return messages[i];
    }
    return null;
  }, [messages]);

  const visibleMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        String(m.text || '').toLowerCase().includes(q) ||
        String(m.senderName || '').toLowerCase().includes(q)
    );
  }, [messages, msgSearch]);

  const scrollToBottom = (smooth = true) => {
    const el = scrollBoxRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };

  const scrollToMessage = (id: string) => {
    const target = document.getElementById(`chat-msg-${id}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('ring-2', 'ring-amber-400');
      window.setTimeout(() => target.classList.remove('ring-2', 'ring-amber-400'), 1400);
    }
  };

  useEffect(() => {
    if (!showScrollBottom) {
      scrollToBottom(false);
    }
  }, [messages.length, selectedRoomId]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(120, Math.max(40, el.scrollHeight))}px`;
  }, [draft]);

  const handleScroll = () => {
    const el = scrollBoxRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distance > 120);
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onTypingChange(val.trim().length > 0);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      onTypingChange(false);
    }, 1800);
  };

  const submitMessage = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const text = draft.trim();
    if (!text && !imageUrl && !selectedFileId) return;
    const attached = userFiles.find((f) => f.id === selectedFileId);
    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const payload = {
      id: msgId,
      text,
      imageUrl: imageUrl || undefined,
      attachmentFileId: attached?.id || undefined,
      attachmentTitle: attached?.title || undefined,
      replyTo: replyTo || undefined,
    };

    // Reset composer immediately (optimistic UX)
    setDraft('');
    setImageUrl('');
    setSelectedFileId('');
    setReplyTo(null);
    setShowEmojiPicker(false);
    onTypingChange(false);

    await onSendMessage(payload);
    window.setTimeout(() => scrollToBottom(true), 40);
  };

  const handleCreateRoomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!newRoomName.trim() || creating) return;
    setCreating(true);
    try {
      await onCreateRoom(newRoomName.trim(), isStaff ? newRoomType : 'group', newRoomSubject);
      setNewRoomName('');
      setShowCreateForm(false);
      setMobileShowChat(true);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyText = (id: string, text?: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex h-full min-h-[540px] w-full overflow-hidden bg-[#F5F5F2] dark:bg-[#090B0E]">
      {/* ROOMS SIDEBAR */}
      <aside
        className={`${
          mobileShowChat ? 'hidden md:flex' : 'flex'
        } w-full md:w-[300px] lg:w-[320px] shrink-0 flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528]`}
      >
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-extrabold text-[#11151B] dark:text-white truncate">
                غرف المذاكرة ({conversations.length})
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                  wsConnected
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-[#5EEAD4]'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-sky-500'}`} />
                {wsConnected ? 'مباشر' : 'مزامنة'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-manara-accent text-white hover:opacity-95 shrink-0"
              title="إنشاء غرفة مذاكرة جديدة"
              aria-label="إنشاء غرفة مذاكرة جديدة"
            >
              {showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={roomSearch}
              onChange={(e) => setRoomSearch(e.target.value)}
              placeholder="ابحث عن غرفة أو مادة..."
              className="w-full rounded-xl bg-[#F5F5F2] dark:bg-[#090B0E] border border-slate-200 dark:border-slate-700 pr-8 pl-3 py-1.5 text-xs outline-none focus:border-[#0F766E]"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F5F5F2] dark:bg-[#090B0E] p-1 text-[11px] font-bold">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'group', label: 'مجموعات' },
              { id: 'channel', label: 'قنوات' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRoomFilter(f.id as any)}
                className={`rounded-lg py-1 transition-colors ${
                  roomFilter === f.id
                    ? 'bg-white dark:bg-[#13223D] text-[#11151B] dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Inline Create Room Panel */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateRoomSubmit}
            className="p-3 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081224] space-y-2"
          >
            <div className="text-[11px] font-extrabold text-[#11151B] dark:text-[#5EEAD4]">
              إنشاء غرفة مذاكرة جديدة
            </div>
            <input
              dir="auto"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="اسم الغرفة (مثلاً: مراجعة التفاضل)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-3 py-2 text-xs outline-none focus:border-[#0F766E] bidi-safe"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={newRoomSubject}
                onChange={(e) => setNewRoomSubject(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-2 py-1.5 text-[11px]"
              >
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select
                value={newRoomType}
                onChange={(e) => setNewRoomType(e.target.value as 'group' | 'channel')}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1528] px-2 py-1.5 text-[11px]"
              >
                <option value="group">مجموعة طلابية</option>
                {isStaff && <option value="channel">قناة إعلانات</option>}
              </select>
            </div>
            <button
              type="submit"
              disabled={creating || !newRoomName.trim()}
              className="w-full rounded-xl bg-manara-accent py-2 text-xs font-extrabold text-white disabled:opacity-50"
            >
              {creating ? 'جاري الإنشاء...' : 'إنشاء والدخول'}
            </button>
          </form>
        )}

        {/* Rooms List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredRooms.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              لا توجد غرف مطابقة للبحث.
            </div>
          ) : (
            filteredRooms.map((c) => {
              const list = roomMessagesMap[c.id] || [];
              const last = list[list.length - 1];
              const active = c.id === selectedRoomId;
              const isChannel = c.type === 'channel';
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectRoom(c.id);
                    setMobileShowChat(true);
                    setMsgSearch('');
                    setMsgSearchOpen(false);
                    setReplyTo(null);
                  }}
                  className={`w-full rounded-2xl p-2.5 text-right flex items-center gap-2.5 transition-colors ${
                    active
                      ? 'bg-[#EAF2FF] dark:bg-[#142747] text-[#11151B] dark:text-white ring-1 ring-blue-500/40'
                      : 'hover:bg-slate-100 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? 'bg-manara-accent text-white'
                        : isChannel
                          ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {isChannel ? <Megaphone className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span dir="auto" className="truncate text-xs sm:text-[13px] font-extrabold bidi-safe">
                        {c.name}
                      </span>
                      {last?.createdAt && (
                        <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                          {formatClock(last.createdAt)}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span dir="auto" className="truncate bidi-safe">
                        {last
                          ? last.text
                            ? `${last.senderName}: ${last.text}`
                            : `${last.senderName}: مرفق`
                          : c.subject || (isChannel ? 'قناة رسمية' : 'غرفة نقاش دراسي')}
                      </span>
                      {list.length > 0 && (
                        <span className="tabular-nums rounded-full bg-slate-200/80 dark:bg-white/10 px-1.5 py-0.2 text-[10px] font-bold shrink-0">
                          {list.length}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* ACTIVE CHAT CANVAS */}
      <section
        className={`${
          mobileShowChat ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 flex-col bg-[#F5F5F2] dark:bg-[#090B0E] relative`}
      >
        {/* Chat Top Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528] px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileShowChat(false)}
              className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
              aria-label="العودة لقائمة الغرف"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#0F1319] to-[#0F766E] text-white shrink-0">
              {activeConv?.type === 'channel' ? <Megaphone className="h-4 w-4" /> : <Users className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div dir="auto" className="truncate text-sm font-extrabold text-[#11151B] dark:text-white bidi-safe">
                {activeConv?.name || 'غرفة المذاكرة العامة'}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>{activeConv?.subject || 'الثانية باكالوريا'}</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setShowOnlineList((v) => !v)}
                  className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 hover:underline tabular-nums"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>{Math.max(1, onlineUsers.length)} متصل الآن</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMsgSearchOpen((v) => !v);
                if (msgSearchOpen) setMsgSearch('');
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border text-xs transition-colors ${
                msgSearchOpen
                  ? 'border-[#0F766E] bg-blue-50 text-[#0F766E] dark:bg-sky-500/15 dark:text-[#5EEAD4]'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
              title="البحث داخل الرسائل"
              aria-label="البحث داخل الرسائل"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onRefreshRoom}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              title="تحديث الرسائل"
              aria-label="تحديث الرسائل"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onSendBuzz}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-500/15 px-3 h-9 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25"
            >
              <Zap className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">تفاعل سريع</span>
            </button>
          </div>
        </div>

        {/* In-Room Message Search Bar */}
        {msgSearchOpen && (
          <div className="shrink-0 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1A30] px-4 py-2">
            <Search className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={msgSearch}
              onChange={(e) => setMsgSearch(e.target.value)}
              placeholder="ابحث داخل رسائل هذه الغرفة..."
              className="flex-1 bg-transparent text-xs outline-none"
            />
            <span className="text-[11px] tabular-nums text-slate-400">{visibleMessages.length} نتيجة</span>
            <button type="button" onClick={() => { setMsgSearch(''); setMsgSearchOpen(false); }} className="p-1 text-slate-400 hover:text-slate-700">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Expandable Online Users Strip */}
        {showOnlineList && (
          <div className="shrink-0 flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081224] px-4 py-2 text-[11px]">
            <span className="font-bold text-slate-500 dark:text-slate-400 ml-1">المتواجدون الآن:</span>
            {onlineUsers.length === 0 ? (
              <span className="font-bold text-emerald-600 dark:text-emerald-400">{user?.displayName || 'أنت'}</span>
            ) : (
              onlineUsers.map((ou) => (
                <button
                  key={ou.uid}
                  type="button"
                  onClick={() => onOpenDigitalCity(ou.aiId || ou.uid)}
                  className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-[#0E1C36] border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 font-semibold hover:border-[#0F766E]"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span dir="auto" className="bidi-safe">{ou.displayName}</span>
                </button>
              ))
            )}
          </div>
        )}

        {/* Pinned Message Banner */}
        {pinnedMessage && (
          <button
            type="button"
            onClick={() => scrollToMessage(pinnedMessage.id)}
            className="shrink-0 flex items-center justify-between gap-3 border-b border-amber-300/60 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/35 px-4 py-2 text-right text-xs hover:bg-amber-100/70 dark:hover:bg-amber-950/55 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="min-w-0 truncate">
                <span className="font-extrabold text-amber-900 dark:text-amber-200 ml-1">رسالة مثبّتة:</span>
                <span dir="auto" className="text-amber-800 dark:text-amber-100/90 bidi-safe">
                  {pinnedMessage.text || 'صورة أو مرفق دراسي'}
                </span>
              </div>
            </div>
            <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 shrink-0">عرض</span>
          </button>
        )}

        {/* MESSAGES FEED */}
        <div
          ref={scrollBoxRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-2.5"
        >
          {visibleMessages.length === 0 ? (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center space-y-2 text-slate-500 dark:text-slate-400">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800">
                <MessageSquare className="h-7 w-7 text-blue-500/70" />
              </div>
              <div className="text-sm font-extrabold text-[#11151B] dark:text-white">
                {msgSearch ? 'لا توجد رسائل تطابق بحثك' : 'ابدأ النقاش الآن في الغرفة'}
              </div>
              <p className="text-xs max-w-sm">
                اطرح سؤالك العلمي، شارك صورة لمسألة، أو أرفق ملف مراجعة مع زملائك بشكل فوري.
              </p>
            </div>
          ) : (
            visibleMessages.map((m, idx) => {
              const prev = visibleMessages[idx - 1];
              const dateStr = formatDateHeading(m.createdAt);
              const prevDateStr = prev ? formatDateHeading(prev.createdAt) : '';
              const showDateDivider = dateStr && dateStr !== prevDateStr;
              const mine = Boolean(user && m.senderUid === user.uid);
              const isGrouped =
                !showDateDivider &&
                prev &&
                prev.senderUid === m.senderUid &&
                new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 3 * 60 * 1000;
              const canDelete = Boolean(user && (mine || isStaff));
              const safeImg = sanitizeMediaSrc(m.imageUrl);
              const isSenderStaff = Boolean(m.senderTier && m.senderTier >= 1 && m.senderTier <= 10);
              const reactionEntries = Object.entries(m.reactions || {}).filter(
                ([, uids]) => Array.isArray(uids) && uids.length > 0
              );

              return (
                <React.Fragment key={m.id}>
                  {showDateDivider && (
                    <div className="flex items-center justify-center py-2">
                      <span className="rounded-full bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 px-3 py-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {dateStr}
                      </span>
                    </div>
                  )}

                  <div
                    id={`chat-msg-${m.id}`}
                    className={`group flex items-end gap-2 transition-shadow rounded-2xl ${
                      mine ? 'flex-row' : 'flex-row-reverse'
                    } ${isGrouped ? 'mt-0.5' : 'mt-2'}`}
                  >
                    {/* Avatar (shown for first message in a consecutive group) */}
                    {!isGrouped ? (
                      <button
                        type="button"
                        onClick={() => onOpenDigitalCity(m.senderAiId || m.senderUid)}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold shadow-xs ${
                          mine
                            ? 'bg-gradient-to-br from-[#0F766E] to-[#0D655E] text-white'
                            : isSenderStaff
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white'
                        }`}
                        title={m.senderName}
                      >
                        {Array.from(String(m.senderName || 'م'))[0] || 'م'}
                      </button>
                    ) : (
                      <div className="w-8 shrink-0" />
                    )}

                    {/* Message Bubble + Hover Actions */}
                    <div className={`max-w-[82%] sm:max-w-[70%] flex flex-col ${mine ? 'items-start' : 'items-end'}`}>
                      <div className="relative">
                        {/* Quick Action Bar */}
                        <div
                          className={`absolute -top-7 ${
                            mine ? 'left-0' : 'right-0'
                          } z-20 hidden group-hover:flex focus-within:flex items-center gap-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] p-0.5 shadow-md`}
                        >
                          <button
                            type="button"
                            onClick={() => setActiveReactMenuId(activeReactMenuId === m.id ? null : m.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                            title="تفاعل"
                          >
                            <Smile className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplyTo({
                                id: m.id,
                                senderName: m.senderName,
                                text: m.text || (m.imageUrl ? 'صورة' : 'مرفق'),
                              });
                              textareaRef.current?.focus();
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                            title="رد على الرسالة"
                          >
                            <Reply className="h-3.5 w-3.5" />
                          </button>
                          {m.text && (
                            <button
                              type="button"
                              onClick={() => handleCopyText(m.id, m.text)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                              title="نسخ"
                            >
                              {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                            </button>
                          )}
                          {isStaff && (
                            <button
                              type="button"
                              onClick={() => onPinMessage(m.id)}
                              className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 ${
                                m.isPinned ? 'text-amber-500' : 'text-slate-500'
                              }`}
                              title={m.isPinned ? 'إلغاء التثبيت' : 'تثبيت الرسالة'}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            confirmDeleteId === m.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteMessage(m.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-[10px] font-bold text-white"
                              >
                                تأكيد
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(m.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                                title="حذف الرسالة"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )
                          )}
                        </div>

                        {/* Quick Reaction Popover */}
                        {activeReactMenuId === m.id && (
                          <div
                            className={`absolute -top-11 ${
                              mine ? 'left-0' : 'right-0'
                            } z-30 flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] px-2 py-1 shadow-lg`}
                          >
                            {QUICK_REACTIONS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => {
                                  onReactMessage(m.id, em);
                                  setActiveReactMenuId(null);
                                }}
                                className="text-base hover:scale-125 transition-transform px-0.5"
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-sm shadow-xs border ${
                            mine
                              ? 'bg-gradient-to-l from-[#0D655E] to-[#0F766E] text-white border-transparent rounded-br-md'
                              : 'bg-white dark:bg-[#0E1B33] text-[#11151B] dark:text-slate-100 border-slate-200/80 dark:border-slate-800 rounded-bl-md'
                          } ${m.pending ? 'opacity-75' : ''}`}
                        >
                          {!isGrouped && (
                            <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() => onOpenDigitalCity(m.senderAiId || m.senderUid)}
                                dir="auto"
                                className={`font-extrabold hover:underline bidi-safe ${
                                  mine ? 'text-sky-100' : 'text-[#11151B] dark:text-[#5EEAD4]'
                                }`}
                              >
                                {m.senderName}
                              </button>
                              {isSenderStaff && (
                                <span
                                  className={`rounded px-1.5 py-0.2 text-[10px] font-bold ${
                                    mine
                                      ? 'bg-amber-300/25 text-amber-200'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                  }`}
                                >
                                  {m.senderRoleName || 'الإدارة'}
                                </span>
                              )}
                              {m.isPinned && <Pin className={`h-3 w-3 ${mine ? 'text-amber-200' : 'text-amber-500'}`} />}
                            </div>
                          )}

                          {/* Quoted Reply Block */}
                          {m.replyTo && (
                            <button
                              type="button"
                              onClick={() => scrollToMessage(m.replyTo!.id)}
                              className={`mb-2 block w-full rounded-xl border-r-2 px-2.5 py-1.5 text-right text-[11px] ${
                                mine
                                  ? 'border-amber-300 bg-white/12 text-sky-100'
                                  : 'border-[#0F766E] bg-[#F5F5F2] dark:bg-[#081326] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <div className="font-bold">{m.replyTo.senderName}</div>
                              <div dir="auto" className="truncate opacity-85 bidi-safe">{m.replyTo.text}</div>
                            </button>
                          )}

                          {m.text && (
                            <p dir="auto" className="whitespace-pre-wrap break-words leading-relaxed bidi-safe">
                              {m.text}
                            </p>
                          )}

                          {safeImg && (
                            <button
                              type="button"
                              onClick={() => onOpenLightbox(safeImg)}
                              className="mt-2 block overflow-hidden rounded-xl border border-black/10"
                            >
                              <img
                                src={safeImg}
                                alt="صورة مرفقة"
                                referrerPolicy="no-referrer"
                                className="max-h-56 w-auto object-contain bg-black/10"
                              />
                            </button>
                          )}

                          {m.attachmentTitle && m.attachmentFileId && (
                            <a
                              href={`/api/files/${encodeURIComponent(String(m.attachmentFileId))}/content`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`mt-2 flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold underline ${
                                mine ? 'bg-white/15 text-white' : 'bg-[#EAF2FF] dark:bg-sky-500/15 text-[#0A534D] dark:text-[#5EEAD4]'
                              }`}
                            >
                              <Paperclip className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{m.attachmentTitle}</span>
                            </a>
                          )}

                          <div
                            className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${
                              mine ? 'text-sky-100/80' : 'text-slate-400'
                            }`}
                          >
                            <span>{formatClock(m.createdAt)}</span>
                            {mine && <span>{m.pending ? '···' : '✓✓'}</span>}
                          </div>
                        </div>
                      </div>

                      {/* Reaction Pills */}
                      {reactionEntries.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1 px-1">
                          {reactionEntries.map(([emoji, uids]) => {
                            const reacted = Boolean(user && uids.includes(user.uid));
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => onReactMessage(m.id, emoji)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums transition-colors ${
                                  reacted
                                    ? 'border-[#0F766E]/60 bg-blue-50 text-[#0A534D] dark:bg-sky-500/20 dark:text-sky-200'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] text-slate-600 dark:text-slate-300 hover:border-blue-400'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span>{uids.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Scroll to Bottom Floating Button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="absolute bottom-28 left-5 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-manara-accent text-white shadow-lg hover:scale-105 transition-transform"
            aria-label="النزول لآخر رسالة"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        {/* Typing Indicator */}
        {typingUsers.length > 0 && (
          <div className="shrink-0 px-4 py-1 text-[11px] font-semibold text-[#0F766E] dark:text-[#14B8A6]">
            {typingUsers.slice(0, 2).join('، ')} {typingUsers.length > 1 ? 'يكتبون الآن...' : 'يكتب الآن...'}
          </div>
        )}

        {/* COMPOSER */}
        {isReadOnlyChannel ? (
          <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528] px-4 py-3 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
            هذه قناة إعلانات رسمية للقراءة فقط — اختر غرفة نقاش طلابية للمشاركة.
          </div>
        ) : (
          <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1528] p-3 space-y-2 relative">
            {/* Reply Preview Strip */}
            {replyTo && (
              <div className="flex items-center justify-between gap-2 rounded-xl border-r-2 border-[#0F766E] bg-[#F5F5F2] dark:bg-[#081326] px-3 py-1.5 text-xs">
                <div className="min-w-0 truncate">
                  <span className="font-extrabold text-[#0F766E] dark:text-[#14B8A6] ml-1">رد على {replyTo.senderName}:</span>
                  <span dir="auto" className="text-slate-600 dark:text-slate-300 bidi-safe">{replyTo.text}</span>
                </div>
                <button type="button" onClick={() => setReplyTo(null)} className="p-0.5 text-slate-400 hover:text-rose-500">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Image Preview */}
            {imageUrl && (
              <div className="relative inline-block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <img src={imageUrl} alt="معاينة الصورة" className="max-h-24 w-auto object-cover" />
                <button
                  type="button"
                  onClick={() => setImageUrl('')}
                  className="absolute top-1 left-1 rounded-full bg-black/70 p-1 text-white"
                  aria-label="إزالة الصورة"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Quick Study Templates */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {STUDY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    handleDraftChange(`${draft}${draft ? ' ' : ''}${tpl.prefix}`);
                    textareaRef.current?.focus();
                  }}
                  className="rounded-lg bg-[#F5F5F2] dark:bg-[#081326] hover:bg-[#EAF2FF] dark:hover:bg-sky-500/15 border border-slate-200/80 dark:border-slate-700/70 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 transition-colors"
                >
                  + {tpl.label}
                </button>
              ))}
            </div>

            {/* Emoji Picker Popover */}
            {showEmojiPicker && (
              <div className="absolute bottom-20 right-3 z-30 flex flex-wrap gap-1.5 max-w-[260px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] p-2.5 shadow-xl">
                {EMOJI_PALETTE.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      handleDraftChange(`${draft}${em}`);
                      setShowEmojiPicker(false);
                      textareaRef.current?.focus();
                    }}
                    className="h-8 w-8 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-lg flex items-center justify-center"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <div className="flex items-center gap-1 shrink-0 pb-1">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0F766E]"
                  title="رموز تعبيرية"
                  aria-label="رموز تعبيرية"
                >
                  <Smile className="h-4 w-4" />
                </button>

                <label
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0F766E]"
                  title={uploadingImg ? 'جاري تجهيز الصورة...' : 'إرفاق صورة'}
                >
                  <ImageIcon className={`h-4 w-4 ${uploadingImg ? 'animate-pulse text-blue-500' : ''}`} />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      setUploadingImg(true);
                      const url = await onPickImage(f);
                      if (url) setImageUrl(url);
                      setUploadingImg(false);
                    }}
                  />
                </label>

                {userFiles.length > 0 && (
                  <select
                    value={selectedFileId}
                    onChange={(e) => setSelectedFileId(e.target.value)}
                    className="hidden sm:block max-w-[125px] h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F5F5F2] dark:bg-[#081326] px-2 text-[11px]"
                    title="إرفاق ملف من مكتبتك"
                  >
                    <option value="">إرفاق ملف...</option>
                    {userFiles.map((f) => (
                      <option key={f.id} value={f.id}>{f.title}</option>
                    ))}
                  </select>
                )}
              </div>

              <textarea
                ref={textareaRef}
                dir="auto"
                rows={1}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitMessage();
                  }
                }}
                placeholder={user ? 'اكتب رسالتك... (Enter للإرسال، Shift+Enter لسطر جديد)' : 'سجل الدخول للمشاركة في الغرفة...'}
                className="flex-1 min-w-0 resize-none rounded-2xl border border-slate-200 dark:border-slate-700 bg-[#F5F5F2] dark:bg-[#090B0E] px-3.5 py-2 text-sm leading-relaxed outline-none focus:border-[#0F766E] bidi-safe"
              />

              <button
                type="button"
                disabled={!draft.trim() && !imageUrl && !selectedFileId}
                onClick={submitMessage}
                className="flex h-10 items-center justify-center gap-1.5 rounded-2xl bg-manara-accent px-4 text-xs font-extrabold text-white disabled:opacity-45 shrink-0 transition-transform active:scale-95"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">إرسال</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
