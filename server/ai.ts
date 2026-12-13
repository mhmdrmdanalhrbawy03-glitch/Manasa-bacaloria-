import { Router } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { createRateLimiter, optionalAuth, requireAuth, type AuthenticatedRequest } from './auth.ts';
import { getDB, saveDB } from './store.ts';

const router = Router();
router.use(createRateLimiter('ai', 45, 60 * 1000));

function getAiKey(): string {
  return String(process.env.MANARA_AI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
}

function getAiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = getAiKey();
  if (!apiKey) {
    throw new Error('AI_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function checkAndIncrementAiQuota(req: AuthenticatedRequest): { ok: boolean; error?: string; remaining?: number } {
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
    return { ok: false, error: `تم استهلاك الحد اليومي لاستخدام الذكاء الاصطناعي (${limit} طلب). سجل الدخول للحصول على حد أعلى.` };
  }
  db.aiUsageDaily[today][uid] = used + 1;
  saveDB(db);
  return { ok: true, remaining: limit - (used + 1) };
}

const ALLOWED_INLINE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
]);

interface AiAttachmentInput {
  name?: string;
  mimeType?: string;
  base64Data?: string;
  textContent?: string;
}

function buildMultimodalParts(promptText: string, attachments?: AiAttachmentInput[]): any[] {
  const parts: any[] = [];
  const safeList = Array.isArray(attachments) ? attachments.slice(0, 4) : [];
  let combinedText = promptText;

  for (const att of safeList) {
    if (!att || typeof att !== 'object') continue;
    const safeName = String(att.name || 'ملف_مرفق').slice(0, 120);
    let mime = String(att.mimeType || '').toLowerCase().trim();
    if (mime === 'image/jpg') mime = 'image/jpeg';

    const rawB64 = typeof att.base64Data === 'string' ? att.base64Data.replace(/^data:[^;]+;base64,/, '').trim() : '';
    if (rawB64 && rawB64.length <= 8_500_000) {
      if (ALLOWED_INLINE_MIMES.has(mime)) {
        parts.push({ inlineData: { mimeType: mime, data: rawB64 } });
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

  parts.push({ text: combinedText || 'يرجى فحص المرفقات والإجابة بوضوح.' });
  return parts;
}

// Central AI Assistant, Technical Support, In-Lesson, In-Exam, Quran & Tafsir Scholar
router.post('/chat', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const { message, mode, contextText, attachments } = req.body || {};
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

  const modeInstructions: Record<string, string> = {
    central: `${db.platformConfig.aiSettings.systemDirective} ساعد المستخدم في التنقل والبحث والفهم وتحليل الصور والملفات عبر كافة أقسام المنصة.`,
    support: 'أنت مهندس الدعم الفني الذكي في منصة المنارة الشاملة. حلل لقطات الشاشة والصور والملفات المرفقة بدقة، وشخص المشكلة التقنية أو الأكاديمية، وقدّم خطوات حل واضحة ومباشرة باللغة العربية.',
    lesson: 'أنت معلم ذكي داخل الدرس التعليمي. اشرح المفاهيم والصور والملفات الدراسية بأمثلة مبسطة، واربطها بخرائط ذهنية أو بطاقات مراجعة.',
    exam: 'أنت مساعد داخل قاعة الامتحان: اشرح صياغة السؤال والمفاهيم الأساسية والتوجيه العلمي دون إعطاء الإجابة المباشرة للسؤال الاختباري.',
    quran: 'أنت باحث في علوم القرآن والتفسير. استند حصراً إلى كتب التفسير الموثوقة (ابن كثير، الطبري، السعدي، القرطبي) واذكر المرجع بوضوح.',
  };

  try {
    const promptText = contextText
      ? `السياق الحالي:\n${String(contextText).slice(0, 4000)}\n\nطلب المستخدم:\n${msgStr || 'يرجى فحص الملفات أو الصور المرفقة وتقديم المساعدة.'}`
      : (msgStr || 'يرجى فحص الملفات أو الصور المرفقة وتقديم المساعدة.');

    const parts = buildMultimodalParts(promptText, attachments);
    const hasBinaryMedia = parts.some((p) => Boolean(p.inlineData));

    const response = await getAiClient().models.generateContent({
      model: hasBinaryMedia ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction: modeInstructions[mode] || modeInstructions.central,
      },
    });
    res.json({ reply: response.text || '', remainingQuota: quota.remaining });
  } catch (err: any) {
    if (err?.message === 'AI_KEY_MISSING') {
      res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي غير مضبوط على الخادم حالياً.' });
      return;
    }
    res.status(500).json({ error: 'حدث خطأ أثناء الاتصال بنموذج الذكاء الاصطناعي.', details: err?.message });
  }
});

// Summarize text/file or generate mindmap / flashcards
router.post('/summarize', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const rawContent = req.body?.content ?? req.body?.text ?? '';
  const attachments = req.body?.attachments as AiAttachmentInput[] | undefined;
  const outputType = req.body?.outputType ?? req.body?.style ?? 'summary';
  const hasAttachments = Array.isArray(attachments) && attachments.length > 0;
  if ((!rawContent || typeof rawContent !== 'string' || !rawContent.trim()) && !hasAttachments) {
    res.status(400).json({ error: 'المحتوى أو الملف المطلوب تلخيصه غير موجود.' });
    return;
  }
  const content = String(rawContent || '');

  try {
    if (outputType === 'flashcards') {
      const parts = buildMultimodalParts(
        `أنشئ 5 بطاقات تعليمية عربية (كل بطاقة تحتوي على front وهو السؤال و back وهو الإجابة معاً في نفس الكائن) من المحتوى التالي:\n${content.slice(0, 8000)}`,
        attachments
      );
      const response = await getAiClient().models.generateContent({
        model: parts.some((p) => Boolean(p.inlineData)) ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
              },
              required: ['front', 'back'],
            },
          },
        },
      });
      const rawCards = JSON.parse((response.text || '[]').trim());
      const cards = Array.isArray(rawCards)
        ? rawCards.filter((c: any) => c && (c.front || c.back)).map((c: any) => ({
            front: String(c.front || 'سؤال المراجعة'),
            back: String(c.back || '—'),
          }))
        : [];
      const formatted = cards.length
        ? cards.map((c, idx) => `${idx + 1}. س: ${c.front}\n   ج: ${c.back}`).join('\n\n')
        : String(response.text || '');
      res.json({ result: formatted, structured: cards });
      return;
    }

    if (outputType === 'mindmap') {
      const parts = buildMultimodalParts(
        `حوّل المحتوى التالي إلى خريطة ذهنية عربية منظمة (عنوان رئيسي وفروع):\n${content.slice(0, 8000)}`,
        attachments
      );
      const response = await getAiClient().models.generateContent({
        model: parts.some((p) => Boolean(p.inlineData)) ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              root: { type: Type.STRING },
              branches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    children: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['label', 'children'],
                },
              },
            },
            required: ['root', 'branches'],
          },
        },
      });
      const tree = JSON.parse((response.text || '{}').trim());
      const branchesText = Array.isArray(tree?.branches)
        ? tree.branches
            .map((b: any) => `• ${b.label || 'فرع'}\n  ${(b.children || []).map((ch: string) => `- ${ch}`).join('\n  ')}`)
            .join('\n\n')
        : '';
      res.json({ result: `${tree?.root || 'الخريطة الذهنية'}\n\n${branchesText}`, structured: tree });
      return;
    }

    const parts = buildMultimodalParts(
      `لخّص المحتوى والمرفقات التالية في نقاط عربية واضحة ومنظمة مع استخراج أهم المفاهيم:\n${content.slice(0, 12000)}`,
      attachments
    );
    const response = await getAiClient().models.generateContent({
      model: parts.some((p) => Boolean(p.inlineData)) ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen',
      contents: { parts },
    });
    res.json({ result: response.text || '' });
  } catch (err: any) {
    res.status(500).json({ error: 'تعذر تلخيص المحتوى.', details: err?.message });
  }
});

// Generate structured exam questions with AI
router.post('/generate-questions', requireAuth, async (req: AuthenticatedRequest, res) => {
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const { topic, difficulty, count, questionType } = req.body || {};
  if (!topic) {
    res.status(400).json({ error: 'موضوع الأسئلة مطلوب.' });
    return;
  }

  const numQuestions = Math.min(Math.max(Number(count) || 4, 1), 10);
  try {
    const response = await getAiClient().models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `أنشئ ${numQuestions} أسئلة تعليمية باللغة العربية حول: "${topic}"، بمستوى صعوبة "${difficulty || 'متوسط'}"، ونوع "${questionType || 'mcq'}".`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              prompt: { type: Type.STRING },
              type: { type: Type.STRING },
              choices: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctAnswer: { type: Type.STRING },
              points: { type: Type.INTEGER },
            },
          },
        },
      },
    });
    res.json({ questions: JSON.parse((response.text || '[]').trim()) });
  } catch (err: any) {
    res.status(500).json({ error: 'تعذر توليد الأسئلة.', details: err?.message });
  }
});

// Translate content
router.post('/translate', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const { text, targetLanguage } = req.body || {};
  if (!text) {
    res.status(400).json({ error: 'النص المطلوب ترجمته فارغ.' });
    return;
  }
  try {
    const response = await getAiClient().models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `ترجم النص التالي إلى اللغة "${targetLanguage || 'الإنجليزية'}" ترجمة دقيقة تحافظ على المصطلحات العلمية:\n\n${String(text).slice(0, 6000)}`,
    });
    res.json({ translatedText: response.text || '' });
  } catch (err: any) {
    res.status(500).json({ error: 'تعذر الترجمة حالياً.', details: err?.message });
  }
});

// Text-to-Speech (TTS)
router.post('/tts', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const db = getDB();
  if (!db.platformConfig.aiSettings.allowVoiceTTS && req.user?.tier !== 1) {
    res.status(403).json({ error: 'خدمة تحويل النص إلى صوت معطلة حالياً.' });
    return;
  }
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const { text, voiceName } = req.body || {};
  if (!text || typeof text !== 'string') {
    res.status(400).json({ error: 'النص مطلوب للتحويل الصوتي.' });
    return;
  }

  try {
    const response = await getAiClient('v1beta').models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: text.slice(0, 1500),
              speechMetadata: { style: 'Clear, calm educational narrator' },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' },
          },
        },
      },
    });
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'لم يتم إنتاج ملف صوتي من النموذج.' });
      return;
    }
    res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
  } catch (err: any) {
    res.status(500).json({ error: 'تعذر تحويل النص إلى صوت.', details: err?.message });
  }
});

// Speech-to-Text (STT)
router.post('/transcribe', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const db = getDB();
  if (!db.platformConfig.aiSettings.allowTranscription && req.user?.tier !== 1) {
    res.status(403).json({ error: 'خدمة تفريغ الصوت معطلة حالياً.' });
    return;
  }
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const { audioBase64, mimeType } = req.body || {};
  if (!audioBase64) {
    res.status(400).json({ error: 'البيانات الصوتية مطلوبة.' });
    return;
  }
  try {
    const response = await getAiClient().models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          { inlineData: { mimeType: mimeType || 'audio/webm', data: audioBase64 } },
          { text: 'حوّل هذا المقطع الصوتي إلى نص مكتوب واضح ودقيق.' },
        ],
      },
    });
    res.json({ text: response.text || '' });
  } catch (err: any) {
    res.status(500).json({ error: 'تعذر تفريغ الصوت إلى نص.', details: err?.message });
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
    recentExamScores: attempts.slice(-5).map((a) => ({ title: a.examTitle, score: a.score, maxScore: a.maxScore })),
    recentSubjectsStudied: sessions.slice(-10).map((s) => ({ subject: s.subject, minutes: s.minutes })),
    goalInput: req.body?.goal || 'رفع التحصيل العلمي والمحافظة على الورد القرآني اليومي',
  };

  try {
    const response = await getAiClient().models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `بناءً على بيانات الطالب الحقيقية التالية:\n${JSON.stringify(summaryContext)}\n\nأنشئ تقريراً ذكياً وخطة مذاكرة أسبوعية مخصصة بالعربية تشمل: نقاط القوة، نقاط الضعف، دروس مراجعة مقترحة، وجدولاً عملياً لـ 7 أيام.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
            recommendedLessons: { type: Type.ARRAY, items: { type: Type.STRING } },
            weeklyReportSummary: { type: Type.STRING },
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.STRING },
                  focusTopic: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  actionItem: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });
    res.json({ plan: JSON.parse((response.text || '{}').trim()) });
  } catch (err: any) {
    res.status(500).json({ error: 'تعذر توليد خطة المذاكرة الذكية.', details: err?.message });
  }
});

export default router;
