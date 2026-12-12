import { Router } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import { createRateLimiter, optionalAuth, requireAuth, type AuthenticatedRequest } from './auth.ts';
import { getDB, saveDB } from './store.ts';

const router = Router();
router.use(createRateLimiter('ai', 45, 60 * 1000));

const SERVER_AI_KEY = process.env.MANARA_AI_API_KEY || process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({
  apiKey: SERVER_AI_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: SERVER_AI_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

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

// Central AI Assistant, In-Lesson, In-Exam, Quran & Tafsir Scholar
router.post('/chat', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const quota = checkAndIncrementAiQuota(req);
  if (!quota.ok) {
    res.status(429).json({ error: quota.error });
    return;
  }

  const { message, mode, contextText } = req.body || {};
  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'نص الرسالة مطلوب.' });
    return;
  }

  const db = getDB();
  if (mode === 'exam' && !db.platformConfig.aiSettings.allowInExams && req.user?.tier !== 1) {
    res.status(403).json({ error: 'تم إيقاف المساعد الذكي داخل الامتحانات من قِبل الإدارة.' });
    return;
  }

  const modeInstructions: Record<string, string> = {
    central: `${db.platformConfig.aiSettings.systemDirective} ساعد المستخدم في التنقل والبحث والفهم عبر كافة أقسام المنصة.`,
    lesson: 'أنت معلم ذكي داخل الدرس التعليمي. اشرح المفاهيم بأمثلة مبسطة، واربطها بخرائط ذهنية أو بطاقات مراجعة.',
    exam: 'أنت مساعد داخل قاعة الامتحان: اشرح صياغة السؤال والمفاهيم الأساسية والتوجيه العلمي دون إعطاء الإجابة المباشرة للسؤال الاختباري.',
    quran: 'أنت باحث في علوم القرآن والتفسير. استند حصراً إلى كتب التفسير الموثوقة (ابن كثير، الطبري، السعدي، القرطبي) واذكر المرجع بوضوح.',
  };

  try {
    const prompt = contextText
      ? `السياق الحالي:\n${String(contextText).slice(0, 4000)}\n\nسؤال المستخدم:\n${message}`
      : message;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: modeInstructions[mode] || modeInstructions.central,
      },
    });
    res.json({ reply: response.text || '', remainingQuota: quota.remaining });
  } catch (err: any) {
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

  const rawContent = req.body?.content ?? req.body?.text;
  const outputType = req.body?.outputType ?? req.body?.style ?? 'summary';
  if (!rawContent || typeof rawContent !== 'string') {
    res.status(400).json({ error: 'المحتوى المطلوب تلخيصه غير موجود.' });
    return;
  }
  const content = rawContent;

  try {
    if (outputType === 'flashcards') {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `أنشئ 5 بطاقات تعليمية عربية (كل بطاقة تحتوي على front وهو السؤال و back وهو الإجابة معاً في نفس الكائن) من النص التالي:\n${content.slice(0, 8000)}`,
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
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `حوّل النص التالي إلى خريطة ذهنية عربية منظمة (عنوان رئيسي وفروع):\n${content.slice(0, 8000)}`,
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `لخّص النص التالي في نقاط واضحة ومنظمة مع استخراج أهم المفاهيم:\n${content.slice(0, 12000)}`,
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
    const response = await ai.models.generateContent({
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
    const response = await ai.models.generateContent({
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
    const response = await ttsAi.models.generateContent({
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
    const response = await ai.models.generateContent({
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
    const response = await ai.models.generateContent({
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
