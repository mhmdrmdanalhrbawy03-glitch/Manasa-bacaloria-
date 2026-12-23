export interface StarterSubject {
  id: string;
  name: string;
  stage: string;
  bacTrack: string;
  description: string;
  coverImageUrl: string;
  color: string;
}

export interface StarterCourse {
  id: string;
  title: string;
  subject: string;
  stage: string;
  grade: string;
  bacTrack: string;
  level: string;
  thumbnailUrl: string;
  description: string;
  authorUid: string;
  authorName: string;
  visibility: 'public';
  enrolledUids: string[];
  ratingAvg: number;
  ratingCount: number;
  isPaid: boolean;
  price: number;
  originalPrice: number;
  accessDurationDays: number;
  currency: string;
  paymentHint: string;
  orderIndex: number;
  units: Array<{
    id: string;
    title: string;
    lessons: Array<{
      id: string;
      title: string;
      durationMin: number;
      videoUrl: string;
      thumbnailUrl: string;
      isFreePreview?: boolean;
      images: string[];
      summary: string;
      flashcards: Array<{ id: string; front: string; back: string }>;
      attachments: any[];
      archived: boolean;
    }>;
  }>;
  createdAt: string;
  updatedAt: string;
}

export const STARTER_SUBJECTS: StarterSubject[] = [
  {
    id: 'seed_subj_math',
    name: 'الرياضيات',
    stage: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    description: 'النهايات والاتصال، الاشتقاق ودراسة الدوال، المتتاليات، الأعداد العقدية والاحتمالات.',
    coverImageUrl: '',
    color: '#1D4ED8',
  },
  {
    id: 'seed_subj_physics',
    name: 'الفيزياء والكيمياء',
    stage: 'الثانية باكالوريا',
    bacTrack: 'العلوم الفيزيائية',
    description: 'الموجات، النووي، الكهرباء، الميكانيك والتحولات الكيميائية المقرونة بتفاعلات حمض-قاعدة.',
    coverImageUrl: '',
    color: '#0369A1',
  },
  {
    id: 'seed_subj_svt',
    name: 'علوم الحياة والأرض',
    stage: 'الثانية باكالوريا',
    bacTrack: 'علوم الحياة والأرض',
    description: 'استهلاك المادة العضوية، الخبر الوراثي، نقل الصفات الوراثية والمناعة.',
    coverImageUrl: '',
    color: '#047857',
  },
  {
    id: 'seed_subj_arabic',
    name: 'اللغة العربية',
    stage: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    description: 'تحليل النصوص الشعرية والنثرية، البلاغة، القواعد ومنهجية الإنشاء الأدبي المتكامل.',
    coverImageUrl: '',
    color: '#B45309',
  },
  {
    id: 'seed_subj_english',
    name: 'اللغة الإنجليزية',
    stage: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    description: 'القراءة التحليلية، القواعد الأساسية، المفردات الأكاديمية ومهارات الكتابة النموذجية.',
    coverImageUrl: '',
    color: '#1E40AF',
  },
  {
    id: 'seed_subj_history',
    name: 'التاريخ والجغرافيا',
    stage: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    description: 'التاريخ المعاصر، الحرب العالمية الثانية، العولمة والتكتلات الاقتصادية الكبرى.',
    coverImageUrl: '',
    color: '#7C2D12',
  },
  {
    id: 'seed_subj_philosophy',
    name: 'الفلسفة',
    stage: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    description: 'مجزوءات الوضع البشري، المعرفة، السياسة والأخلاق مع منهجية التحليل والمناقشة.',
    coverImageUrl: '',
    color: '#4338CA',
  },
  {
    id: 'seed_subj_islamic',
    name: 'التربية الإسلامية',
    stage: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    description: 'التزكية، الاقتداء، الاستجابة، القسط والحكمة في ضوء سورة ياسين والنصوص المرجعية.',
    coverImageUrl: '',
    color: '#0F5132',
  },
];

const SEED_TIME = '2026-12-10T09:00:00.000Z';

export const STARTER_TEACHER_COURSES: StarterCourse[] = [
  {
    id: 'seed_course_math_calculus',
    title: 'إتقان التحليل الرياضي ودراسة الدوال',
    subject: 'الرياضيات',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'العلوم الرياضية أ',
    level: 'متقدم',
    thumbnailUrl: '',
    description:
      'منهج شامل ومرتب خطوة بخطوة مع د. طارق المنياوي لبناء مهارة حل مسائل النهايات والاشتقاق ورسم المنحنيات بدقة تامة.',
    authorUid: 'teacher_tariq_miniawy',
    authorName: 'د. طارق المنياوي',
    visibility: 'public',
    enrolledUids: ['stu_demo_1', 'stu_demo_2', 'stu_demo_3', 'stu_demo_4', 'stu_demo_5'],
    ratingAvg: 4.9,
    ratingCount: 42,
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
    orderIndex: 10,
    units: [
      {
        id: 'seed_u_math_1',
        title: 'الوحدة الأولى: النهايات والاتصال',
        lessons: [
          {
            id: 'seed_l_math_1_1',
            title: 'مفهوم الاتصال في نقطة وعلى مجال',
            durationMin: 24,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'تكون الدالة f متصلة في النقطة x0 إذا كان lim(x→x0) f(x) = f(x0). عند وجود تعريف مجزأ يجب حساب النهاية على اليمين والنهاية على اليسار ومقارنتهما بصورة النقطة.\n\nقاعدة عملية: الدوال الحدودية متصلة على ℝ، والدوال الجذرية متصلة على كل مجال ضمن مجموعة تعريفها، ومجموع وجداء دالتين متصلتين هو دالة متصلة.',
            flashcards: [
              { id: 'fc_m1_1', front: 'متى تكون الدالة متصلة على اليمين في x0؟', back: 'إذا كانت lim(x→x0+) f(x) = f(x0).' },
              { id: 'fc_m1_2', front: 'ما شرط تطبيق مبرهنة القيم الوسيطية؟', back: 'الاتصال على [a,b] وأن يكون k محصوراً بين f(a) و f(b).' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_math_1_2',
            title: 'مبرهنة القيم الوسيطية وتحديد إشارة الدالة',
            durationMin: 28,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'إذا كانت f متصلة ورتيبة قطعا على [a,b] وكان f(a)·f(b) < 0 فإن المعادلة f(x) = 0 تقبل حلاً وحيداً α في المجال المفتوح ]a,b[.\n\nنصيحة الامتحان: اذكر دائماً الشرطين بوضوح (الاتصال + الرتابة القطعية) قبل استنتاج وحدانية الحل، واستعمل طريقة التنصيف لتأطير α عند الطلب.',
            flashcards: [
              { id: 'fc_m1_3', front: 'ما الذي يضمن وحدانية الحل α؟', back: 'الرتابة القطعية (تزايدية قطعا أو تناقصية قطعا) مع الاتصال.' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_math_1_3',
            title: 'إزالة الأشكال غير المحددة في النهايات',
            durationMin: 31,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'الأشكال غير المحددة الأربعة هي: (+∞ − ∞)، (0 × ∞)، (0 / 0)، (∞ / ∞). نستعمل التعميل بأعلى أس في الدوال الحدودية، والمرافق عند وجود جذور مربعة، ومبرهنة الحصر للدوال المثلثية.\n\nتذكر النهاية الشهيرة: lim(x→0) sin(ax)/x = a و lim(x→+∞) ln(x)/x^n = 0.',
            flashcards: [
              { id: 'fc_m1_4', front: 'متى نلجأ للضرب في المرافق؟', back: 'عند ظهور جذر مربع يسبب شكلاً غير محدد من نوع ∞−∞ أو 0/0.' },
            ],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_math_2',
        title: 'الوحدة الثانية: الاشتقاق ودراسة الدوال',
        lessons: [
          {
            id: 'seed_l_math_2_1',
            title: 'الاشتقاق وتأويله الهندسي والفيزيائي',
            durationMin: 26,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'معادلة المماس عند النقطة (x0, f(x0)) هي: y = f′(x0)(x − x0) + f(x0). إذا كانت lim [f(x)−f(x0)]/(x−x0) = ±∞ فالمنحنى يقبل مماساً أو نصف مماس عمودياً موازياً لمحور الأراتيب.',
            flashcards: [
              { id: 'fc_m2_1', front: 'ما معادلة المماس الأفقي؟', back: 'عندما ينعدم f′(x0) تصبح المعادلة y = f(x0).' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_math_2_2',
            title: 'نقاط الانعطاف وتقعّر المنحنى',
            durationMin: 22,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'ندرس إشارة المشتقة الثانية f″(x): إذا انعدمت في x0 مع تغيير الإشارة فإن النقطة I(x0, f(x0)) نقطة انعطاف يعبر عندها المنحنى مماسه.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_math_2_3',
            title: 'الفروع اللانهائية والخطوط المقاربة',
            durationMin: 30,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'عندما تؤول x إلى ±∞ وتؤول f(x) إلى ±∞ نحسب lim f(x)/x:\n• إذا كانت 0 ففرع شلجمي باتجاه محور الأفاصيل.\n• إذا كانت ±∞ ففرع شلجمي باتجاه محور الأراتيب.\n• إذا كانت a ≠ 0 نحسب lim [f(x) − ax] = b للحصول على مقارب مائل y = ax + b.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_physics_optics',
    title: 'الفيزياء الحديثة: الموجات والكهرباء والميكانيك',
    subject: 'الفيزياء والكيمياء',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'العلوم الفيزيائية',
    level: 'متوسط',
    thumbnailUrl: '',
    description:
      'شرح عملي ومبسط مع أ. كريم الشهاوي يربط القوانين الفيزيائية بالتطبيقات اليومية وحلول التمارين المركبة.',
    authorUid: 'teacher_karim_shahawy',
    authorName: 'أ. كريم الشهاوي',
    visibility: 'public',
    enrolledUids: ['stu_demo_1', 'stu_demo_2', 'stu_demo_3', 'stu_demo_6'],
    ratingAvg: 4.8,
    ratingCount: 37,
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
    orderIndex: 11,
    units: [
      {
        id: 'seed_u_phys_1',
        title: 'الوحدة الأولى: الموجات الميكانيكية والضوئية',
        lessons: [
          {
            id: 'seed_l_phys_1_1',
            title: 'سرعة انتشار الموجة والتأخر الزمني',
            durationMin: 22,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'سرعة الانتشار v = d / Δt تقاس بـ (m/s)، وتتعلق بطبيعة الوسط فقط وليس بشكل المنبع. التأخر الزمني بين نقطتين M و N هو τ = MN / v حيث تعيد N نفس حركة M بعد مدة τ.',
            flashcards: [
              { id: 'fc_p1_1', front: 'ما علاقة طول الموجة بالسرعة والتردد؟', back: 'λ = v · T = v / N' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_phys_1_2',
            title: 'ظاهرة حيود الضوء وتحديد عرض البقعة المركزية',
            durationMin: 27,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'يحدث الحيود عندما يمر ضوء أحادي اللون عبر شق عرضه a صغير جداً. الفرق الزاوي θ = λ / a (بالراديان)، وعرض البقعة المركزية L = 2λD / a حيث D المسافة بين الشق والشاشة.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_phys_1_3',
            title: 'معامل الانكسار وتبدد الضوء عبر الموشور',
            durationMin: 25,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'معامل انكسار الوسط n = c / v ≥ 1. لأن تردد الضوء لا يتغير عند الانتقال من وسط لآخر، فإن طول الموجة يصبح λ = λ0 / n. يختلف معامل الانكسار باختلاف التردد فيتبدد الضوء الأبيض.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_phys_2',
        title: 'الوحدة الثانية: ثنائي القطب RC و RL',
        lessons: [
          {
            id: 'seed_l_phys_2_1',
            title: 'استجابة ثنائي القطب RC لرتبة توتر صاعدة',
            durationMin: 30,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'المعادلة التفاضلية للتوتر بين مربطي المكثف: RC·(duC/dt) + uC = E. الحل في النظام الدائم يصل إلى E، وثابتة الزمن τ = RC تحدد مدة الشحن (يكتمل عملياً بعد 5τ).',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_phys_2_2',
            title: 'الطاقة المخزونة في المكثف والوشيعة',
            durationMin: 20,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'الطاقة الكهربائية المخزونة في المكثف Ee = ½ C·uC²، والطاقة المغناطيسية المخزونة في الوشيعة Em = ½ L·i². كلا المقدارين متصلان زمنياً ولا يتغيران فجائياً.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_english_fluency',
    title: 'قواعد الإنجليزية والكتابة الأكاديمية للامتحان',
    subject: 'اللغة الإنجليزية',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'متوسط',
    thumbnailUrl: '',
    description:
      'برنامج متكامل مع أ. هالة عبد الرحمن لتقوية الفهم القرائي، الأزمنة، المبني للمجهول، وكتابة المقالات الاحترافية.',
    authorUid: 'teacher_hala_abdelrahman',
    authorName: 'أ. هالة عبد الرحمن',
    visibility: 'public',
    enrolledUids: ['stu_demo_2', 'stu_demo_4', 'stu_demo_5'],
    ratingAvg: 4.9,
    ratingCount: 31,
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
    orderIndex: 12,
    units: [
      {
        id: 'seed_u_eng_1',
        title: 'الوحدة الأولى: Grammar Mastery',
        lessons: [
          {
            id: 'seed_l_eng_1_1',
            title: 'الأزمنة المركبة: Past Perfect & Future Perfect',
            durationMin: 23,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'نستخدم Past Perfect (had + P.P) لحدث وقع قبل حدث آخر في الماضي (with before / after / by the time). ونستخدم Future Perfect (will have + P.P) لحدث سيكتمل قبل وقت محدد في المستقبل (with by next year / by 2030).',
            flashcards: [
              { id: 'fc_e1_1', front: 'ما صيغة Future Perfect؟', back: 'Subject + will have + Past Participle' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_eng_1_2',
            title: 'Passive Voice & Reported Speech بسهولة',
            durationMin: 26,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'في المبني للمجهول نبدأ بالمفعول به ثم تصريف (to be) في نفس زمن الجملة الأصلية متبوعاً بالتصريف الثالث (P.P). في الكلام المنقول نحول الأزمنة خطوة إلى الماضي ونعدل الضمائر وظروف الزمان والمكان.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_eng_1_3',
            title: 'Conditionals Type 2 & 3 والتعبير عن الندم',
            durationMin: 20,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'Type 2 (افتراض غير حقيقي في الحاضر): If + Past Simple, would + base verb.\nType 3 (ندم أو افتراض في الماضي): If + Past Perfect, would have + P.P.\nللتعبير عن الندم: I wish I had revised earlier.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_eng_2',
        title: 'الوحدة الثانية: Reading & Writing Workshop',
        lessons: [
          {
            id: 'seed_l_eng_2_1',
            title: 'استراتيجيات فهم النص واستخراج الأدلة',
            durationMin: 18,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'ابدأ بقراءة الأسئلة أولاً لتحديد الكلمات المفتاحية، ثم طبّق القراءة السريعة (Skimming) لمعرفة الفكرة العامة، والمسح الدقيق (Scanning) لاستخراج التواريخ والأرقام والأسباب.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_eng_2_2',
            title: 'كتابة مقال رأي وتقرير متماسك الروابط',
            durationMin: 25,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'المقال النموذجي يتكون من: مقدمة تضم جملة الأطروحة (Thesis Statement)، فقرتي عرض لكل منهما فكرة رئيسية ومثال، وخاتمة تلخص الرأي. استخدم روابط الربط: Moreover, However, Consequently, In conclusion.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_arabic_rhetoric',
    title: 'تحليل النصوص الأدبية والبلاغة العربية',
    subject: 'اللغة العربية',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'متوسط',
    thumbnailUrl: '',
    description:
      'منهجية رفيعة مع د. ياسمين بدران لتحليل القصيدة العربية الحديثة والقصة القصيرة وإتقان البلاغة والإنشاء.',
    authorUid: 'teacher_yasmeen_badran',
    authorName: 'د. ياسمين بدران',
    visibility: 'public',
    enrolledUids: ['stu_demo_1', 'stu_demo_3', 'stu_demo_5'],
    ratingAvg: 4.9,
    ratingCount: 28,
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
    orderIndex: 13,
    units: [
      {
        id: 'seed_u_ar_1',
        title: 'الوحدة الأولى: المدارس الشعرية الحديثة',
        lessons: [
          {
            id: 'seed_l_ar_1_1',
            title: 'إحياء النموذج وسؤال الذات: المقارنة المنهجية',
            durationMin: 25,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'اعتمد تيار إحياء النموذج على معارضة القدماء والحفاظ على نظام الشطرين ووحدة الوزن والقافية واللغة الجزلة، بينما وجّه تيار سؤال الذات الشعر نحو الذات والوجدان والطبيعة ولغة أقرب للتعبير العاطفي الصادق.',
            flashcards: [
              { id: 'fc_a1_1', front: 'ما أبرز خصائص قصيدة سؤال الذات؟', back: 'الحضور الطاغي للذات، الطبيعة كملجأ، الوحدة العضوية، واللغة الموحية.' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_ar_1_2',
            title: 'تكسير البنية وتجديد الرؤيا',
            durationMin: 24,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'مع تكسير البنية تحول الشعر من نظام الشطرين إلى نظام الأسطر الشعرية القائمة على التفعيلة وتنوع القوافي، ثم عمّق تيار تجديد الرؤيا استخدام الرمز والأسطورة والانزياح الدلالي لاستشراف المستقبل.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_ar_2',
        title: 'الوحدة الثانية: الصورة الشعرية ومنهجية الإنشاء',
        lessons: [
          {
            id: 'seed_l_ar_2_1',
            title: 'توظيف التشبيه والاستعارة والمجاز في التحليل',
            durationMin: 21,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'لا تكتفِ باستخراج الصورة البيانية فقط، بل اذكر أركانها ووظيفتها الدلالية والجمالية (التشخيص، التجسيد، التوضيح، أو تعميق الإحساس بالانفعال في سياق النص).',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_ar_2_2',
            title: 'بناء مقدمة وخاتمة احترافية لموضوع الإنشاء',
            durationMin: 19,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'المقدمة الناجحة تبدأ بتأطير تاريخي وأدبي موجز، ثم تحديد إشكالية التحليل في صيغة تساؤلات دقيقة. أما الخاتمة فتركّب النتائج وتختبر صحة الفرضية مع إبداء رأي شخصي معلل.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_history_world',
    title: 'العالم المعاصر والتحولات الكبرى في القرن العشرين',
    subject: 'التاريخ والجغرافيا',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'متوسط',
    thumbnailUrl: '',
    description:
      'قراءة تاريخية وجغرافية منهجية مع أ. ماجد الكيلاني تربط الأحداث بالخرائط والوثائق والأسئلة المقالية.',
    authorUid: 'teacher_majed_kilani',
    authorName: 'أ. ماجد الكيلاني',
    visibility: 'public',
    enrolledUids: ['stu_demo_1', 'stu_demo_4'],
    ratingAvg: 4.8,
    ratingCount: 24,
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
    orderIndex: 14,
    units: [
      {
        id: 'seed_u_hist_1',
        title: 'الوحدة الأولى: التاريخ المعاصر والعلاقات الدولية',
        lessons: [
          {
            id: 'seed_l_hist_1_1',
            title: 'العالم غداة الحرب العالمية الأولى وأزمة 1929',
            durationMin: 26,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'أعادت معاهدات الصلح (وأهمها فرساي 1919) رسم خريطة أوروبا وأضعفت الاقتصادات الأوروبية لصالح الولايات المتحدة، قبل أن تضرب أزمة 1929 المالية النظام الرأسمالي وتدفع إلى سياسات الحمائية والتدخل الاقتصادي.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_hist_1_2',
            title: 'نظام القطبية الثنائية والحرب الباردة',
            durationMin: 24,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'انقسم العالم بعد 1945 إلى معسكر غربي بقيادة الولايات المتحدة (حلف الناتو ومشروع مارشال) ومعسكر شرقي بقيادة الاتحاد السوفياتي (حلف وارسو)، وشهد العالم أزمات دولية كأزمة برلين وكوبا حتى تفكك الاتحاد السوفياتي 1991.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_hist_2',
        title: 'الوحدة الثانية: العولمة والتكتلات الاقتصادية',
        lessons: [
          {
            id: 'seed_l_hist_2_1',
            title: 'آليات العولمة وتحديات التفاوت المجالي',
            durationMin: 20,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'تعتمد العولمة على حرية تنقل الرساميل والسلع والمعلومات، وتقودها الشركات متعددة الجنسيات والمؤسسات المالية الدولية، مما وسّع الفجوة الاقتصادية بين دول الشمال ودول الجنوب.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_hist_2_2',
            title: 'الاتحاد الأوروبي وتجارب الاندماج الجهوي',
            durationMin: 22,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'مرت تجربة الاتحاد الأوروبي من السوق المشتركة إلى العملة الموحدة (اليورو) وحرية التنقل، مما جعلها نموذجاً للاندماج الشامل رغم التحديات الديموغرافية والتباين الاقتصادي بين أعضائه.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_philosophy_logic',
    title: 'منهجية التحليل الفلسفي ومجزوءات المعرفة والسياسة',
    subject: 'الفلسفة',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'متقدم',
    thumbnailUrl: '',
    description:
      'تفكيك المفاهيم الفلسفية وبناء الحجاج المقنع مع د. حسام الدين عمارة للتميز في السؤال والنص والقولة.',
    authorUid: 'teacher_hossam_amara',
    authorName: 'د. حسام الدين عمارة',
    visibility: 'public',
    enrolledUids: ['stu_demo_2', 'stu_demo_3', 'stu_demo_6'],
    ratingAvg: 4.9,
    ratingCount: 33,
    isPaid: true,
    price: 180,
    originalPrice: 260,
    accessDurationDays: 365,
    currency: 'ج.م',
    paymentHint: 'يمكن التفعيل بكود الاشتراك أو التحويل عبر المحفظة الإلكترونية ومشاركة الإيصال.',
    orderIndex: 15,
    units: [
      {
        id: 'seed_u_phil_1',
        title: 'الوحدة الأولى: الوضع البشري (الشخص والغير)',
        lessons: [
          {
            id: 'seed_l_phil_1_1',
            title: 'الشخص والهوية: الذاكرة، الفكر، أم الإرادة؟',
            durationMin: 27,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'يربط ديكارت الهوية الشخصية بالفكر الواعي (الأنا أفكر)، بينما يؤكد جون لوك أن الشعور المقترن بالذاكرة هو أساس استمرارية الهوية. في المقابل يرى شوبنهاور أن الإرادة الثابتة هي جوهر الشخص.',
            flashcards: [
              { id: 'fc_ph1_1', front: 'ما أساس هوية الشخص عند جون لوك؟', back: 'الشعور المقترن بالذاكرة واستمرارية الإدراك.' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_phil_1_2',
            title: 'الشخص بوصفه قيمة بين الكرامة والواجب',
            durationMin: 23,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'يؤسس كانط قيمة الشخص على كونه غاية في ذاته لا وسيلة، لكونه كائناً عاقلاً أخلاقياً يتمتع بالكرامة لا بالسعر، بينما يرى غوسدورف أن قيمة الشخص تتحقق بالتضامن والانفتاح على الغير.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_phil_2',
        title: 'الوحدة الثانية: المعرفة والحقيقة',
        lessons: [
          {
            id: 'seed_l_phil_2_1',
            title: 'النظرية والتجريب في بناء المعرفة العلمية',
            durationMin: 25,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'يمثل كلود برنار المنهج التجريبي القائم على الملاحظة والفرضية والتجربة، بينما يبرز ألبيرت أينشتاين دور العقل الرياضي والإبداع النظري في توجيه الفهم العلمي.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_phil_2_2',
            title: 'معايير الحقيقة: البداهة، المطابقة، أم النجاح؟',
            durationMin: 22,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'تتوزع معايير الحقيقة بين البداهة العقلية والوضوح (ديكارت)، والمطابقة مع الواقع (التصور التجريبي)، والنجاعة العملية والمنفعة (المقاربة البراغماتية عند ويليام جيمس).',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_svt_genetics',
    title: 'علوم الحياة والأرض: الطاقة والخبر الوراثي والمناعة',
    subject: 'علوم الحياة والأرض',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'علوم الحياة والأرض',
    level: 'متقدم',
    thumbnailUrl: '',
    description:
      'رسوم ومفاهيم مركّزة مع أ. سلمى الزهراوي لفهم التنفس الخلوي، آليات تعبير الخبر الوراثي، والاستجابة المناعية.',
    authorUid: 'teacher_salma_zahrawi',
    authorName: 'أ. سلمى الزهراوي',
    visibility: 'public',
    enrolledUids: ['stu_demo_1', 'stu_demo_5', 'stu_demo_6'],
    ratingAvg: 4.9,
    ratingCount: 29,
    isPaid: true,
    price: 200,
    originalPrice: 280,
    accessDurationDays: 365,
    currency: 'ج.م',
    paymentHint: 'يشمل الدرس الأول كمعاينة مجانية وكامل الملخصات والبطاقات التفاعلية.',
    orderIndex: 16,
    units: [
      {
        id: 'seed_u_svt_1',
        title: 'الوحدة الأولى: استهلاك المادة العضوية وتدفق الطاقة',
        lessons: [
          {
            id: 'seed_l_svt_1_1',
            title: 'التنفس الخلوي والتخمر وإنتاج ATP',
            durationMin: 26,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'يبدأ تحلل الكليكوز داخل الجبلة الشفافة منتجاً حمض البيروفيك. في وجود O2 يتم الهدم الكامل داخل الميتوكندري لتوليد 38 ATP (التنفس)، بينما ينتج التخمر هدماً جزئياً و2 ATP فقط.',
            flashcards: [
              { id: 'fc_s1_1', front: 'أين يحدث انحلال الكليكوز؟', back: 'داخل الجبلة الشفافة في جميع الخلايا.' },
            ],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_svt_1_2',
            title: 'التقلص العضلي وتحويل الطاقة الكيميائية إلى ميكانيكية',
            durationMin: 24,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'عند وصول الإهاجة تتحرر أيونات Ca²+ فترتبط بالتروبونين وتكشف مواقع تثبيت رؤوس الميوزين على الأكتين. يؤدي تحلل ATP إلى دوران رؤوس الميوزين وانزلاق الخييطات الدقيقة وتقلص الساركومير.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_svt_2',
        title: 'الوحدة الثانية: طبيعة الخبر الوراثي وتعبيره',
        lessons: [
          {
            id: 'seed_l_svt_2_1',
            title: 'تضاعف ADN والنسخ والترجمة',
            durationMin: 29,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'يتضاعف ADN بنمط نصف محافظ قبل الانقسام الخلوي. ثم يُنسخ أحد اللولبين داخل النواة إلى ARNm الذي ينتقل للسيتوبلازم حيث تترجمه الريبوزومات إلى سلسلة بيبتيدية حسب الرمز الوراثي.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
  {
    id: 'seed_course_islamic_values',
    title: 'التربية الإسلامية: القيم القرآنية وتدبر سورة ياسين',
    subject: 'التربية الإسلامية',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'مبتدئ',
    thumbnailUrl: '',
    description:
      'دراسة متوازنة مع أ. نورهان الدسوقي تجمع بين المعاني القرآنية، السيرة النبوية، والقيم الأخلاقية والاجتماعية.',
    authorUid: 'teacher_norhan_desouky',
    authorName: 'أ. نورهان الدسوقي',
    visibility: 'public',
    enrolledUids: ['stu_demo_3', 'stu_demo_4'],
    ratingAvg: 4.9,
    ratingCount: 21,
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
    orderIndex: 17,
    units: [
      {
        id: 'seed_u_isl_1',
        title: 'الوحدة الأولى: التزكية وتدبر سورة ياسين',
        lessons: [
          {
            id: 'seed_l_isl_1_1',
            title: 'مقاصد سورة ياسين وأدلة التوحيد والبعث',
            durationMin: 21,
            videoUrl: '',
            thumbnailUrl: '',
            isFreePreview: true,
            images: [],
            summary:
              'تؤكد سورة ياسين على صدق الرسالة النبوية وتستعرض دلائل القدرة الإلهية في الآفاق والأنفس: إحياء الأرض الميتة، تعاقب الليل والنهار، وجريان الشمس والقمر، لتثبيت الإيمان بالبعث والحساب.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
          {
            id: 'seed_l_isl_1_2',
            title: 'قيم المسؤولية والأمانة وإصلاح المجتمع',
            durationMin: 18,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'يرتبط الإيمان الصادق في التصور الإسلامي بتحمل المسؤولية وأداء الأمانات والرفق بالناس، كما يتجلى في موقف مؤمن آل ياسين الذي قدّم النصيحة بالحكمة والثبات.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
      {
        id: 'seed_u_isl_2',
        title: 'الوحدة الثانية: القسط والحكمة والتوازن الحياتي',
        lessons: [
          {
            id: 'seed_l_isl_2_1',
            title: 'إدارة الوقت والاعتدال في حياة طالب العلم',
            durationMin: 16,
            videoUrl: '',
            thumbnailUrl: '',
            images: [],
            summary:
              'منهج الإسلام يوازن بين حق الروح وحق العقل وحق الجسد. التخطيط الهادئ والمثابرة على القليل الدائم يبنيان شخصية متزنة قادرة على التفوق والخدمة المجتمعية.',
            flashcards: [],
            attachments: [],
            archived: false,
          },
        ],
      },
    ],
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  },
];
