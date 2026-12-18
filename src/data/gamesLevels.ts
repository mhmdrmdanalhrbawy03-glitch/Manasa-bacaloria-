export interface QuizQuestion {
  id: string;
  category: string;
  difficulty: 1 | 2 | 3;
  prompt: string;
  choices: string[];
  answer: string;
  mode?: 'text' | 'image' | 'sound';
  visualHint?: 'triangle' | 'square' | 'hexagon';
}

export interface CampaignStage {
  id: number;
  world: string;
  title: string;
  subtitle: string;
  difficulty: 1 | 2 | 3;
  questionCount: number;
  timePerQuestion: number;
  xpReward: number;
  accent: string;
}

export interface MemoryLevelConfig {
  level: number;
  label: string;
  cols: 4 | 5;
  symbols: string[];
  xp: number;
}

export interface MazeLevelConfig {
  level: number;
  name: string;
  size: number;
  grid: number[][]; // 0 = path, 1 = wall, 2 = exit, 3 = star
  xp: number;
}

export interface WordPuzzleItem {
  level: number;
  scrambled: string;
  answers: string[];
  hint: string;
  xp: number;
}

export interface NumberPuzzleItem {
  level: number;
  seq: string;
  answer: number;
  hint: string;
  xp: number;
}

export interface MathProblem {
  text: string;
  answer: number;
  choices: number[];
}

export const QUIZ_BANK: QuizQuestion[] = [
  // Islamic & Quran (diff 1-3)
  { id: 'q1', category: 'علوم إسلامية', difficulty: 1, prompt: 'ما هي أطول سورة في القرآن الكريم؟', choices: ['آل عمران', 'البقرة', 'النساء', 'المائدة'], answer: 'البقرة' },
  { id: 'q2', category: 'علوم إسلامية', difficulty: 1, prompt: 'كم عدد أجزاء القرآن الكريم؟', choices: ['20 جزءاً', '25 جزءاً', '30 جزءاً', '60 جزءاً'], answer: '30 جزءاً' },
  { id: 'q3', category: 'علوم إسلامية', difficulty: 1, prompt: 'ما هي السورة التي تُعرف بقلب القرآن؟', choices: ['يس', 'الرحمن', 'الملك', 'الكهف'], answer: 'يس' },
  { id: 'q4', category: 'علوم إسلامية', difficulty: 1, prompt: 'كم عدد سور القرآن الكريم؟', choices: ['110 سورة', '112 سورة', '114 سورة', '116 سورة'], answer: '114 سورة' },
  { id: 'q5', category: 'علوم إسلامية', difficulty: 2, prompt: 'ما هي السورة التي لا تبدأ بالبسملة؟', choices: ['الأنفال', 'التوبة', 'النمل', 'الرعد'], answer: 'التوبة' },
  { id: 'q6', category: 'علوم إسلامية', difficulty: 2, prompt: 'في أي عام هجري وقعت غزوة بدر الكبرى؟', choices: ['1 هـ', '2 هـ', '3 هـ', '5 هـ'], answer: '2 هـ' },
  { id: 'q7', category: 'علوم إسلامية', difficulty: 2, prompt: 'من هو الصحابي الذي لقّب بسيف الله المسلول؟', choices: ['علي بن أبي طالب', 'خالد بن الوليد', 'سعد بن أبي وقاص', 'عمرو بن العاص'], answer: 'خالد بن الوليد' },
  { id: 'q8', category: 'علوم إسلامية', difficulty: 3, prompt: 'ما اسم السورة التي ذُكرت فيها البسملة مرتين؟', choices: ['الكهف', 'النمل', 'القصص', 'سبأ'], answer: 'النمل' },
  { id: 'q9', category: 'علوم إسلامية', difficulty: 3, prompt: 'كم استغرقت نزول رسالة القرآن الكريم تقريباً؟', choices: ['13 سنة', '18 سنة', '23 سنة', '30 سنة'], answer: '23 سنة' },

  // Mathematics (diff 1-3)
  { id: 'm1', category: 'رياضيات', difficulty: 1, prompt: 'ما ناتج: 12 × 8 − 6؟', choices: ['88', '90', '92', '96'], answer: '90' },
  { id: 'm2', category: 'رياضيات', difficulty: 1, prompt: 'ما قيمة الجذر التربيعي للعدد 144؟', choices: ['11', '12', '13', '14'], answer: '12' },
  { id: 'm3', category: 'رياضيات', difficulty: 1, prompt: 'مجموع زوايا المثلث الداخلية يساوي:', choices: ['90°', '180°', '270°', '360°'], answer: '180°' },
  { id: 'm4', category: 'رياضيات', difficulty: 2, prompt: 'ما مشتقة الدالة f(x) = x³ + 2x؟', choices: ['3x² + 2', 'x² + 2', '3x + 2', '2x³ + 2'], answer: '3x² + 2' },
  { id: 'm5', category: 'رياضيات', difficulty: 2, prompt: 'ما قيمة cos(0)؟', choices: ['0', '1', '-1', '0.5'], answer: '1' },
  { id: 'm6', category: 'رياضيات', difficulty: 2, prompt: 'إذا كان 2x + 5 = 17، فما قيمة x؟', choices: ['5', '6', '7', '8'], answer: '6' },
  { id: 'm7', category: 'رياضيات', difficulty: 3, prompt: 'ما قيمة ln(e³)؟', choices: ['1', 'e', '3', '9'], answer: '3' },
  { id: 'm8', category: 'رياضيات', difficulty: 3, prompt: 'ما هي النهاية lim (sin x / x) عندما x → 0؟', choices: ['0', '1', '∞', 'غير موجودة'], answer: '1' },
  { id: 'm9', category: 'رياضيات', difficulty: 3, prompt: 'في مجموعة الأعداد العقدية، ما قيمة i²؟', choices: ['1', '-1', '0', 'i'], answer: '-1' },

  // Visual & Sound Challenges
  { id: 'v1', category: 'رياضيات', difficulty: 1, mode: 'image', visualHint: 'triangle', prompt: 'كم عدد أضلاع الشكل الظاهر أمامك؟', choices: ['3 أضلاع', '4 أضلاع', '5 أضلاع', '6 أضلاع'], answer: '3 أضلاع' },
  { id: 'v2', category: 'رياضيات', difficulty: 1, mode: 'image', visualHint: 'square', prompt: 'ما مجموع الزوايا الداخلية لهذا الشكل؟', choices: ['180°', '270°', '360°', '540°'], answer: '360°' },
  { id: 'v3', category: 'رياضيات', difficulty: 2, mode: 'image', visualHint: 'hexagon', prompt: 'ما اسم هذا المضلع المنتظم؟', choices: ['خماسي', 'سداسي', 'سباعي', 'ثماني'], answer: 'سداسي' },
  { id: 'snd1', category: 'فيزياء وكيمياء', difficulty: 2, mode: 'sound', prompt: 'استمع للنغمتين: أي نغمة ذات تردد أعلى؟', choices: ['النغمة الأولى', 'النغمة الثانية', 'متساويتان', 'لا يمكن التمييز'], answer: 'النغمة الثانية' },

  // Physics & Chemistry (diff 1-3)
  { id: 'p1', category: 'فيزياء وكيمياء', difficulty: 1, prompt: 'ما هي وحدة قياس القوة في النظام العالمي؟', choices: ['الجول', 'الواط', 'النيوتن', 'الباسكال'], answer: 'النيوتن' },
  { id: 'p2', category: 'فيزياء وكيمياء', difficulty: 1, prompt: 'ما الرمز الكيميائي لعنصر الأكسجين؟', choices: ['Ox', 'O', 'Og', 'On'], answer: 'O' },
  { id: 'p3', category: 'فيزياء وكيمياء', difficulty: 1, prompt: 'الماء النقي درجة غليانه عند الضغط العادي:', choices: ['90°C', '100°C', '110°C', '120°C'], answer: '100°C' },
  { id: 'p4', category: 'فيزياء وكيمياء', difficulty: 2, prompt: 'حسب قانون أوم، التوتر الكهربائي U يساوي:', choices: ['R / I', 'R × I', 'I / R', 'P × R'], answer: 'R × I' },
  { id: 'p5', category: 'فيزياء وكيمياء', difficulty: 2, prompt: 'قيمة pH للوسط المحايد عند 25°C تساوي:', choices: ['5', '6', '7', '8'], answer: '7' },
  { id: 'p6', category: 'فيزياء وكيمياء', difficulty: 2, prompt: 'وحدة قياس التردد (Frequency) هي:', choices: ['الهرتز (Hz)', 'الفولت (V)', 'الأمبير (A)', 'الأوم (Ω)'], answer: 'الهرتز (Hz)' },
  { id: 'p7', category: 'فيزياء وكيمياء', difficulty: 3, prompt: 'الطاقة الحركية لجسم كتلته m وسرعته v تُحسب بـ:', choices: ['mv', '½mv²', 'mgh', 'mv²'], answer: '½mv²' },
  { id: 'p8', category: 'فيزياء وكيمياء', difficulty: 3, prompt: 'سرعة الضوء في الفراغ تساوي تقريباً:', choices: ['3×10⁶ m/s', '3×10⁷ m/s', '3×10⁸ m/s', '3×10⁹ m/s'], answer: '3×10⁸ m/s' },
  { id: 'p9', category: 'فيزياء وكيمياء', difficulty: 3, prompt: 'أي جسيم في الذرة يحمل شحنة سالبة؟', choices: ['البروتون', 'النيوترون', 'الإلكترون', 'النواة'], answer: 'الإلكترون' },

  // Life Sciences & General Knowledge (diff 1-3)
  { id: 's1', category: 'علوم الحياة والأرض', difficulty: 1, prompt: 'ما هو العضو المسؤول عن ضخ الدم في جسم الإنسان؟', choices: ['الرئة', 'القلب', 'الكبد', 'الكلية'], answer: 'القلب' },
  { id: 's2', category: 'علوم الحياة والأرض', difficulty: 1, prompt: 'العملية التي يصنع بها النبات غذاءه بضوء الشمس تُسمى:', choices: ['التنفس', 'التركيب الضوئي', 'التخمر', 'الانقسام'], answer: 'التركيب الضوئي' },
  { id: 's3', category: 'علوم الحياة والأرض', difficulty: 2, prompt: 'أين توجد المادة الوراثية ADN داخل الخلية حقيقية النواة؟', choices: ['الغشاء', 'النواة', 'السيتوبلازم', 'الريبوزوم'], answer: 'النواة' },
  { id: 's4', category: 'علوم الحياة والأرض', difficulty: 2, prompt: 'الوحدة الأساسية للتركيب في الكائنات الحية هي:', choices: ['الأنسجة', 'الخلية', 'العضو', 'الجزيء'], answer: 'الخلية' },
  { id: 's5', category: 'علوم الحياة والأرض', difficulty: 3, prompt: 'أي عضي خلوي يُعد مركز إنتاج الطاقة (ATP)؟', choices: ['الميتوكوندريا', 'جهاز غولجي', 'الفجوة', 'النوية'], answer: 'الميتوكوندريا' },

  // Arabic Language & History (diff 1-3)
  { id: 'a1', category: 'ثقافة ولغة عربية', difficulty: 1, prompt: 'كم عدد حروف اللغة العربية؟', choices: ['26', '27', '28', '29'], answer: '28' },
  { id: 'a2', category: 'ثقافة ولغة عربية', difficulty: 1, prompt: 'إعراب الفاعل في الجملة الفعلية دائماً:', choices: ['منصوب', 'مرفوع', 'مجرور', 'مجزوم'], answer: 'مرفوع' },
  { id: 'a3', category: 'ثقافة ولغة عربية', difficulty: 2, prompt: 'من مؤلف كتاب "مقدمة ابن خلدون"؟', choices: ['المتنبي', 'ابن خلدون', 'الجاحظ', 'ابن سينا'], answer: 'ابن خلدون' },
  { id: 'a4', category: 'ثقافة ولغة عربية', difficulty: 2, prompt: 'أي من الآتي من الأسماء الخمسة؟', choices: ['قلم', 'أبو', 'بيت', 'كتاب'], answer: 'أبو' },
  { id: 'a5', category: 'ثقافة ولغة عربية', difficulty: 3, prompt: 'في أي سنة تأسست جامعة القرويين بفاس؟', choices: ['759 م', '859 م', '959 م', '1059 م'], answer: '859 م' },
  { id: 'a6', category: 'ثقافة ولغة عربية', difficulty: 3, prompt: 'من يُلقب بأمير الشعراء؟', choices: ['حافظ إبراهيم', 'أحمد شوقي', 'نزار قباني', 'المتنبي'], answer: 'أحمد شوقي' },
];

const WORLD_DEFS = [
  { name: 'عالم الانطلاق', accent: 'from-blue-600 to-sky-500', diff: 1 as const },
  { name: 'عالم العلوم والتقنية', accent: 'from-emerald-600 to-teal-500', diff: 2 as const },
  { name: 'عالم التحدي والمنطق', accent: 'from-violet-600 to-indigo-500', diff: 2 as const },
  { name: 'قمة النخبة', accent: 'from-amber-600 to-orange-500', diff: 3 as const },
];

const STAGE_TITLES = [
  'بوابة المعرفة', 'رحلة الأوائل', 'شرارة الفهم', 'تحدي الذاكرة', 'ميزان العقل', 'طريق التفوق', 'مرصد العلوم', 'قاعة الفرسان', 'جسر النجاح',
  'مختبر الفيزياء', 'أسرار الرياضيات', 'واحة القرآن', 'قلعة المنطق', 'منارة الإتقان', 'مسار النجوم', 'درب العلماء', 'محطة التحليل', 'ساحة البرهان',
  'الشفرة الذهنية', 'العقل السريع', 'لغز التفاعل', 'فلك الأعداد', 'ميدان البلاغة', 'بوصلة التركيز', 'اختبار الجدارة', 'خطوة نحو القمة', 'رواد الباكالوريا',
  'تحدي الأساطير', 'عرش المعرفة', 'قمة الحساب', 'ذروة الفيزياء', 'نخبة البيان', 'حكيم المنارة', 'السباق الأخير', 'أسطورة الأبطال', 'تاج التفوق',
];

export const CAMPAIGN_STAGES: CampaignStage[] = STAGE_TITLES.map((title, idx) => {
  const worldIdx = Math.min(WORLD_DEFS.length - 1, Math.floor(idx / 9));
  const world = WORLD_DEFS[worldIdx];
  return {
    id: idx + 1,
    world: world.name,
    title,
    subtitle: `تحدٍ ${world.diff === 1 ? 'تأسيسي' : world.diff === 2 ? 'متوسط' : 'متقدم'} لتنمية السرعة والدقة في ${world.name}.`,
    difficulty: world.diff,
    questionCount: idx < 8 ? 5 : idx < 22 ? 6 : 8,
    timePerQuestion: idx < 12 ? 22 : idx < 24 ? 18 : 15,
    xpReward: 40 + idx * 8,
    accent: world.accent,
  };
});

const MEMORY_SYMBOL_POOL = [
  '📐', '🔬', '📚', '💡', '🧭', '⚛️', '🌍', '🏆',
  '🎯', '🚀', '⚡', '🧠', '🌙', '⭐', '🎨', '🔭',
  '🧪', '📊', '🔑', '🧩', '🏅', '💎', '🌱', '🕊️',
];

export const MEMORY_LEVELS: MemoryLevelConfig[] = Array.from({ length: 32 }, (_, i) => {
  const level = i + 1;
  const pairCount = level <= 10 ? 6 : level <= 22 ? 8 : 10;
  const cols: 4 | 5 = pairCount === 10 ? 5 : 4;
  const rotated = [...MEMORY_SYMBOL_POOL.slice(i % 10), ...MEMORY_SYMBOL_POOL];
  const symbols = Array.from(new Set(rotated)).slice(0, pairCount);
  return {
    level,
    label: `مرحلة ${level}`,
    cols,
    symbols,
    xp: 25 + level * 4,
  };
});

function buildMazeGrid(seed: number, size = 6): number[][] {
  const grid = Array.from({ length: size }, () => Array(size).fill(1));
  let r = 0;
  let c = 0;
  const pathCells: Array<[number, number]> = [[0, 0]];
  grid[0][0] = 0;
  let rng = (seed * 9301 + 49297) % 233280;
  const nextRand = () => {
    rng = (rng * 9301 + 49297) % 233280;
    return rng / 233280;
  };
  while (r < size - 1 || c < size - 1) {
    if (r === size - 1) c += 1;
    else if (c === size - 1) r += 1;
    else if (nextRand() < 0.5) r += 1;
    else c += 1;
    grid[r][c] = 0;
    pathCells.push([r, c]);
  }
  const openChance = Math.max(0.28, 0.56 - seed * 0.008);
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      if (grid[i][j] === 1 && nextRand() < openChance) {
        grid[i][j] = 0;
      }
    }
  }
  if (pathCells.length >= 4) {
    const s1 = pathCells[Math.floor(pathCells.length / 3)];
    const s2 = pathCells[Math.floor((pathCells.length * 2) / 3)];
    grid[s1[0]][s1[1]] = 3;
    grid[s2[0]][s2[1]] = 3;
  }
  grid[0][0] = 0;
  grid[size - 1][size - 1] = 2;
  return grid;
}

export const MAZE_LEVELS: MazeLevelConfig[] = Array.from({ length: 32 }, (_, i) => {
  const size = 6;
  return {
    level: i + 1,
    name: `متاهة المنارة #${i + 1}`,
    size,
    grid: buildMazeGrid(i + 1, size),
    xp: 35 + i * 5,
  };
});

const WORD_DEFS: Array<{ word: string; hint: string }> = [
  { word: 'رياضيات', hint: 'علم الأعداد والمعادلات' },
  { word: 'فيزياء', hint: 'علم الحركة والطاقة' },
  { word: 'كيمياء', hint: 'علم العناصر والتفاعلات' },
  { word: 'تفوق', hint: 'نتيجة الاجتهاد والمثابرة' },
  { word: 'منارة', hint: 'ترشد السفن وطلبة العلم' },
  { word: 'معادلة', hint: 'تساوي بين طرفين رياضيين' },
  { word: 'باكالوريا', hint: 'الشهادة الثانوية الكبرى' },
  { word: 'تفسير', hint: 'شرح معاني الآيات الكريمة' },
  { word: 'بلاغة', hint: 'فن التعبير العربي الرفيع' },
  { word: 'فلسفة', hint: 'علم التفكير والنقد' },
  { word: 'تاريخ', hint: 'دراسة أحداث الماضي' },
  { word: 'جغرافيا', hint: 'علم الأرض والخرائط' },
  { word: 'مذاكرة', hint: 'مراجعة الدروس بتركيز' },
  { word: 'مختبر', hint: 'مكان التجارب العلمية' },
  { word: 'ذرة', hint: 'أصغر وحدة في العنصر' },
  { word: 'خلية', hint: 'الوحدة الأساسية للكائن الحي' },
  { word: 'جاذبية', hint: 'قوة تجذب الأجسام نحو الأرض' },
  { word: 'مصباح', hint: 'رمز الفكرة الساطعة' },
  { word: 'برهان', hint: 'دليل منطقي لإثبات نظرية' },
  { word: 'نجاح', hint: 'غاية كل طالب مجتهد' },
  { word: 'قراءة', hint: 'مفتاح اكتساب المعرفة' },
  { word: 'حكمة', hint: 'وضع الشيء في موضعه الصحيح' },
  { word: 'تركيز', hint: 'توجيه الانتباه نحو الهدف' },
  { word: 'ابتكار', hint: 'إبداع أفكار وحلول جديدة' },
  { word: 'طاقة', hint: 'القدرة على إنجاز شغل' },
  { word: 'نواة', hint: 'مركز الذرة والخلية' },
  { word: 'مثلث', hint: 'شكل هندسي بثلاثة أضلاع' },
  { word: 'دائرة', hint: 'مجموعة نقاط متساوية البعد' },
  { word: 'مجرة', hint: 'تجمع هائل من النجوم' },
  { word: 'إيمان', hint: 'تصديق بالقلب وعمل' },
  { word: 'أمانة', hint: 'خلق رفيع يعني حفظ الحقوق' },
  { word: 'مثابرة', hint: 'الاستمرار رغم الصعوبات' },
];

function scrambleWord(word: string, seed: number): string {
  const chars = Array.from(word);
  if (chars.length <= 2) return chars.reverse().join(' ');
  const out = [...chars];
  for (let i = out.length - 1; i > 0; i--) {
    const j = (seed * 7 + i * 3) % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  if (out.join('') === word) {
    out.reverse();
  }
  return out.join(' - ');
}

export const WORD_PUZZLES: WordPuzzleItem[] = WORD_DEFS.map((item, idx) => ({
  level: idx + 1,
  scrambled: scrambleWord(item.word, idx + 1),
  answers: [item.word, item.word.replace('ة', 'ه'), item.word.replace('أ', 'ا')],
  hint: item.hint,
  xp: 20 + idx * 2,
}));

export const NUMBER_PUZZLES: NumberPuzzleItem[] = Array.from({ length: 32 }, (_, i) => {
  const level = i + 1;
  if (i % 4 === 0) {
    const step = 2 + (i % 7);
    const start = 3 + i;
    return {
      level,
      seq: `${start}, ${start + step}, ${start + step * 2}, ${start + step * 3}, ؟`,
      answer: start + step * 4,
      hint: `متتالية حسابية بزيادة +${step} في كل حد`,
      xp: 20 + level * 2,
    };
  }
  if (i % 4 === 1) {
    const start = 1 + (i % 4);
    return {
      level,
      seq: `${start}, ${start * 2}, ${start * 4}, ${start * 8}, ؟`,
      answer: start * 16,
      hint: 'كل حد يساوي ضعف الحد السابق (×2)',
      xp: 22 + level * 2,
    };
  }
  if (i % 4 === 2) {
    const base = 1 + Math.floor(i / 4);
    return {
      level,
      seq: `${base * base}, ${(base + 1) ** 2}, ${(base + 2) ** 2}, ${(base + 3) ** 2}, ؟`,
      answer: (base + 4) ** 2,
      hint: 'متتالية مربعات الأعداد الطبيعية المتتالية',
      xp: 25 + level * 2,
    };
  }
  const a = 2 + (i % 5);
  const b = a + 3;
  const c = a + b;
  const d = b + c;
  return {
    level,
    seq: `${a}, ${b}, ${c}, ${d}, ؟`,
    answer: c + d,
    hint: 'كل حد يساوي مجموع الحدين السابقين له',
    xp: 26 + level * 2,
  };
});

export function generateMathProblemForLevel(level: number): MathProblem {
  const lv = Math.max(1, Math.min(32, Math.floor(level || 1)));
  const maxN = 8 + lv * 3;
  let a = Math.floor(Math.random() * maxN) + 2;
  let b = Math.floor(Math.random() * Math.max(4, Math.floor(maxN * 0.7))) + 2;
  let text = '';
  let answer = 0;

  if (lv <= 8) {
    if (Math.random() < 0.5) {
      text = `${a} + ${b} = ?`;
      answer = a + b;
    } else {
      if (b > a) [a, b] = [b, a];
      text = `${a} − ${b} = ?`;
      answer = a - b;
    }
  } else if (lv <= 20) {
    const roll = Math.random();
    if (roll < 0.4) {
      const m1 = Math.floor(Math.random() * (6 + Math.floor(lv / 2))) + 2;
      const m2 = Math.floor(Math.random() * 11) + 2;
      text = `${m1} × ${m2} = ?`;
      answer = m1 * m2;
    } else if (roll < 0.7) {
      text = `${a} + ${b} = ?`;
      answer = a + b;
    } else {
      if (b > a) [a, b] = [b, a];
      text = `${a} − ${b} = ?`;
      answer = a - b;
    }
  } else {
    const roll = Math.random();
    if (roll < 0.35) {
      const div = Math.floor(Math.random() * 10) + 2;
      const q = Math.floor(Math.random() * 14) + 2;
      text = `${div * q} ÷ ${div} = ?`;
      answer = q;
    } else if (roll < 0.7) {
      const m1 = Math.floor(Math.random() * 15) + 4;
      const m2 = Math.floor(Math.random() * 12) + 3;
      text = `${m1} × ${m2} = ?`;
      answer = m1 * m2;
    } else {
      text = `${a} + ${b} − ${Math.floor(b / 2)} = ?`;
      answer = a + b - Math.floor(b / 2);
    }
  }

  const choiceSet = new Set<number>([answer]);
  while (choiceSet.size < 4) {
    const offset = Math.floor(Math.random() * 13) - 6;
    const candidate = answer + (offset === 0 ? 3 : offset);
    if (candidate >= 0) choiceSet.add(candidate);
  }
  const choices = Array.from(choiceSet).sort(() => Math.random() - 0.5);
  return { text, answer, choices };
}
