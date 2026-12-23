import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createRateLimiter, requireAuth, type AuthenticatedRequest } from './auth.ts';
import { getDB, saveDB } from './store.ts';

const router = Router();
router.use(createRateLimiter('ai', 45, 60 * 1000));
router.use(requireAuth);

export const DEFAULT_TEXT_MODEL = 'gemini-helium';
export const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';
const TEXT_TIMEOUT_MS = 22_000;
const AUDIO_TIMEOUT_MS = 30_000;

let cachedKey = '';
let cachedAiClient: GoogleGenAI | null = null;
let cachedAudioAiClient: GoogleGenAI | null = null;

function getAiKey(): string {
  return String(process.env.GEMINI_API_KEY || process.env.MANARA_AI_API_KEY || '').trim();
}

export function getSharedAiClient(): GoogleGenAI {
  const apiKey = getAiKey();
  if (!apiKey) {
    throw new Error('AI_KEY_MISSING');
  }
  if (!cachedAiClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: TEXT_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedAudioAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: AUDIO_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

export function getSharedAudioAiClient(): GoogleGenAI {
  getSharedAiClient();
  return cachedAudioAiClient!;
}

function getAiClient(): GoogleGenAI {
  return getSharedAiClient();
}

function getAudioAiClient(): GoogleGenAI {
  return getSharedAudioAiClient();
}

function isRetryableAiError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const status = Number(err?.status || err?.code || 0);
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('resource_exhausted') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('econnreset')
  );
}

async function withAiRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: any;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      if (!isRetryableAiError(err) || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }
  throw lastErr;
}

export async function runTextInteractionWithFallback(params: {
  input: any;
  system_instruction?: string;
  response_format?: any;
  generation_config?: Record<string, any>;
}): Promise<any> {
  const ai = getSharedAiClient();
  const modelsToTry = [DEFAULT_TEXT_MODEL, FALLBACK_TEXT_MODEL];
  let lastErr: any;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      return await ai.interactions.create({
        model,
        input: params.input,
        ...(params.system_instruction ? { system_instruction: params.system_instruction } : {}),
        ...(params.response_format ? { response_format: params.response_format } : {}),
        ...(i === 0 && params.generation_config ? { generation_config: params.generation_config } : {}),
        store: false,
      });
    } catch (err: any) {
      lastErr = err;
      const status = Number(err?.status || err?.code || 0);
      const canFallback = isRetryableAiError(err) || status === 404;
      console.error(`[AI] model=${model} failed (status=${status || 'n/a'}):`, String(err?.message || err).slice(0, 220));
      if (!canFallback || i === modelsToTry.length - 1) break;
    }
  }
  throw lastErr;
}

export function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text;
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const parts: string[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step?.content)) {
      const text = step.content
        .filter((c: any) => c?.type === 'text' && typeof c?.text === 'string')
        .map((c: any) => c.text)
        .join('');
      if (text) parts.unshift(text);
    } else if (parts.length > 0) {
      break;
    }
  }
  return parts.join('').trim();
}

function parseJsonOutput<T>(rawText: string, fallback: T): T {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const arrStart = cleaned.indexOf('[');
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(cleaned.slice(arrStart, arrEnd + 1)) as T;
      } catch {
        // continue to object probe
      }
    }
    const objStart = cleaned.indexOf('{');
    const objEnd = cleaned.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(cleaned.slice(objStart, objEnd + 1)) as T;
      } catch {
        // fall through
      }
    }
    return fallback;
  }
}

export function resolveAiErrorResponse(err: any, fallbackMsg: string): { status: number; message: string } {
  const msg = String(err?.message || '');
  const lower = msg.toLowerCase();
  const status = Number(err?.status || err?.code || 0);
  if (msg === 'AI_KEY_MISSING') {
    console.error('[AI] Missing GEMINI_API_KEY / MANARA_AI_API_KEY');
    return { status: 503, message: 'مفتاح الذكاء الاصطناعي غير مضبوط على الخادم حالياً.' };
  }
  console.error(`[AI] Request failed (status=${status || 'n/a'}):`, msg.slice(0, 260));
  if (status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return { status: 502, message: 'تعذر التحقق من صلاحية مفتاح الذكاء الاصطناعي على الخادم.' };
  }
  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'تم بلوغ الحد الأقصى المؤقت لطلبات نموذج الذكاء الاصطناعي، يرجى المحاولة بعد لحظات.' };
  }
  if (status === 503 || lower.includes('high demand') || lower.includes('unavailable')) {
    return { status: 503, message: 'خدمة الذكاء الاصطناعي تشهد ضغطاً مؤقتاً الآن، يرجى إعادة المحاولة بعد ثوانٍ.' };
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return { status: 504, message: 'استغرق الرد من نموذج الذكاء الاصطناعي وقتاً طويلاً، يرجى إعادة المحاولة.' };
  }
  return { status: 500, message: fallbackMsg };
}

function checkAndIncrementAiQuota(
  req: AuthenticatedRequest
): { ok: boolean; error?: string; remaining?: number; dayKey?: string; uid?: string } {
  const db = getDB();
  const settings = db.platformConfig.aiSettings;
  if (!settings.enabled && req.user?.tier !== 1) {
    return { ok: false, error: 'تم تعطيل خدمات الذكاء الاصطناعي مؤقتاً من قِبل المالك.' };
  }
  const uid = req.user?.uid || `guest_${req.ip || 'anon'}`;
  const today = new Date().toISOString().slice(0, 10);
  if (!db.aiUsageDaily[today]) db.aiUsageDaily[today] = {};
  const used = db.aiUsageDaily[today][uid] || 0;
  const limit = req.user?.tier === 1 ? 10000 : req.user ? (settings.dailyLimitPerUser || 50) : 15;
  if (used >= limit) {
    return { ok: false, error: `تم استهلاك الحد اليومي لاستخدام الذكاء الاصطناعي (${limit} طلب).` };
  }
  db.aiUsageDaily[today][uid] = used + 1;
  saveDB(db);
  return { ok: true, remaining: limit - (used + 1), dayKey: today, uid };
}

function refundAiQuota(quota: { dayKey?: string; uid?: string }): void {
  if (!quota.dayKey || !quota.uid) return;
  const db = getDB();
  const cur = db.aiUsageDaily[quota.dayKey]?.[quota.uid] || 0;
  if (cur > 0) {
    db.aiUsageDaily[quota.dayKey][quota.uid] = cur - 1;
    saveDB(db);
  }
}

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp']);
const DOC_MIMES = new Set([
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
]);
const AUDIO_MIMES = new Set([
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

function normalizeAudioMime(rawMime: unknown): string {
  const clean = String(rawMime || 'audio/webm').toLowerCase().trim().split(';')[0];
  if (clean === 'audio/x-m4a') return 'audio/m4a';
  if (clean === 'audio/x-wav') return 'audio/wav';
  if (clean === 'video/webm') return 'audio/webm';
  return clean;
}

interface AiAttachmentInput {
  name?: string;
  mimeType?: string;
  base64Data?: string;
  textContent?: string;
}

type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'audio'; mime_type: string; data: string };

interface HistoryTurnInput {
  role: 'user' | 'ai';
  text: string;
}

function buildInteractionContent(promptText: string, attachments?: AiAttachmentInput[]): InteractionContentBlock[] {
  const blocks: InteractionContentBlock[] = [];
  const safeList = Array.isArray(attachments) ? attachments.slice(0, 4) : [];
  let combinedText = promptText;

  for (const att of safeList) {
    if (!att || typeof att !== 'object') continue;
    const safeName = String(att.name || 'ملف_مرفق').slice(0, 120);
    let mime = String(att.mimeType || '').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';

    const rawB64 = typeof att.base64Data === 'string' ? att.base64Data.replace(/^data:[^;]+;base64,/, '').trim() : '';
    if (rawB64 && rawB64.length <= 8_500_000) {
      if (IMAGE_MIMES.has(mime)) {
        blocks.push({ type: 'image', mime_type: mime, data: rawB64 });
        continue;
      }
      if (DOC_MIMES.has(mime)) {
        blocks.push({ type: 'document', mime_type: mime, data: rawB64 });
        continue;
      }
      if (AUDIO_MIMES.has(mime)) {
        blocks.push({ type: 'audio', mime_type: mime, data: rawB64 });
        continue;
      }
      if (mime.startsWith('text/') || mime === 'application/json') {
        try {
          const decoded = Buffer.from(rawB64, 'base64').toString('utf8').slice(0, 12000);
          combinedText += `\n\n--- محتوى الملف المرفق (${safeName}) ---\n${decoded}`;
        } catch {
          // ignore unreadable text decode
        }
        continue;
      }
    }

    if (typeof att.textContent === 'string' && att.textContent.trim()) {
      combinedText += `\n\n--- محتوى الملف المرفق (${safeName}) ---\n${att.textContent.slice(0, 12000)}`;
    }
  }

  blocks.push({ type: 'text', text: combinedText || 'يرجى فحص المرفقات والإجابة بوضوح.' });
  return blocks;
}

function buildConversationInput(
  promptText: string,
  attachments?: AiAttachmentInput[],
  history?: HistoryTurnInput[]
): any {
  const currentBlocks = buildInteractionContent(promptText, attachments);
  const validHistory = Array.isArray(history)
    ? history
        .filter((h) => h && (h.role === 'user' || h.role === 'ai') && typeof h.text === 'string' && h.text.trim())
        .slice(-10)
    : [];

  if (validHistory.length === 0) {
    return currentBlocks;
  }

  const turns: any[] = validHistory.map((turn) => ({
    type: turn.role === 'user' ? 'user_input' : 'model_output',
    content: [{ type: 'text', text: turn.text.slice(0, 4000) }],
  }));
  turns.push({
    type: 'user_input',
    content: currentBlocks,
  });
  return turns;
}

function buildChatSystemInstruction(
  mode: string | undefined,
  db: ReturnType<typeof getDB>,
  subjectHint?: string,
  depth?: string
): string {
  const modeInstructions: Record<string, string> = {
    central: `${db.platformConfig.aiSettings.systemDirective || ''} أنت المساعد العلمي المتقدم لمنصة المنارة الخاصة بطلاب الثانية باكالوريا. ساعد الطالب في فهم الدروس، حل التمارين خطوة بخطوة، وتحليل الصور والملفات بدقة عالية ووضوح.`,
    support:
      'أنت مهندس الدعم الفني الذكي في منصة المنارة الشاملة. حلل لقطات الشاشة والصور والملفات المرفقة بدقة، وشخص المشكلة التقنية أو الأكاديمية، وقدّم خطوات حل واضحة ومباشرة باللغة العربية.',
    lesson:
      'أنت أستاذ خبير ومربٍّ للثانية باكالوريا. اشرح المفاهيم والقوانين والصور المرفقة بأسلوب تعليمي واضح ومنظم مع أمثلة تطبيقية وتلخيص لأهم النقاط.',
    exam:
      'أنت مدرب ذكي داخل قاعة الامتحان: اشرح صياغة السؤال والمفاهيم الأساسية ومنهجية الحل خطوة بخطوة دون إفساد التدريب بإعطاء الجواب الجاهز مباشرة إلا عند طلب المراجعة الكاملة.',
    quran:
      'أنت باحث متخصص في علوم القرآن والتفسير. استند إلى كتب التفسير الموثوقة (ابن كثير، الطبري، السعدي، القرطبي) واذكر الفوائد التدبرية والمرجع بوضوح.',
  };

  const depthHints: Record<string, string> = {
    simple: 'اجعل الشرح مبسطاً ومباشراً بأمثلة سهلة واستخدم نقاطاً قصيرة.',
    step_by_step: 'قدّم الحل أو الشرح في خطوات مرقمة واضحة ومتسلسلة مع إبراز القوانين المستعملة.',
    exam_prep: 'ركّز على ما يُطلب في الامتحان الوطني للثانية باكالوريا مع تنبيهات للأخطاء الشائعة.',
    practice: 'قدّم تمارين تطبيقية متدرجة الصعوبة مع عناصر الإجابة للتحقق الذاتي.',
  };

  const parts = [
    modeInstructions[mode || 'central'] || modeInstructions.central,
    'نسّق إجابتك بعناوين واضحة (##) ونقاط مرتبة وقوائم مرقمة لتسهل قراءتها، وتجنب الحشو غير المفيد.',
  ];
  if (subjectHint && subjectHint !== 'كل المواد') {
    parts.push(`التخصص أو المادة المستهدفة حالياً: ${String(subjectHint).slice(0, 60)}.`);
  }
  if (depth && depthHints[depth]) {
    parts.push(depthHints[depth]);
  }
  return parts.filter(Boolean).join('\n');
}

function buildUserPrompt(message: unknown, contextText: unknown): string {
  const msgStr = typeof message === 'string' ? message.trim() : '';
  const ctxStr = typeof contextText === 'string' ? contextText.trim() : '';
  if (ctxStr) {
    return `السياق الحالي:\n${ctxStr.slice(0, 4000)}\n\nطلب الطالب:\n${msgStr || 'يرجى فحص الملفات أو الصور المرفقة وتقديم المساعدة.'}`;
  }
  return msgStr || 'يرجى فحص الملفات أو الصور المرفقة وتقديم المساعدة.';
}

// Central AI Assistant (Streaming SSE)
router.post('/chat/stream', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { message, mode, contextText, attachments, history, subjectHint, depth } = req.body || {};
  const msgStr = typeof message === 'string' ? message.trim() : '';
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
  if (!msgStr && !hasAttachments) {
    res.status(400).json({ error: 'يرجى كتابة رسالة أو إرفاق ملف أو صورة.' });
    return;
  }

  const db = getDB();
  if (mode === 'exam' && !db.platformConfig.aiSettings.allowInExams && req.user?.tier !== 1) {
    res.status(403).json({ error: 'تم إيقاف المساعد الذكي داخل الامتحانات من قِبل الإدارة.' });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  let fullReply = '';
  try {
    const promptText = buildUserPrompt(msgStr, contextText);
    const input = buildConversationInput(promptText, attachments, history);
    const systemInstruction = buildChatSystemInstruction(mode, db, subjectHint, depth);

    const modelsToTry = [DEFAULT_TEXT_MODEL, FALLBACK_TEXT_MODEL];
    let lastStreamErr: any = null;

    for (let i = 0; i < modelsToTry.length; i++) {
      const model = modelsToTry[i];
      if (closed) break;
      try {
        const stream = await getAiClient().interactions.create({
          model,
          input,
          system_instruction: systemInstruction,
          stream: true,
          store: false,
        });

        for await (const event of stream) {
          if (closed) break;
          if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
            fullReply += event.delta.text;
            res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
          }
        }
        lastStreamErr = null;
        if (fullReply.trim() || i === modelsToTry.length - 1) break;
      } catch (err: any) {
        lastStreamErr = err;
        const status = Number(err?.status || err?.code || 0);
        console.error(`[AI Stream] model=${model} failed (status=${status || 'n/a'}):`, String(err?.message || err).slice(0, 220));
        // Only fall back to the next model if no tokens were already emitted
        if (fullReply.length > 0 || i === modelsToTry.length - 1 || (!isRetryableAiError(err) && status !== 404)) {
          break;
        }
      }
    }

    if (lastStreamErr && fullReply.length === 0) {
      throw lastStreamErr;
    }

    if (!closed) {
      res.write(`data: ${JSON.stringify({ done: true, reply: fullReply, remainingQuota: quota.remaining })}\n\n`);
      res.end();
    }
  } catch (err: any) {
    if (fullReply.length === 0) refundAiQuota(quota);
    if (!closed) {
      const mapped = resolveAiErrorResponse(err, 'حدث خطأ أثناء الاتصال بنموذج الذكاء الاصطناعي.');
      res.write(`data: ${JSON.stringify({ error: mapped.message })}\n\n`);
      res.end();
    }
  }
});

// Central AI Assistant (Unary JSON fallback)
router.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { message, mode, contextText, attachments, history, subjectHint, depth } = req.body || {};
  const msgStr = typeof message === 'string' ? message.trim() : '';
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
  if (!msgStr && !hasAttachments) {
    res.status(400).json({ error: 'يرجى كتابة رسالة أو إرفاق ملف أو صورة.' });
    return;
  }

  const db = getDB();
  if (mode === 'exam' && !db.platformConfig.aiSettings.allowInExams && req.user?.tier !== 1) {
    res.status(403).json({ error: 'تم إيقاف المساعد الذكي داخل الامتحانات من قِبل الإدارة.' });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  try {
    const promptText = buildUserPrompt(msgStr, contextText);
    const input = buildConversationInput(promptText, attachments, history);
    const systemInstruction = buildChatSystemInstruction(mode, db, subjectHint, depth);

    const interaction = await runTextInteractionWithFallback({
      input,
      system_instruction: systemInstruction,
    });
    res.json({ reply: extractInteractionText(interaction), remainingQuota: quota.remaining });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'حدث خطأ أثناء الاتصال بنموذج الذكاء الاصطناعي.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Summarize text/file or generate mindmap / flashcards
router.post('/summarize', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rawContent = req.body?.content ?? req.body?.text ?? '';
  const attachments = req.body?.attachments as AiAttachmentInput[] | undefined;
  const outputType = req.body?.outputType ?? req.body?.style ?? 'summary';
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
  if ((!rawContent || typeof rawContent !== 'string' || !rawContent.trim()) && !hasAttachments) {
    res.status(400).json({ error: 'المحتوى أو الملف المطلوب تلخيصه غير موجود.' });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const content = String(rawContent || '');

  try {
    if (outputType === 'flashcards') {
      const input = buildInteractionContent(
        `أنشئ 6 بطاقات تعليمية عربية للثانية باكالوريا (كل بطاقة تحتوي على front وهو السؤال و back وهو الإجابة الدقيقة معاً في نفس الكائن) من المحتوى التالي:\n${content.slice(0, 8000)}`,
        attachments
      );
      const interaction = await runTextInteractionWithFallback({
        input,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                front: { type: 'string' },
                back: { type: 'string' },
              },
              required: ['front', 'back'],
            },
          },
        },
      });
      const rawText = extractInteractionText(interaction).trim();
      const rawCards = parseJsonOutput<any[]>(rawText, []);
      const cards = Array.isArray(rawCards)
        ? rawCards.filter((c: any) => c && (c.front || c.back)).map((c: any) => ({
            front: String(c.front || 'سؤال المراجعة'),
            back: String(c.back || '—'),
          }))
        : [];
      const formatted = cards.length
        ? cards.map((c, idx) => `${idx + 1}. س: ${c.front}\n   ج: ${c.back}`).join('\n\n')
        : rawText;
      res.json({ result: formatted, structured: cards });
      return;
    }

    if (outputType === 'mindmap') {
      const input = buildInteractionContent(
        `حوّل المحتوى التالي إلى خريطة ذهنية عربية منظمة (عنوان رئيسي وفروع واضحة):\n${content.slice(0, 8000)}`,
        attachments
      );
      const interaction = await runTextInteractionWithFallback({
        input,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              root: { type: 'string' },
              branches: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    children: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['label', 'children'],
                },
              },
            },
            required: ['root', 'branches'],
          },
        },
      });
      const rawText = extractInteractionText(interaction).trim();
      const tree = parseJsonOutput<any>(rawText, {});
      const branchesText = Array.isArray(tree?.branches)
        ? tree.branches
            .map((b: any) => `• ${b.label || 'فرع'}\n  ${(b.children || []).map((ch: string) => `- ${ch}`).join('\n  ')}`)
            .join('\n\n')
        : '';
      res.json({
        result: branchesText ? `${tree?.root || 'الخريطة الذهنية'}\n\n${branchesText}` : rawText,
        structured: tree,
      });
      return;
    }

    const input = buildInteractionContent(
      `لخّص المحتوى والمرفقات التالية في نقاط عربية واضحة ومنظمة مع استخراج أهم المفاهيم والقوانين الأساسية:\n${content.slice(0, 12000)}`,
      attachments
    );
    const interaction = await runTextInteractionWithFallback({ input });
    res.json({ result: extractInteractionText(interaction) });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'تعذر تلخيص المحتوى.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Generate structured exam questions with AI
router.post('/generate-questions', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { topic, difficulty, count, questionType } = req.body || {};
  const cleanTopic = String(topic || '').trim().slice(0, 240);
  if (!cleanTopic) {
    res.status(400).json({ error: 'موضوع الأسئلة مطلوب.' });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const cleanDifficulty = String(difficulty || 'متوسط').trim().slice(0, 40);
  const cleanType = String(questionType || 'mcq').trim().slice(0, 32);

  const numQuestions = Math.min(Math.max(Number(count) || 4, 1), 10);
  try {
    const interaction = await runTextInteractionWithFallback({
      input: `أنشئ ${numQuestions} أسئلة تعليمية للثانية باكالوريا باللغة العربية حول: "${cleanTopic}"، بمستوى صعوبة "${cleanDifficulty}"، ونوع "${cleanType}".`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              prompt: { type: 'string' },
              type: { type: 'string' },
              choices: { type: 'array', items: { type: 'string' } },
              correctAnswer: { type: 'string' },
              points: { type: 'integer' },
            },
            required: ['prompt', 'type', 'choices', 'correctAnswer', 'points'],
          },
        },
      },
    });
    const questions = parseJsonOutput<any[]>(extractInteractionText(interaction), []);
    if (!Array.isArray(questions) || questions.length === 0) {
      res.status(502).json({ error: 'لم يتم توليد أسئلة صالحة، يرجى إعادة المحاولة.' });
      return;
    }
    res.json({ questions });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'تعذر توليد الأسئلة.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Translate content
router.post('/translate', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { text, targetLanguage } = req.body || {};
  if (!text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'النص المطلوب ترجمته فارغ.' });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const cleanLang = String(targetLanguage || 'الإنجليزية').trim().slice(0, 40);
  try {
    const interaction = await runTextInteractionWithFallback({
      input: `ترجم النص التالي إلى اللغة "${cleanLang}" ترجمة دقيقة تحافظ على المصطلحات العلمية والأدبية:\n\n${text.slice(0, 6000)}`,
    });
    res.json({ translatedText: extractInteractionText(interaction) });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'تعذر الترجمة حالياً.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Text-to-Speech (TTS via audioAi v1beta)
router.post('/tts', requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = getDB();
  if (!db.platformConfig.aiSettings.allowVoiceTTS && req.user?.tier !== 1) {
    res.status(403).json({ error: 'خدمة تحويل النص إلى صوت معطلة حالياً.' });
    return;
  }
  const { text, voiceName } = req.body || {};
  if (!text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'النص مطلوب للتحويل الصوتي.' });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const safeVoice =
    typeof voiceName === 'string' && /^[A-Za-z]{2,24}$/.test(voiceName.trim()) ? voiceName.trim() : 'Kore';

  try {
    const interaction = await withAiRetry(() =>
      getAudioAiClient().interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.slice(0, 1500),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Clear, calm educational narrator',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              voice: safeVoice,
            },
          ],
        },
        store: false,
      })
    );
    const base64Audio = interaction.output_audio?.data;
    if (!base64Audio) {
      refundAiQuota(quota);
      res.status(502).json({ error: 'لم يتم إنتاج ملف صوتي من النموذج.' });
      return;
    }
    res.json({ audioBase64: base64Audio, mimeType: interaction.output_audio?.mime_type || 'audio/wav' });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'تعذر تحويل النص إلى صوت.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Speech-to-Text (STT via audioAi v1beta)
router.post('/transcribe', requireAuth, async (req: AuthenticatedRequest, res) => {
  const db = getDB();
  if (!db.platformConfig.aiSettings.allowTranscription && req.user?.tier !== 1) {
    res.status(403).json({ error: 'خدمة تفريغ الصوت معطلة حالياً.' });
    return;
  }

  const { audioBase64, mimeType } = req.body || {};
  const rawAudio = typeof audioBase64 === 'string' ? audioBase64.replace(/^data:[^;]+;base64,/, '').trim() : '';
  if (!rawAudio) {
    res.status(400).json({ error: 'البيانات الصوتية مطلوبة.' });
    return;
  }
  if (rawAudio.length > 12_000_000) {
    res.status(413).json({ error: 'حجم المقطع الصوتي يتجاوز الحد المسموح.' });
    return;
  }
  const cleanMime = normalizeAudioMime(mimeType);
  if (!AUDIO_MIMES.has(cleanMime)) {
    res.status(400).json({ error: `صيغة الصوت غير مدعومة (${cleanMime}).` });
    return;
  }

  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  try {
    const interaction = await withAiRetry(() =>
      getAudioAiClient().interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', mime_type: cleanMime, data: rawAudio },
          { type: 'text', text: 'حوّل هذا المقطع الصوتي إلى نص مكتوب واضح ودقيق.' },
        ],
        store: false,
      })
    );
    res.json({ text: extractInteractionText(interaction) });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'تعذر تفريغ الصوت إلى نص.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Smart Academy: Personalized Study Plan, Weakness Analysis & Smart Reports
router.post('/study-plan', requireAuth, async (req: AuthenticatedRequest, res) => {
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const db = getDB();
  const uid = req.user!.uid;
  const attempts = db.examAttempts.filter((a) => a.userId === uid);
  const sessions = db.studySessions.filter((s) => s.userId === uid);

  const summaryContext = {
    points: req.user!.points,
    level: req.user!.level,
    studyMinutes: req.user!.studyMinutes,
    bacTrack: req.user!.bacTrack || 'الثانية باكالوريا',
    recentExamScores: attempts.slice(-5).map((a) => ({ title: a.examTitle, score: a.score, maxScore: a.maxScore })),
    recentSubjectsStudied: sessions.slice(-10).map((s) => ({ subject: s.subject, minutes: s.minutes })),
    goalInput: String(req.body?.goal || 'رفع التحصيل العلمي والمحافظة على الورد القرآني اليومي').slice(0, 300),
  };

  try {
    const interaction = await runTextInteractionWithFallback({
      input: `بناءً على بيانات الطالب الحقيقية التالية:\n${JSON.stringify(summaryContext)}\n\nأنشئ تقريراً ذكياً وخطة مذاكرة أسبوعية مخصصة بالعربية تشمل: نقاط القوة، نقاط الضعف، دروس مراجعة مقترحة، وجدولاً عملياً لـ 7 أيام.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            strengths: { type: 'array', items: { type: 'string' } },
            weaknesses: { type: 'array', items: { type: 'string' } },
            recommendedLessons: { type: 'array', items: { type: 'string' } },
            weeklyReportSummary: { type: 'string' },
            days: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: { type: 'string' },
                  focusTopic: { type: 'string' },
                  durationMinutes: { type: 'integer' },
                  actionItem: { type: 'string' },
                },
                required: ['day', 'focusTopic', 'durationMinutes', 'actionItem'],
              },
            },
          },
          required: ['strengths', 'weaknesses', 'recommendedLessons', 'weeklyReportSummary', 'days'],
        },
      },
    });
    const plan = parseJsonOutput<Record<string, any>>(extractInteractionText(interaction), {});
    res.json({ plan });
  } catch (err: any) {
    refundAiQuota(quota);
    const mapped = resolveAiErrorResponse(err, 'تعذر توليد خطة المذاكرة الذكية.');
    res.status(mapped.status).json({ error: mapped.message });
  }
});

export default router;
