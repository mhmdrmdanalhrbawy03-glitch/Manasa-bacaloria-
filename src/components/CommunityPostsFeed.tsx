import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Pin,
  Search,
  Send,
  Trash2,
  TrendingUp,
  X,
  ZoomIn,
} from 'lucide-react';
import { sanitizeMediaSrc } from '../lib/urlSafety';
import type { UserProfile } from '../types';

export interface PostCommentItem {
  id: string;
  authorUid?: string;
  authorName: string;
  text: string;
  createdAt?: string;
}

export interface CommunityPostItem {
  id: string;
  authorUid: string;
  authorName: string;
  authorAiId?: string;
  authorAvatarUrl?: string;
  authorTier?: number;
  authorRoleName?: string;
  category?: string;
  content: string;
  imageUrl?: string;
  likes?: string[];
  comments?: PostCommentItem[];
  isPinned?: boolean;
  createdAt: string;
}

interface CommunityPostsFeedProps {
  user: UserProfile | null;
  isStaff: boolean;
  posts: CommunityPostItem[];
  postText: string;
  onPostTextChange: (value: string) => void;
  postCategory: string;
  onPostCategoryChange: (value: string) => void;
  postImageUrl: string;
  onClearPostImage: () => void;
  uploadingPostImg: boolean;
  publishingPost: boolean;
  onPickPostImage: (file?: File | null) => void;
  onPublishPost: () => void;
  onToggleLike: (postId: string) => void;
  onTogglePin: (postId: string) => void;
  onDeletePost: (postId: string) => void;
  commentMap: Record<string, string>;
  onCommentInputChange: (postId: string, value: string) => void;
  onAddComment: (postId: string) => void;
  onOpenDigitalCity: (identifier: string) => void;
  onOpenLightbox: (url: string) => void;
  onRequireAuth: () => void;
}

const CATEGORIES = ['الكل', 'نقاش عام', 'استفسار درس', 'ملخصات وفوائد', 'إعلانات الإدارة', 'المحفوظة'] as const;
const COMPOSE_CATEGORIES = ['نقاش عام', 'استفسار درس', 'ملخصات وفوائد'] as const;
const QUICK_TEMPLATES = [
  { label: 'سؤال درس', text: 'لدي استفسار حول درس: ' },
  { label: 'ملخص مهم', text: 'ملخص سريع ومفيد في مادة: ' },
  { label: 'نصيحة امتحان', text: 'نصيحة مهمة للتحضير للامتحان: ' },
];

const BOOKMARKS_KEY = 'manara_saved_post_ids_v1';

function readSavedPostIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    return [];
  }
}

function formatRelativeArabic(iso: string): string {
  try {
    const ts = new Date(iso).getTime();
    if (!Number.isFinite(ts)) return '';
    const diffSec = Math.floor((Date.now() - ts) / 1000);
    if (diffSec < 60) return 'الآن';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `منذ ${diffMin} د`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `منذ ${diffHr} س`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay === 1) return 'أمس';
    if (diffDay < 7) return `منذ ${diffDay} أيام`;
    return new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

export default function CommunityPostsFeed({
  user,
  isStaff,
  posts,
  postText,
  onPostTextChange,
  postCategory,
  onPostCategoryChange,
  postImageUrl,
  onClearPostImage,
  uploadingPostImg,
  publishingPost,
  onPickPostImage,
  onPublishPost,
  onToggleLike,
  onTogglePin,
  onDeletePost,
  commentMap,
  onCommentInputChange,
  onAddComment,
  onOpenDigitalCity,
  onOpenLightbox,
  onRequireAuth,
}: CommunityPostsFeedProps) {
  const [filterCategory, setFilterCategory] = useState<string>('الكل');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'latest' | 'popular' | 'pinned'>('latest');
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [expandedPosts, setExpandedPosts] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>(() => readSavedPostIds());

  const toggleSavePost = (postId: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(postId) ? prev.filter((id) => id !== postId) : [postId, ...prev];
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next.slice(0, 200)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleCopyPost = async (post: CommunityPostItem) => {
    try {
      await navigator.clipboard.writeText(post.content || '');
      setCopiedId(post.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === post.id ? null : cur));
      }, 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const scrollToPost = (postId: string) => {
    setFilterCategory('الكل');
    setSearchQuery('');
    window.setTimeout(() => {
      const el = document.getElementById(`manara-post-${postId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedId(postId);
        window.setTimeout(() => setHighlightedId((cur) => (cur === postId ? null : cur)), 1800);
      }
    }, 60);
  };

  const stats = useMemo(() => {
    let totalLikes = 0;
    let totalComments = 0;
    for (const p of posts) {
      totalLikes += p.likes?.length || 0;
      totalComments += p.comments?.length || 0;
    }
    return {
      totalPosts: posts.length,
      totalInteractions: totalLikes + totalComments,
      savedCount: savedIds.filter((id) => posts.some((p) => p.id === id)).length,
    };
  }, [posts, savedIds]);

  const pinnedPosts = useMemo(() => posts.filter((p) => p.isPinned).slice(0, 3), [posts]);

  const topPosts = useMemo(
    () =>
      [...posts]
        .filter((p) => (p.likes?.length || 0) > 0 || (p.comments?.length || 0) > 0)
        .sort(
          (a, b) =>
            (b.likes?.length || 0) * 2 +
            (b.comments?.length || 0) -
            ((a.likes?.length || 0) * 2 + (a.comments?.length || 0))
        )
        .slice(0, 4),
    [posts]
  );

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = posts.filter((p) => {
      if (filterCategory === 'المحفوظة') {
        if (!savedIds.includes(p.id)) return false;
      } else if (filterCategory !== 'الكل') {
        if ((p.category || 'نقاش عام') !== filterCategory) return false;
      }
      if (q) {
        const hay = `${p.content || ''} ${p.authorName || ''} ${p.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'pinned') {
        if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
      } else if (sortBy === 'popular') {
        const scoreA = (a.likes?.length || 0) * 2 + (a.comments?.length || 0);
        const scoreB = (b.likes?.length || 0) * 2 + (b.comments?.length || 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
      } else {
        if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [posts, filterCategory, searchQuery, sortBy, savedIds]);

  const userInitial = Array.from(String(user?.displayName || 'ط'))[0] || 'ط';
  const userAvatar = sanitizeMediaSrc(user?.avatarUrl);

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* MAIN FEED COLUMN */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Interactive Composer */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0D1628] space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--manara-accent)] text-sm font-extrabold text-white">
                {userAvatar ? (
                  <img
                    src={userAvatar}
                    alt={user?.displayName || 'مستخدم'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  userInitial
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2.5">
                <textarea
                  dir="auto"
                  value={postText}
                  onFocus={() => {
                    if (!user) onRequireAuth();
                    else setComposerExpanded(true);
                  }}
                  onChange={(e) => onPostTextChange(e.target.value)}
                  rows={composerExpanded || postText || postImageUrl ? 3 : 2}
                  maxLength={2500}
                  placeholder={
                    user
                      ? 'شارك ملخصاً، سؤالاً في درس، أو فائدة مع زملائك...'
                      : 'سجّل الدخول لنشر مشاركتك والتفاعل في ساحة المنشورات...'
                  }
                  className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[var(--manara-accent)] focus:bg-white focus:outline-none dark:border-slate-700/80 dark:bg-[#08101F] dark:text-slate-100 dark:focus:bg-[#08101F] bidi-safe"
                />

                {/* Quick Academic Templates */}
                {(composerExpanded || postText) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => {
                          onPostTextChange(postText ? `${postText}\n${tpl.text}` : tpl.text);
                          setComposerExpanded(true);
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600 transition hover:border-[var(--manara-accent)] hover:text-[var(--manara-accent)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        + {tpl.label}
                      </button>
                    ))}
                  </div>
                )}

                {postImageUrl && (
                  <div className="relative inline-block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                    <img
                      src={postImageUrl}
                      alt="معاينة الصورة"
                      className="max-h-56 w-auto object-cover"
                    />
                    <button
                      type="button"
                      onClick={onClearPostImage}
                      className="absolute top-2 left-2 flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-white hover:bg-black"
                      aria-label="إزالة الصورة"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Category Buttons + Actions Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center gap-1">
                {[...COMPOSE_CATEGORIES, ...(isStaff ? ['إعلانات الإدارة'] : [])].map((cat) => {
                  const selected = postCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onPostCategoryChange(cat)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition whitespace-nowrap ${
                        selected
                          ? 'bg-[var(--manara-accent)] text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {postText.length > 0 && (
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {postText.length}/2500
                  </span>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-[var(--manara-accent)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>{uploadingPostImg ? 'جاري التجهيز...' : 'صورة'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      onPickPostImage(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={onPublishPost}
                  disabled={publishingPost || (!postText.trim() && !postImageUrl)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--manara-accent)] px-4 py-2 text-xs font-extrabold text-white transition hover:opacity-95 disabled:opacity-45 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{publishingPost ? 'جاري النشر...' : 'نشر'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Search + Sort + Filter Controls */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  dir="auto"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في المنشورات أو أسماء الأعضاء..."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-9 pl-8 text-xs font-medium text-slate-900 focus:border-[var(--manara-accent)] focus:outline-none dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-100"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label="مسح البحث"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-[#0D1628]">
                {(
                  [
                    { id: 'latest', label: 'الأحدث' },
                    { id: 'popular', label: 'الأكثر تفاعلاً' },
                    { id: 'pinned', label: 'المثبّتة' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSortBy(opt.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap transition ${
                      sortBy === opt.id
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200/80 dark:border-slate-800">
              {CATEGORIES.map((cat) => {
                const active = filterCategory === cat;
                const count =
                  cat === 'المحفوظة'
                    ? stats.savedCount
                    : cat === 'الكل'
                      ? posts.length
                      : posts.filter((p) => (p.category || 'نقاش عام') === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilterCategory(cat)}
                    className={`relative px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                      active
                        ? 'text-[var(--manara-accent)] dark:text-[#14B8A6]'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{cat}</span>
                    <span className="mr-1.5 text-[11px] opacity-65 tabular-nums">{count}</span>
                    {active && (
                      <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[var(--manara-accent)] dark:bg-sky-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Feed Stream */}
          {visiblePosts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white py-14 px-6 text-center space-y-3 dark:border-slate-800 dark:bg-[#0D1628]">
              <MessageCircle className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
              <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                {filterCategory === 'المحفوظة'
                  ? 'لا توجد منشورات محفوظة بعد'
                  : 'لا توجد منشورات مطابقة للعرض'}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {searchQuery || filterCategory !== 'الكل'
                  ? 'جرّب تغيير التصنيف أو مسح البحث لعرض جميع المنشورات.'
                  : 'كن أول من يبدأ النقاش بمشاركة فائدة أو سؤال علمي لزملائك.'}
              </p>
              {(searchQuery || filterCategory !== 'الكل') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFilterCategory('الكل');
                  }}
                  className="inline-flex items-center rounded-xl bg-[var(--manara-accent)] px-4 py-2 text-xs font-bold text-white"
                >
                  عرض جميع المنشورات
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visiblePosts.map((post) => {
                const liked = Boolean(user && post.likes?.includes(user.uid));
                const saved = savedIds.includes(post.id);
                const canDelete = Boolean(user && (post.authorUid === user.uid || isStaff));
                const safeImg = sanitizeMediaSrc(post.imageUrl);
                const safeAvatar = sanitizeMediaSrc(post.authorAvatarUrl);
                const isStaffPost = Boolean(post.authorTier && post.authorTier >= 1 && post.authorTier <= 10);
                const commentsList = post.comments || [];
                const commentsOpen = Boolean(expandedComments[post.id]) || commentsList.length <= 2;
                const isLong = (post.content || '').length > 360;
                const showFullText = Boolean(expandedPosts[post.id]);
                const displayedContent =
                  isLong && !showFullText ? `${post.content.slice(0, 360)}...` : post.content;
                const isHighlighted = highlightedId === post.id;

                return (
                  <article
                    id={`manara-post-${post.id}`}
                    key={post.id}
                    className={`rounded-2xl border bg-white p-5 transition-colors dark:bg-[#0D1628] ${
                      isHighlighted
                        ? 'border-[var(--manara-accent)] ring-2 ring-[var(--manara-accent)]/25'
                        : 'border-slate-200/90 dark:border-slate-800'
                    }`}
                  >
                    {/* Author Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenDigitalCity(post.authorAiId || post.authorUid)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-sm font-extrabold text-slate-700 hover:ring-2 hover:ring-[var(--manara-accent)] dark:bg-slate-800 dark:text-slate-100"
                        >
                          {safeAvatar ? (
                            <img
                              src={safeAvatar}
                              alt={post.authorName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            Array.from(String(post.authorName || 'م'))[0] || 'م'
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDigitalCity(post.authorAiId || post.authorUid)}
                              dir="auto"
                              className="text-sm font-extrabold text-slate-900 hover:underline dark:text-white bidi-safe"
                            >
                              {post.authorName}
                            </button>
                            {isStaffPost && (
                              <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                                · {post.authorRoleName || 'الإدارة'}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <span>{post.category || 'نقاش عام'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{formatRelativeArabic(post.createdAt)}</span>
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

                      {/* Staff & Author Controls */}
                      {(isStaff || canDelete) && (
                        <div className="flex items-center gap-1 shrink-0">
                          {isStaff && (
                            <button
                              type="button"
                              onClick={() => onTogglePin(post.id)}
                              title={post.isPinned ? 'إلغاء التثبيت' : 'تثبيت المنشور'}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                                post.isPinned
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                              }`}
                            >
                              <Pin className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            confirmDeleteId === post.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(null);
                                    onDeletePost(post.id);
                                  }}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg px-2 py-1 text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(post.id)}
                                title="حذف المنشور"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>

                    {/* Content */}
                    {displayedContent && (
                      <div className="mt-3.5 space-y-1.5">
                        <p
                          dir="auto"
                          className="whitespace-pre-wrap text-[15px] leading-7 text-slate-800 dark:text-slate-100 bidi-safe"
                        >
                          {displayedContent}
                        </p>
                        {isLong && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPosts((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                            }
                            className="text-xs font-bold text-[var(--manara-accent)] hover:underline dark:text-[#14B8A6]"
                          >
                            {showFullText ? 'عرض أقل' : 'قراءة المنشور كاملاً'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Attachment Image */}
                    {safeImg && (
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(safeImg)}
                        className="group relative mt-3.5 block w-full overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100 dark:border-slate-800 dark:bg-[#08101F]"
                      >
                        <img
                          src={safeImg}
                          alt="صورة مرفقة بالمنشور"
                          referrerPolicy="no-referrer"
                          className="mx-auto max-h-[420px] w-full object-contain"
                        />
                        <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-bold text-white opacity-0 transition group-hover:opacity-100">
                          <ZoomIn className="h-3.5 w-3.5" />
                          <span>معاينة كاملة</span>
                        </span>
                      </button>
                    )}

                    {/* Social Engagement Bar */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                      <div className="flex items-center gap-1 sm:gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleLike(post.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                            liked
                              ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{post.likes?.length || 0}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({
                              ...prev,
                              [post.id]: !commentsOpen,
                            }))
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span className="tabular-nums">{commentsList.length}</span>
                          <span className="hidden sm:inline">تعليق</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopyPost(post)}
                          title="نسخ نص المنشور"
                          className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          {copiedId === post.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                              <span className="hidden sm:inline text-emerald-600 dark:text-emerald-400">نُسخ</span>
                            </>
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleSavePost(post.id)}
                          title={saved ? 'إزالة من المحفوظات' : 'حفظ المنشور'}
                          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                            saved
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                          <span className="hidden sm:inline">{saved ? 'محفوظ' : 'حفظ'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Threaded Comments */}
                    <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800/80">
                      {commentsList.length > 2 && !expandedComments[post.id] && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [post.id]: true }))
                          }
                          className="text-xs font-bold text-slate-500 hover:text-[var(--manara-accent)] dark:text-slate-400"
                        >
                          عرض جميع التعليقات ({commentsList.length})
                        </button>
                      )}

                      {(commentsOpen ? commentsList : commentsList.slice(-2)).map((c) => (
                        <div key={c.id} className="flex items-start gap-2.5">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {Array.from(String(c.authorName || 'م'))[0] || 'م'}
                          </div>
                          <div className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed dark:bg-[#08101F]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span dir="auto" className="font-extrabold text-slate-900 dark:text-white bidi-safe">
                                {c.authorName}
                              </span>
                              {c.createdAt && (
                                <span className="text-[11px] text-slate-400 tabular-nums">
                                  · {formatRelativeArabic(c.createdAt)}
                                </span>
                              )}
                            </div>
                            <p dir="auto" className="mt-0.5 text-slate-700 dark:text-slate-300 bidi-safe">
                              {c.text}
                            </p>
                          </div>
                        </div>
                      ))}

                      <div className="flex items-center gap-2 pt-1">
                        <input
                          dir="auto"
                          value={commentMap[post.id] || ''}
                          onChange={(e) => onCommentInputChange(post.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              onAddComment(post.id);
                            }
                          }}
                          placeholder="اكتب تعليقاً أو إجابة..."
                          className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 focus:border-[var(--manara-accent)] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#08101F] dark:text-slate-100 bidi-safe"
                        />
                        <button
                          type="button"
                          onClick={() => onAddComment(post.id)}
                          disabled={!(commentMap[post.id] || '').trim()}
                          className="inline-flex h-9 items-center gap-1 rounded-xl bg-[var(--manara-accent)] px-3.5 text-xs font-bold text-white transition hover:opacity-95 disabled:opacity-40 whitespace-nowrap"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>رد</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* COMPANION INSIGHTS RAIL */}
        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-0">
          {/* Quick Community Numbers */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
            <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 mb-3">
              ملخص الساحة
            </h3>
            <div className="grid grid-cols-3 divide-x divide-x-reverse divide-slate-200/80 dark:divide-slate-800 text-center">
              <div className="px-2">
                <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.totalPosts}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">منشور</div>
              </div>
              <div className="px-2">
                <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {stats.totalInteractions}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">تفاعل</div>
              </div>
              <button
                type="button"
                onClick={() => setFilterCategory('المحفوظة')}
                className="px-2 transition hover:opacity-80"
              >
                <div className="text-lg font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
                  {stats.savedCount}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">محفوظ</div>
              </button>
            </div>
          </div>

          {/* Pinned Highlights */}
          {pinnedPosts.length > 0 && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2.5 dark:border-slate-800 dark:bg-[#0D1628]">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-400">
                <Pin className="h-3.5 w-3.5" />
                <span>منشورات مثبّتة</span>
              </div>
              <div className="space-y-2">
                {pinnedPosts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => scrollToPost(p.id)}
                    className="block w-full rounded-xl bg-slate-50 p-2.5 text-right transition hover:bg-slate-100 dark:bg-[#08101F] dark:hover:bg-slate-800/80"
                  >
                    <div className="line-clamp-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      {p.content}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {p.authorName} · {formatRelativeArabic(p.createdAt)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Most Engaged Posts */}
          {topPosts.length > 0 && (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2.5 dark:border-slate-800 dark:bg-[#0D1628]">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                <TrendingUp className="h-3.5 w-3.5 text-[var(--manara-accent)] dark:text-[#14B8A6]" />
                <span>الأكثر تفاعلاً</span>
              </div>
              <div className="space-y-2">
                {topPosts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => scrollToPost(p.id)}
                    className="block w-full rounded-xl bg-slate-50 p-2.5 text-right transition hover:bg-slate-100 dark:bg-[#08101F] dark:hover:bg-slate-800/80"
                  >
                    <div className="line-clamp-1 text-xs font-bold text-slate-800 dark:text-slate-100">
                      {p.content || 'منشور مصوّر'}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{p.likes?.length || 0} إعجاب</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.comments?.length || 0} تعليق</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
