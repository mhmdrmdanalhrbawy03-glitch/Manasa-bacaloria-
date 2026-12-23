import { useEffect, useState } from 'react';
import { BookOpen, FileText, GraduationCap, Search, Trophy, Users, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { MainSectionKey } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigateSection: (sec: MainSectionKey) => void;
  onOpenDigitalCity: (identifier: string) => void;
}

export default function GlobalSearchModal({
  open,
  onClose,
  onNavigateSection,
  onOpenDigitalCity,
}: Props) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<any>({
    courses: [],
    exams: [],
    files: [],
    users: [],
    tournaments: [],
  });
  const [quranMatches, setQuranMatches] = useState<any[]>([]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults({ courses: [], exams: [], files: [], users: [], tournaments: [] });
      setQuranMatches([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const [platRes, quranRes] = await Promise.all([
          apiFetch<any>(`/api/platform/search?q=${encodeURIComponent(trimmed)}`),
          apiFetch<any>(`/api/quran/search?q=${encodeURIComponent(trimmed)}`).catch(() => ({ matches: [] })),
        ]);
        setResults(platRes);
        setQuranMatches((quranRes.matches || []).slice(0, 8));
      } catch {
        // ignore search errors
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-14 backdrop-blur-sm">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <Search className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في القرآن، الدروس، الامتحانات، الملفات، أو الأعضاء (AI ID)..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-4 space-y-5">
          {loading && <div className="text-center text-xs text-slate-500">جاري البحث في كافة أقسام المنصة...</div>}

          {!loading && query.trim().length < 2 && (
            <div className="py-8 text-center text-sm text-slate-500">
              اكتب كلمتين أو أكثر للبحث الفوري الموحد عبر أقسام المنارة الأربعة.
            </div>
          )}

          {quranMatches.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <BookOpen className="h-4 w-4" />
                <span>القرآن الكريم</span>
              </h4>
              <div className="space-y-1.5">
                {quranMatches.map((m: any, idx: number) => (
                  <button
                    key={idx}
                    onClick={() => {
                      onNavigateSection('quran');
                      onClose();
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2.5 text-right text-sm hover:bg-emerald-50 dark:border-slate-800 dark:hover:bg-emerald-950/40"
                  >
                    <div className="font-amiri text-base">{m.text}</div>
                    <div className="text-xs text-slate-500">{m.surah?.name} — آية {m.numberInSurah}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.courses?.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-[#0A534D] dark:text-[#14B8A6]">
                <GraduationCap className="h-4 w-4" />
                <span>المواد التعليمية</span>
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {results.courses.map((c: any) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      onNavigateSection('education');
                      onClose();
                    }}
                    className="rounded-lg border border-slate-200 p-2.5 text-right hover:bg-blue-50 dark:border-slate-800 dark:hover:bg-blue-950/40"
                  >
                    <div className="text-sm font-bold">{c.title}</div>
                    <div className="text-xs text-slate-500">{c.stage} · {c.subject}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.exams?.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400">
                <FileText className="h-4 w-4" />
                <span>الامتحانات</span>
              </h4>
              <div className="space-y-1.5">
                {results.exams.map((ex: any) => (
                  <button
                    key={ex.id}
                    onClick={() => {
                      onNavigateSection('files');
                      onClose();
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2.5 text-right hover:bg-amber-50 dark:border-slate-800 dark:hover:bg-amber-950/30"
                  >
                    <div className="text-sm font-bold">{ex.title}</div>
                    <div className="text-xs text-slate-500">{ex.subject} · {ex.durationMinutes} دقيقة</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.files?.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                <FileText className="h-4 w-4" />
                <span>الملفات والمكتبة</span>
              </h4>
              <div className="space-y-1.5">
                {results.files.map((f: any) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      onNavigateSection('files');
                      onClose();
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2.5 text-right hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                  >
                    <div className="text-sm font-bold">{f.title}</div>
                    <div className="text-xs text-slate-500">{f.mimeType}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.tournaments?.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                <Trophy className="h-4 w-4" />
                <span>المسابقات والبطولات</span>
              </h4>
              <div className="space-y-1.5">
                {results.tournaments.map((t: any) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      onNavigateSection('games');
                      onClose();
                    }}
                    className="w-full rounded-lg border border-slate-200 p-2.5 text-right hover:bg-indigo-50 dark:border-slate-800 dark:hover:bg-indigo-950/30"
                  >
                    <div className="text-sm font-bold">{t.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {results.users?.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                <Users className="h-4 w-4" />
                <span>أعضاء المدينة الرقمية</span>
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {results.users.map((u: any) => (
                  <button
                    key={u.uid}
                    onClick={() => {
                      onClose();
                      onOpenDigitalCity(u.aiId);
                    }}
                    className="rounded-lg border border-slate-200 p-2.5 text-right hover:bg-emerald-50 dark:border-slate-800 dark:hover:bg-emerald-950/30"
                  >
                    <div dir="auto" className="text-sm font-bold bidi-safe">{u.displayName}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-code-ltr">{u.aiId}</span> · {u.roleName}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
