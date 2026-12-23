import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { QURAN_CACHE_DIR, getDB, safeResolveInDir } from './store.ts';
import { createRateLimiter, requireAuth, type AuthenticatedRequest } from './auth.ts';
import { validateSafeExternalUrl } from './security.ts';
import {
  extractInteractionText,
  getSharedAudioAiClient,
  resolveAiErrorResponse,
  runTextInteractionWithFallback,
} from './ai.ts';

const router = Router();
const quranAiLimiter = createRateLimiter('quran_ai', 20, 60 * 1000);
const ALLOWED_QURAN_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/aac',
  'audio/flac',
]);
router.use(requireAuth);

function normalizeQuranAudioMime(rawMime: unknown): string {
  const clean = String(rawMime || 'audio/webm').toLowerCase().trim().split(';')[0];
  if (clean === 'audio/x-m4a') return 'audio/m4a';
  if (clean === 'audio/x-wav') return 'audio/wav';
  if (clean === 'video/webm') return 'audio/webm';
  return clean;
}

export interface ReciterInfo {
  id: string;
  name: string;
  riwayah: string;
  style: string;
  alquranCloudEdition?: string;
  everyAyahFolder?: string;
  surahServerBase?: string;
}

export const RECITERS_CATALOG: ReciterInfo[] = [
  { id: 'ar.alafasy', name: 'مشاري بن راشد العفاسي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.alafasy', everyAyahFolder: 'Alafasy_128kbps', surahServerBase: 'https://server8.mp3quran.net/afs' },
  { id: 'ar.abdulbasitmurattal', name: 'عبد الباسط عبد الصمد', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.abdulbasitmurattal', everyAyahFolder: 'Abdul_Basit_Murattal_192kbps', surahServerBase: 'https://server7.mp3quran.net/basit' },
  { id: 'ar.abdulsamad', name: 'عبد الباسط عبد الصمد (مجود)', riwayah: 'حفص عن عاصم', style: 'مجود', alquranCloudEdition: 'ar.abdulsamad', everyAyahFolder: 'Abdul_Basit_Mujawwad_128kbps', surahServerBase: 'https://server7.mp3quran.net/basit/Almusshaf-Al-Mojawwad' },
  { id: 'ar.husary', name: 'محمود خليل الحصري', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.husary', everyAyahFolder: 'Husary_128kbps', surahServerBase: 'https://server13.mp3quran.net/husr' },
  { id: 'ar.husarymujawwad', name: 'محمود خليل الحصري (المجود)', riwayah: 'حفص عن عاصم', style: 'مجود', alquranCloudEdition: 'ar.husarymujawwad', everyAyahFolder: 'Husary_Mujawwad_128kbps' },
  { id: 'ar.minshawi', name: 'محمد صديق المنشاوي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.minshawi', everyAyahFolder: 'Minshawy_Murattal_128kbps', surahServerBase: 'https://server10.mp3quran.net/minsh' },
  { id: 'ar.minshawimujawwad', name: 'محمد صديق المنشاوي (مجود)', riwayah: 'حفص عن عاصم', style: 'مجود', alquranCloudEdition: 'ar.minshawimujawwad', everyAyahFolder: 'Minshawy_Mujawwad_192kbps' },
  { id: 'ar.mahermuaiqly', name: 'ماهر المعيقلي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.mahermuaiqly', everyAyahFolder: 'MaherAlMuaiqly128kbps', surahServerBase: 'https://server12.mp3quran.net/maher' },
  { id: 'ar.saoodshuraym', name: 'سعود الشريم', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.saoodshuraym', everyAyahFolder: 'Saood_ash-Shuraym_128kbps', surahServerBase: 'https://server7.mp3quran.net/shur' },
  { id: 'ar.abdurrahmaansudais', name: 'عبد الرحمن السديس', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.abdurrahmaansudais', everyAyahFolder: 'Abdurrahmaan_As-Sudais_192kbps', surahServerBase: 'https://server11.mp3quran.net/sds' },
  { id: 'ar.hudhaify', name: 'علي بن عبد الرحمن الحذيفي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.hudhaify', everyAyahFolder: 'Hudhaify_128kbps', surahServerBase: 'https://server9.mp3quran.net/hthfi' },
  { id: 'ar.shaatree', name: 'أبو بكر الشاطري', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.shaatree', everyAyahFolder: 'Abu_Bakr_Ash-Shaatree_128kbps', surahServerBase: 'https://server11.mp3quran.net/shatri' },
  { id: 'ar.ahmedajamy', name: 'أحمد بن علي العجمي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.ahmedajamy', everyAyahFolder: 'Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net', surahServerBase: 'https://server10.mp3quran.net/ajm' },
  { id: 'ar.muhammadayyoub', name: 'محمد أيوب', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.muhammadayyoub', everyAyahFolder: 'Muhammad_Ayyoub_128kbps', surahServerBase: 'https://server8.mp3quran.net/ayyub' },
  { id: 'ar.muhammadjibreel', name: 'محمد جبريل', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.muhammadjibreel', everyAyahFolder: 'Muhammad_Jibreel_128kbps', surahServerBase: 'https://server8.mp3quran.net/jbrl' },
  { id: 'ar.yasserdosari', name: 'ياسر الدوسري', riwayah: 'حفص عن عاصم', style: 'مرتل', everyAyahFolder: 'Yasser_Ad-Dussary_128kbps', surahServerBase: 'https://server11.mp3quran.net/yasser' },
  { id: 'ar.nasserqatami', name: 'ناصر القطامي', riwayah: 'حفص عن عاصم', style: 'مرتل', everyAyahFolder: 'Nasser_Alqatami_128kbps', surahServerBase: 'https://server6.mp3quran.net/qtm' },
  { id: 'warsh.ibrahimaldosari', name: 'إبراهيم الدوسري', riwayah: 'ورش عن نافع', style: 'مرتل', everyAyahFolder: 'warsh/warsh_ibrahim_aldosary_128kbps', surahServerBase: 'https://server10.mp3quran.net/ibrahim_dosri_warsh' },
  { id: 'warsh.yassinaljazaery', name: 'ياسين الجزائري', riwayah: 'ورش عن نافع', style: 'مرتل', everyAyahFolder: 'warsh/warsh_yassin_al_jazaery_64kbps', surahServerBase: 'https://server11.mp3quran.net/warsh' },
  { id: 'qalun.hussary', name: 'محمود خليل الحصري (قالون)', riwayah: 'قالون عن نافع', style: 'مرتل', surahServerBase: 'https://server13.mp3quran.net/husr/Rewayat-Qalon-A-n-Nafi' },
  { id: 'duri.alzaab', name: 'مفتاح السلطني (الدوري)', riwayah: 'الدوري عن أبي عمرو', style: 'مرتل', surahServerBase: 'https://server14.mp3quran.net/muftah_sultany/Rewayat-Aldori-A-n-Abi-Amr' },
  { id: 'shubah.sufi', name: 'عبد الرشيد صوفي (شعبة)', riwayah: 'شعبة عن عاصم', style: 'مرتل', surahServerBase: 'https://server16.mp3quran.net/soufi/Rewayat-Sho-bah-A-n-Asim' },
  { id: 'susi.sufi', name: 'عبد الرشيد صوفي (السوسي)', riwayah: 'السوسي عن أبي عمرو', style: 'مرتل', surahServerBase: 'https://server16.mp3quran.net/soufi/Rewayat-Assosi-A-n-Abi-Amr' },
];

const memoryCache = new Map<string, { data: any; expiresAt: number }>();

function readDiskCache(key: string): any | null {
  try {
    const file = safeResolveInDir(QURAN_CACHE_DIR, `${key}.json`);
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch {
    return null;
  }
  return null;
}

function writeDiskCache(key: string, data: any): void {
  try {
    const file = safeResolveInDir(QURAN_CACHE_DIR, `${key}.json`);
    fs.writeFileSync(file, JSON.stringify(data), 'utf8');
  } catch {
    // non-fatal cache error
  }
}

async function fetchJsonWithCache(cacheKey: string, url: string, ttlMs = 1000 * 60 * 60 * 24): Promise<any> {
  const mem = memoryCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) return mem.data;

  const disk = readDiskCache(cacheKey);
  if (disk) {
    memoryCache.set(cacheKey, { data: disk, expiresAt: Date.now() + ttlMs });
    return disk;
  }

  const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!resp.ok) {
    throw new Error(`Upstream HTTP ${resp.status}`);
  }
  const data = await resp.json();
  memoryCache.set(cacheKey, { data, expiresAt: Date.now() + ttlMs });
  writeDiskCache(cacheKey, data);
  return data;
}

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

// 114 Surahs list + Juz/Hizb metadata
router.get('/surahs', async (_req, res) => {
  try {
    const data = await fetchJsonWithCache('surahs_list_v1', 'https://api.alquran.cloud/v1/surah');
    res.json({ surahs: data.data || [] });
  } catch {
    res.status(502).json({ error: 'تعذر جلب فهرس السور حالياً.' });
  }
});

// Reciters catalog (built-in + owner custom reciters)
router.get('/reciters', (req, res) => {
  const db = getDB();
  const riwayahFilter = String(req.query.riwayah || '').trim();
  const search = String(req.query.q || '').trim().toLowerCase();
  const all = [...RECITERS_CATALOG, ...(db.quranCustomContent.customReciters || [])];
  const filtered = all.filter((r) => {
    const matchesRiwayah = !riwayahFilter || riwayahFilter === 'الكل' || r.riwayah === riwayahFilter;
    const matchesSearch = !search || r.name.toLowerCase().includes(search) || r.riwayah.toLowerCase().includes(search);
    return matchesRiwayah && matchesSearch;
  });
  const riwayat = Array.from(new Set(all.map((r) => r.riwayah)));
  res.json({ reciters: filtered, riwayat });
});

// Full Surah Uthmani Text + Audio URLs per Ayah + Full Surah Audio URL
router.get('/surah/:id', async (req, res) => {
  const surahNum = Number(req.params.id);
  if (!Number.isInteger(surahNum) || surahNum < 1 || surahNum > 114) {
    res.status(400).json({ error: 'رقم السورة غير صحيح.' });
    return;
  }

  const reciterId = String(req.query.reciter || 'ar.alafasy');
  const db = getDB();
  const allReciters = [...RECITERS_CATALOG, ...(db.quranCustomContent.customReciters || [])];
  const reciter = allReciters.find((r) => r.id === reciterId) || RECITERS_CATALOG[0];

  try {
    const uthmaniResp = await fetchJsonWithCache(
      `surah_uthmani_${surahNum}`,
      `https://api.alquran.cloud/v1/surah/${surahNum}/quran-uthmani`
    );
    const surahData = uthmaniResp.data;

    let audioByAyahNumber: Record<number, string> = {};
    if (reciter.alquranCloudEdition) {
      try {
        const audioResp = await fetchJsonWithCache(
          `surah_audio_${surahNum}_${reciter.alquranCloudEdition}`,
          `https://api.alquran.cloud/v1/surah/${surahNum}/${reciter.alquranCloudEdition}`
        );
        for (const a of audioResp.data?.ayahs || []) {
          audioByAyahNumber[a.numberInSurah] = a.audio;
        }
      } catch {
        // Fallback to everyayah pattern below
      }
    }

    const ayahs = (surahData.ayahs || []).map((a: any) => {
      let audioUrl = audioByAyahNumber[a.numberInSurah] || '';
      if (!audioUrl && reciter.everyAyahFolder) {
        audioUrl = `https://everyayah.com/data/${reciter.everyAyahFolder}/${pad3(surahNum)}${pad3(a.numberInSurah)}.mp3`;
      }
      return {
        number: a.number,
        numberInSurah: a.numberInSurah,
        text: a.text,
        juz: a.juz,
        page: a.page,
        hizbQuarter: a.hizbQuarter,
        sajda: Boolean(a.sajda),
        audioUrl,
      };
    });

    const rawBase = reciter.surahServerBase ? validateSafeExternalUrl(reciter.surahServerBase, false) : null;
    const fullSurahAudioUrl = rawBase
      ? `${rawBase.replace(/\/$/, '')}/${pad3(surahNum)}.mp3`
      : `https://server8.mp3quran.net/afs/${pad3(surahNum)}.mp3`;

    const customNotes = (db.quranCustomContent.customSurahNotes || []).filter((n: any) => n.surah === surahNum);

    res.json({
      surah: {
        number: surahData.number,
        name: surahData.name,
        englishName: surahData.englishName,
        revelationType: surahData.revelationType,
        numberOfAyahs: surahData.numberOfAyahs,
        fullSurahAudioUrl,
        reciter,
        customNotes,
        ayahs,
      },
    });
  } catch {
    res.status(502).json({ error: 'تعذر تحميل نص السورة.' });
  }
});

// Compare Multiple Tafsirs for an Ayah (Ibn Kathir, Tabari, Saadi, Qurtubi, Muyassar)
router.get('/tafsir/:surah/:ayah', async (req, res) => {
  const surah = Number(req.params.surah);
  const ayah = Number(req.params.ayah);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > 286) {
    res.status(400).json({ error: 'إحداثيات الآية غير صالحة.' });
    return;
  }

  const verseKey = `${surah}:${ayah}`;
  const tafsirSources = [
    { id: 'ibn_kathir', quranComId: 14, name: 'تفسير ابن كثير', author: 'الحافظ ابن كثير الدمشقي' },
    { id: 'tabari', quranComId: 15, name: 'تفسير الطبري', author: 'الإمام محمد بن جرير الطبري' },
    { id: 'saadi', quranComId: 91, name: 'تفسير السعدي', author: 'الشيخ عبد الرحمن بن ناصر السعدي' },
    { id: 'qurtubi', quranComId: 90, name: 'تفسير القرطبي', author: 'الإمام أبو عبد الله القرطبي' },
    { id: 'muyassar', quranComId: 16, name: 'التفسير الميسر', author: 'نخبة من علماء التفسير' },
  ];

  const results = await Promise.all(
    tafsirSources.map(async (src) => {
      try {
        const data = await fetchJsonWithCache(
          `tafsir_${src.quranComId}_${surah}_${ayah}`,
          `https://api.quran.com/api/v4/tafsirs/${src.quranComId}/by_ayah/${verseKey}`
        );
        const rawHtml = String(data?.tafsir?.text || '');
        const cleanText = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return {
          id: src.id,
          name: src.name,
          author: src.author,
          text: cleanText || 'لا يتوفر نص لهذا التفسير لهذه الآية.',
        };
      } catch {
        return {
          id: src.id,
          name: src.name,
          author: src.author,
          text: 'تعذر الاتصال بمصدر هذا التفسير مؤقتاً.',
        };
      }
    })
  );

  res.json({ verseKey, tafsirs: results });
});

// Search inside the Quran (full or partial Ayah text)
router.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 2) {
    res.status(400).json({ error: 'أدخل كلمتين أو حرفين على الأقل للبحث في المصحف.' });
    return;
  }

  try {
    const resp = await fetch(
      `https://api.alquran.cloud/v1/search/${encodeURIComponent(q)}/all/quran-simple-clean`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!resp.ok) {
      res.json({ matches: [], count: 0 });
      return;
    }
    const json: any = await resp.json();
    const matches = (json?.data?.matches || []).slice(0, 60).map((m: any) => ({
      number: m.number,
      numberInSurah: m.numberInSurah,
      text: m.text,
      surahNumber: m.surah?.number,
      surahName: m.surah?.name,
    }));
    res.json({ matches, count: json?.data?.count || matches.length });
  } catch {
    res.status(502).json({ error: 'تعذر البحث داخل المصحف حالياً.' });
  }
});

// Deep Ayah Analysis: Word Meanings, Asbab al-Nuzul (with sources), I'rab via Gemini Scholar
router.post('/ayah-analysis', requireAuth, quranAiLimiter, async (req: AuthenticatedRequest, res) => {
  const { surahName, surahNumber, ayahNumber, ayahText, mode } = req.body || {};
  const sNum = Number(surahNumber);
  const aNum = Number(ayahNumber);
  const cleanText = String(ayahText || '').trim().slice(0, 2500);
  const cleanSurahName = String(surahName || '').trim().slice(0, 60);
  if (!cleanText || !mode || !Number.isInteger(sNum) || sNum < 1 || sNum > 114 || !Number.isInteger(aNum) || aNum < 1 || aNum > 286) {
    res.status(400).json({ error: 'بيانات الآية غير صالحة.' });
    return;
  }

  const modePromptMap: Record<string, string> = {
    meanings: `استخرج معاني المفردات القرآنية الغريبة والمهمة في هذه الآية بدقة لغوية من كتب غريب القرآن (كالراغب الأصفهاني والسراج في بيان غريب القرآن).`,
    asbab: `اذكر أسباب النزول الصحيحة المروية لهذه الآية مع ذكر المصادر المعتمدة (مثل أسباب النزول للواحدي، لباب النقول للسيوطي، والصحيحين)، وإذا لم يرد سبب نزول خاص فوضّح ذلك بأمانة علمية.`,
    irab: `أعرب هذه الآية إعراباً نحوياً مفصلاً وواضحاً كلمة بكلمة وجملة بجملة استناداً إلى كتب إعراب القرآن المعتبرة (مثل إعراب القرآن للنحاس والدر المصون للسمين الحلبي).`,
    tadabbur: `قدّم وقفات تدبرية موضوعية وعملية مستفادة من هذه الآية مع ربطها بحياة المسلم اليومية.`,
  };

  const safeMode = Object.prototype.hasOwnProperty.call(modePromptMap, String(mode)) ? String(mode) : 'tadabbur';
  const taskInstruction = modePromptMap[safeMode];
  const cacheKey = `ayah_ai_${safeMode}_${sNum}_${aNum}`;
  const cached = memoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ analysis: cached.data, cached: true });
    return;
  }

  try {
    const interaction = await runTextInteractionWithFallback({
      input: `السورة: ${cleanSurahName} (${sNum}) — الآية رقم (${aNum}):\n"${cleanText}"\n\nالمطلوب: ${taskInstruction}`,
      system_instruction:
        'أنت عالم متخصص في علوم القرآن الكريم واللغة العربية. التزم بالدقة التامة والأمانة العلمية وذكر المصادر المعتمدة دون اختلاق روايات.',
    });
    const text = extractInteractionText(interaction) || 'لم يتم توليد استجابة.';
    memoryCache.set(cacheKey, { data: text, expiresAt: Date.now() + 1000 * 60 * 60 * 24 });
    res.json({ analysis: text });
  } catch (err: any) {
    const mapped = resolveAiErrorResponse(err, 'تعذر تحليل الآية بالذكاء الاصطناعي.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Audio Recitation Verse Recognition (features #47: التعرف على موضع الآية من التلاوة)
router.post('/recognize', requireAuth, quranAiLimiter, async (req: AuthenticatedRequest, res) => {
  const { audioBase64, mimeType } = req.body || {};
  const rawAudio = typeof audioBase64 === 'string' ? audioBase64.replace(/^data:[^;]+;base64,/, '').trim() : '';
  if (!rawAudio) {
    res.status(400).json({ error: 'الملف الصوتي للتلاوة مطلوب.' });
    return;
  }
  if (rawAudio.length > 10_000_000) {
    res.status(413).json({ error: 'حجم التسجيل الصوتي كبير جداً.' });
    return;
  }
  const cleanMime = normalizeQuranAudioMime(mimeType);
  if (!ALLOWED_QURAN_AUDIO_MIMES.has(cleanMime)) {
    res.status(400).json({ error: `صيغة الصوت غير مدعومة (${cleanMime}).` });
    return;
  }
  try {
    const transResp = await getSharedAudioAiClient().interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        { type: 'audio', mime_type: cleanMime, data: rawAudio },
        { type: 'text', text: 'فرّغ النص العربي المتلو من القرآن الكريم بدقة دون إضافة كلمات خارج التلاوة.' },
      ],
      store: false,
    });
    const transcript = extractInteractionText(transResp).trim();
    let matches: any[] = [];
    if (transcript.length >= 4) {
      const words = transcript.replace(/[^\u0600-\u06FF\s]/g, '').split(/\s+/).slice(0, 6).join(' ');
      if (words.length >= 3) {
        const searchResp = await fetch(
          `https://api.alquran.cloud/v1/search/${encodeURIComponent(words)}/all/quran-simple-clean`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (searchResp.ok) {
          const sj: any = await searchResp.json();
          matches = (sj?.data?.matches || []).slice(0, 5).map((m: any) => ({
            surahNumber: m.surah?.number,
            surahName: m.surah?.name,
            numberInSurah: m.numberInSurah,
            text: m.text,
          }));
        }
      }
    }
    res.json({ transcript, matches });
  } catch (err: any) {
    const mapped = resolveAiErrorResponse(err, 'تعذر التعرف على موضع التلاوة.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Curated Islamic & Quranic Sciences Data (Waqf, Thematic Classification, Ahkam, Prophets, Mutashabihat, Qiraat)
router.get('/sciences', (_req, res) => {
  res.json({
    waqfSigns: [
      { symbol: 'مـ', name: 'الوقف اللازم', meaning: 'يلزم الوقف عنده لأن وصله بما بعده يُغيّر المعنى المراد.', example: '﴿إِنَّمَا يَسْتَجِيبُ الَّذِينَ يَسْمَعُونَ ۘ وَالْمَوْتَىٰ يَبْعَثُهُمُ اللَّهُ﴾' },
      { symbol: 'لا', name: 'الوقف الممنوع', meaning: 'ينهى عن الوقف عنده لشدة تعلّق الكلام بما بعده لفظاً ومعنى.', example: '﴿الَّذِينَ تَتَوَفَّاهُمُ الْمَلَائِكَةُ طَيِّبِينَ ۙ يَقُولُونَ سَلَامٌ عَلَيْكُمُ﴾' },
      { symbol: 'ج', name: 'الوقف الجائز المستوي', meaning: 'يجوز الوقف ويجوز الوصل على حد سواء.', example: '﴿نَحْنُ نَقُصُّ عَلَيْكَ نَبَأَهُم بِالْحَقِّ ۚ إِنَّهُمْ فِتْيَةٌ آمَنُوا بِرَبِّهِمْ﴾' },
      { symbol: 'قلى', name: 'الوقف أولى', meaning: 'يجوز الوصل ولكن الوقف أولى لتمام المعنى غالباً.', example: '﴿قُل رَّبِّي أَعْلَمُ بِعِدَّتِهِم مَّا يَعْلَمُهُمْ إِلَّا قَلِيلٌ ۗ فَلَا تُمَارِ فِيهِمْ﴾' },
      { symbol: 'صلى', name: 'الوصل أولى', meaning: 'يجوز الوقف ولكن الوصل أولى لتعلّق المعنى.', example: '﴿وَإِن يَمْسَسْكَ اللَّهُ بِضُرٍّ فَلَا كَاشِفَ لَهُ إِلَّا هُوَ ۖ وَإِن يَمْسَسْكَ بِخَيْرٍ﴾' },
      { symbol: '∴ ∴', name: 'وقف المعانقة', meaning: 'إذا وقفت على أحد الموضعين لا تقف على الآخر.', example: '﴿ذَٰلِكَ الْكِتَابُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ﴾' },
    ],
    thematicTopics: [
      {
        topic: 'العقيدة والتوحيد',
        description: 'الآيات المؤسِّسة لأركان الإيمان وتوحيد الله وأسمائه الحسنى.',
        verses: [
          { surah: 112, ayah: 1, ref: 'الإخلاص: 1-4', text: 'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ' },
          { surah: 2, ayah: 255, ref: 'البقرة: 255 (آية الكرسي)', text: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ' },
          { surah: 59, ayah: 22, ref: 'الحشر: 22-24', text: 'هُوَ اللَّهُ الَّذِي لَا إِلَٰهَ إِلَّا هُوَ عَالِمُ الْغَيْبِ وَالشَّهَادَةِ' },
        ],
      },
      {
        topic: 'الأخلاق والآداب',
        description: 'بناء الشخصية المسلمة في الصدق والأمانة وبر الوالدين والرفق.',
        verses: [
          { surah: 17, ayah: 23, ref: 'الإسراء: 23', text: 'وَقَضَىٰ رَبُّكَ أَلَّا تَعْبُدُوا إِلَّا إِيَّاهُ وَبِالْوَالِدَيْنِ إِحْسَانًا' },
          { surah: 49, ayah: 11, ref: 'الحجرات: 11-12', text: 'يَا أَيُّهَا الَّذِينَ آمَنُوا لَا يَسْخَرْ قَوْمٌ مِّن قَوْمٍ' },
          { surah: 31, ayah: 18, ref: 'لقمان: 18-19', text: 'وَلَا تُصَعِّرْ خَدَّكَ لِلنَّاسِ وَلَا تَمْشِ فِي الْأَرْضِ مَرَحًا' },
        ],
      },
      {
        topic: 'طلب العلم والتفكر',
        description: 'الدعوة للتدبر في الكون والأنفس وطلب العلم النافع.',
        verses: [
          { surah: 96, ayah: 1, ref: 'العلق: 1-5', text: 'اقْرَأْ بِاسْمِ رَبِّكَ الَّذِي خَلَقَ' },
          { surah: 39, ayah: 9, ref: 'الزمر: 9', text: 'قُلْ هَلْ يَسْتَوِي الَّذِينَ يَعْلَمُونَ وَالَّذِينَ لَا يَعْلَمُونَ' },
          { surah: 3, ayah: 190, ref: 'آل عمران: 190', text: 'إِنَّ فِي خَلْقِ السَّمَاوَاتِ وَالْأَرْضِ وَاخْتِلَافِ اللَّيْلِ وَالنَّهَارِ لَآيَاتٍ لِّأُولِي الْأَلْبَابِ' },
        ],
      },
    ],
    ahkamVerses: [
      { category: 'الصلاة', surah: 2, ayah: 238, ref: 'البقرة: 238', ruling: 'المحافظة على الصلوات المفروضة والخشوع فيها.' },
      { category: 'الصيام', surah: 2, ayah: 183, ref: 'البقرة: 183-185', ruling: 'فرضية صيام شهر رمضان وأحكام المسافر والمريض.' },
      { category: 'الزكاة والصدقات', surah: 9, ayah: 60, ref: 'التوبة: 60', ruling: 'مصارف الزكاة الثمانية الشرعية.' },
      { category: 'البيوع والمداينات', surah: 2, ayah: 275, ref: 'البقرة: 275 و 282', ruling: 'إحلال البيع وتحريم الربا ووجوب توثيق الديون بالكتابة.' },
      { category: 'العدل والشهادة', surah: 4, ayah: 135, ref: 'النساء: 135', ruling: 'القيام بالقسط والشهادة بالحق ولو على النفس أو الأقربين.' },
    ],
    prophetStories: [
      { prophet: 'آدم عليه السلام', surahs: 'البقرة، الأعراف، طه', lesson: 'أصل الخلق، خطورة الغرور والكبر، وباب التوبة المفتوح بالاستغفار.' },
      { prophet: 'نوح عليه السلام', surahs: 'هود، نوح، القمر', lesson: 'الصبر الطويل في الدعوة إلى الله واليقين بنصر الله ولو قلّ الأتباع.' },
      { prophet: 'إبراهيم عليه السلام', surahs: 'البقرة، الأنعام، الصافات', lesson: 'الحجة العقلية في التوحيد، التوكل الكامل، والتسليم لأمر الله.' },
      { prophet: 'يوسف عليه السلام', surahs: 'سورة يوسف كاملة', lesson: 'العفة، حسن التدبير، الصبر على البلاء، والعفو عند المقدرة.' },
      { prophet: 'موسى عليه السلام', surahs: 'الأعراف، طه، القصص', lesson: 'الثبات أمام الطغيان، التوكل عند الشدائد، وطلب العلم بتواضع.' },
      { prophet: 'عيسى عليه السلام', surahs: 'آل عمران، مريم، المائدة', lesson: 'الرحمة، البراءة من الغلو، والدعوة الصافية للتوحيد.' },
      { prophet: 'محمد ﷺ', surahs: 'آل عمران، الأحزاب، الفتح', lesson: 'الرحمة المهداة للعالمين، الأسوة الحسنة، والثبات على الحق.' },
    ],
    mutashabihat: [
      {
        title: 'أولئك هم المفلحون vs أولئك هم المهتدون',
        verseA: '﴿أُولَٰئِكَ عَلَىٰ هُدًى مِّن رَّبِّهِمْ ۖ وَأُولَٰئِكَ هُمُ الْمُفْلِحُونَ﴾ — البقرة: 5 ولقمان: 5',
        verseB: '﴿أُولَٰئِكَ عَلَيْهِمْ صَلَوَاتٌ مِّن رَّبِّهِمْ وَرَحْمَةٌ ۖ وَأُولَٰئِكَ هُمُ الْمُهْتَدُونَ﴾ — البقرة: 157',
        tip: 'اقترن الهدى في أول البقرة بالفلاح، بينما اقترنت الصلوات والرحمة بالاهتداء عند الصابرين.',
      },
      {
        title: 'بما كانوا يكسبون vs بما كانوا يعملون',
        verseA: '﴿فَوَيْلٌ لَّهُم مِّمَّا كَتَبَتْ أَيْدِيهِمْ وَوَيْلٌ لَّهُم مِّمَّا يَكْسِبُونَ﴾ — البقرة: 79',
        verseB: '﴿ذَٰلِكَ جَزَاؤُهُم بِمَا كَانُوا يَعْمَلُونَ﴾ — مواضع متعددة',
        tip: 'في البقرة: 79 جاءت "يكسبون" لمناسبة سياق البيع والشراء بالثمن القليل.',
      },
      {
        title: 'جنات تجري من تحتها الأنهار vs خالدين فيها أبداً',
        verseA: '﴿وَبَشِّرِ الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ أَنَّ لَهُمْ جَنَّاتٍ تَجْرِي مِن تَحْتِهَا الْأَنْهَارُ﴾ — البقرة: 25',
        verseB: '﴿وَالَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ أُولَٰئِكَ أَصْحَابُ الْجَنَّةِ ۖ هُمْ فِيهَا خَالِدُونَ﴾ — البقرة: 82',
        tip: 'لاحظ عدم وجود "من" في آية التوبة: 100 في الموضع الأول في قراءة الجمهور: "تجري تحتها الأنهار".',
      },
    ],
    qiraatLibrary: [
      { imam: 'نافع المدني', city: 'المدينة المنورة', rawis: ['قالون (عيسى بن مينا)', 'ورش (عثمان بن سعيد)'] },
      { imam: 'ابن كثير المكي', city: 'مكة المكرمة', rawis: ['البزي', 'قنبل'] },
      { imam: 'أبو عمرو البصري', city: 'البصرة', rawis: ['الدوري عن أبي عمرو', 'السوسي'] },
      { imam: 'ابن عامر الشامي', city: 'دمشق', rawis: ['هشام', 'ابن ذكوان'] },
      { imam: 'عاصم الكوفي', city: 'الكوفة', rawis: ['شعبة', 'حفص (الأشهر في العالم الإسلامي)'] },
      { imam: 'حمزة الكوفي', city: 'الكوفة', rawis: ['خلف', 'خلاد'] },
      { imam: 'الكسائي الكوفي', city: 'الكوفة', rawis: ['أبو الحارث', 'الدوري عن الكسائي'] },
    ],
  });
});

export default router;
