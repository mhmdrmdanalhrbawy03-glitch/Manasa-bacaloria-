import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Heart,
  History,
  RotateCcw,
  ScrollText,
  Search,
  Sparkles,
} from 'lucide-react';

export type IslamicSuiteTab = 'calendar' | 'adhkar' | 'hadith' | 'seerah';

interface IslamicCompanionSuiteProps {
  mode: IslamicSuiteTab;
}

const ISLAMIC_OCCASIONS: Array<{ month: number; day: number; title: string; note: string }> = [
  { month: 1, day: 1, title: 'رأس السنة الهجرية', note: 'بداية العام الهجري وذكرى الهجرة النبوية الشريفة.' },
  { month: 1, day: 10, title: 'يوم عاشوراء', note: 'يوم فضيل يُستحب صيامه ويكفّر السنة التي قبله.' },
  { month: 3, day: 12, title: 'المولد النبوي الشريف', note: 'ذكرى ميلاد سيد الخلق محمد ﷺ في عام الفيل.' },
  { month: 7, day: 27, title: 'ليلة الإسراء والمعراج', note: 'معجزة الإسراء والمعراج وفيها فُرضت الصلوات الخمس.' },
  { month: 8, day: 15, title: 'ليلة النصف من شعبان', note: 'ليلة مباركة تسبق استقبال شهر رمضان المبارك.' },
  { month: 9, day: 1, title: 'أول أيام شهر رمضان', note: 'شهر الصيام والقيام ونزول القرآن الكريم.' },
  { month: 9, day: 27, title: 'ترجّي ليلة القدر', note: 'ليلة خير من ألف شهر في العشر الأواخر من رمضان.' },
  { month: 10, day: 1, title: 'عيد الفطر المبارك', note: 'يوم فرحة الصائمين وإخراج زكاة الفطر.' },
  { month: 12, day: 9, title: 'يوم عرفة', note: 'خير يوم طلعت فيه الشمس وصيامه يكفّر سنتين.' },
  { month: 12, day: 10, title: 'عيد الأضحى المبارك', note: 'يوم النحر والأيام العشر المباركة من ذي الحجة.' },
];

const ADHKAR_CATEGORIES = [
  {
    id: 'morning',
    label: 'أذكار الصباح',
    items: [
      { text: 'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ.', count: 1, source: 'صحيح مسلم' },
      { text: 'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ.', count: 1, source: 'سنن الترمذي' },
      { text: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ ﷺ نَبِيًّا.', count: 3, source: 'سنن أبي داود' },
      { text: 'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ.', count: 3, source: 'سنن أبي داود والترمذي' },
      { text: 'حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ.', count: 7, source: 'سورة التوبة / أذكار الصباح' },
    ],
  },
  {
    id: 'evening',
    label: 'أذكار المساء',
    items: [
      { text: 'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ.', count: 1, source: 'صحيح مسلم' },
      { text: 'اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ.', count: 1, source: 'سنن الترمذي' },
      { text: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ.', count: 3, source: 'صحيح مسلم' },
      { text: 'اللَّهُمَّ عَافِنِي فِي بَدَنِي، اللَّهُمَّ عَافِنِي فِي سَمْعِي، اللَّهُمَّ عَافِنِي فِي بَصَرِي، لَا إِلَهَ إِلَّا أَنْتَ.', count: 3, source: 'سنن أبي داود' },
    ],
  },
  {
    id: 'study',
    label: 'أدعية المذاكرة والامتحان',
    items: [
      { text: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ فَهْمَ النَّبِيِّينَ، وَحِفْظَ الْمُرْسَلِينَ، وَالْمَلَائِكَةِ الْمُقَرَّبِينَ، اللَّهُمَّ اجْعَلْ لِسَانِي عَامِرًا بِذِكْرِكَ وَقَلْبِي بِخَشْيَتِكَ.', count: 1, source: 'دعاء مأثور لطلب الفهم' },
      { text: 'رَبِّ اشْرَحْ لِي صَدْرِي * وَيَسِّرْ لِي أَمْرِي * وَاحْلُلْ عُقْدَةً مِّن لِّسَانِي * يَفْقَهُوا قَوْلِي.', count: 3, source: 'سورة طه: 25–28' },
      { text: 'اللَّهُمَّ لَا سَهْلَ إِلَّا مَا جَعَلْتَهُ سَهْلًا، وَأَنْتَ تَجْعَلُ الْحَزْنَ إِذَا شِئْتَ سَهْلًا.', count: 3, source: 'صحيح ابن حبان' },
      { text: 'اللَّهُمَّ انْفَعْنِي بِمَا عَلَّمْتَنِي، وَعَلِّمْنِي مَا يَنْفَعُنِي، وَزِدْنِي عِلْمًا.', count: 3, source: 'سنن الترمذي' },
      { text: 'اللَّهُمَّ إِنِّي أَسْتَوْدِعُكَ مَا قَرَأْتُ وَمَا حَفِظْتُ وَمَا تَعَلَّمْتُ فَرُدَّهُ إِلَيَّ عِنْدَ حَاجَتِي إِلَيْهِ.', count: 1, source: 'دعاء الحفظ والاستيعاب' },
    ],
  },
  {
    id: 'prayer',
    label: 'أذكار بعد الصلاة',
    items: [
      { text: 'أَسْتَغْفِرُ اللَّهَ (ثلاثاً)، اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ.', count: 1, source: 'صحيح مسلم' },
      { text: 'سُبْحَانَ اللَّهِ.', count: 33, source: 'صحيح مسلم' },
      { text: 'الْحَمْدُ لِلَّهِ.', count: 33, source: 'صحيح مسلم' },
      { text: 'اللَّهُ أَكْبَرُ.', count: 33, source: 'صحيح مسلم' },
      { text: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ.', count: 1, source: 'صحيح مسلم' },
    ],
  },
  {
    id: 'prophetic',
    label: 'أدعية نبوية جامعة',
    items: [
      { text: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ.', count: 3, source: 'متفق عليه' },
      { text: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى.', count: 1, source: 'صحيح مسلم' },
      { text: 'يَا مُقَلِّبَ الْقُلُوبِ ثَبِّتْ قَلْبِي عَلَى دِينِكَ.', count: 3, source: 'سنن الترمذي' },
      { text: 'اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ، وَشُكْرِكَ، وَحُسْنِ عِبَادَتِكَ.', count: 3, source: 'سنن أبي داود' },
    ],
  },
  {
    id: 'sleep',
    label: 'النوم والاستيقاظ',
    items: [
      { text: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا.', count: 1, source: 'صحيح البخاري' },
      { text: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ.', count: 1, source: 'صحيح البخاري' },
      { text: 'اللَّهُمَّ قِنِي عَذَابَكَ يَوْمَ تَبْعَثُ عِبَادَكَ.', count: 3, source: 'سنن أبي داود' },
    ],
  },
];

const HADITH_LIBRARY = [
  { id: 'h1', topic: 'النية والإخلاص', text: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى.', narrator: 'عمر بن الخطاب رضي الله عنه', source: 'صحيح البخاري ومسلم', benefit: 'اجعل نيتك في الدراسة وطلب العلم خالصة لوجه الله ونفع أمتك لتُؤجر على كل ساعة مذاكرة.' },
  { id: 'h2', topic: 'طلب العلم', text: 'مَنْ سَلَكَ طَرِيقًا يَلْتَمِسُ فِيهِ عِلْمًا، سَهَّلَ اللَّهُ لَهُ بِهِ طَرِيقًا إِلَى الْجَنَّةِ.', narrator: 'أبو هريرة رضي الله عنه', source: 'صحيح مسلم', benefit: 'كل خطوة نحو تعلم نافع هي طريق ميسّر إلى الجنة ورفعة في الدنيا والآخرة.' },
  { id: 'h3', topic: 'طلب العلم', text: 'خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ.', narrator: 'عثمان بن عفان رضي الله عنه', source: 'صحيح البخاري', benefit: 'أعظم شرف للمؤمن ارتباطه بالقرآن تعلماً وحفظاً وتدبراً وتعليماً.' },
  { id: 'h4', topic: 'العمل والمثابرة', text: 'أَحَبُّ الأَعْمَالِ إِلَى اللَّهِ أَدْوَمُهَا وَإِنْ قَلَّ.', narrator: 'عائشة رضي الله عنها', source: 'صحيح البخاري ومسلم', benefit: 'الانتظام اليومي القليل في المذاكرة والورد القرآني أفضل من الانقطاع والاجتهاد الموسمي.' },
  { id: 'h5', topic: 'العمل والمثابرة', text: 'إِنَّ اللَّهَ يُحِبُّ إِذَا عَمِلَ أَحَدُكُمْ عَمَلًا أَنْ يُتْقِنَهُ.', narrator: 'عائشة رضي الله عنها', source: 'مسند أبي يعلى', benefit: 'الإتقان في الفهم والمراجعة والامتحان قيمة إيمانية قبل أن تكون نجاحاً دنيوياً.' },
  { id: 'h6', topic: 'الأخلاق والمعاملة', text: 'تَبَسُّمُكَ فِي وَجْهِ أَخِيكَ لَكَ صَدَقَةٌ.', narrator: 'أبو ذر رضي الله عنه', source: 'سنن الترمذي', benefit: 'الكلمة الطيبة والابتسامة تبني بيئة دراسية وأسرية مليئة بالخير.' },
  { id: 'h7', topic: 'الأخلاق والمعاملة', text: 'لا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ.', narrator: 'أنس بن مالك رضي الله عنه', source: 'صحيح البخاري ومسلم', benefit: 'مشاركة الملخصات والنفع مع زملائك تزيدك بركة وتوفيقاً.' },
  { id: 'h8', topic: 'الأخلاق والمعاملة', text: 'مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ.', narrator: 'أبو هريرة رضي الله عنه', source: 'صحيح البخاري ومسلم', benefit: 'حفظ اللسان وضبط النفس يجمعان القلب على ما ينفع.' },
  { id: 'h9', topic: 'العبادات والذكر', text: 'كَلِمَتَانِ خَفِيفَتَانِ عَلَى اللِّسَانِ، ثَقِيلَتَانِ فِي الْمِيزَانِ، حَبِيبَتَانِ إِلَى الرَّحْمَنِ: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ.', narrator: 'أبو هريرة رضي الله عنه', source: 'صحيح البخاري ومسلم', benefit: 'ذكر يسير يجدّد طاقة القلب ويثقل ميزان الحسنات.' },
  { id: 'h10', topic: 'العبادات والذكر', text: 'نِعْمَتَانِ مَغْبُونٌ فِيهِمَا كَثِيرٌ مِنَ النَّاسِ: الصِّحَّةُ وَالْفَرَاغُ.', narrator: 'ابن عباس رضي الله عنهما', source: 'صحيح البخاري', benefit: 'استثمر صحتك ووقتك اليوم في بناء مستقبلك وتقوية صلتك بربك.' },
  { id: 'h11', topic: 'طلب العلم', text: 'إِذَا مَاتَ الإِنْسَانُ انْقَطَعَ عَنُهُ عَمَلُهُ إِلا مِنْ ثَلاثٍ: صَدَقَةٍ جَارِيَةٍ، أَوْ عِلْمٍ يُنْتَفَعُ بِهِ، أَوْ وَلَدٍ صَالِحٍ يَدْعُو لَهُ.', narrator: 'أبو هريرة رضي الله عنه', source: 'صحيح مسلم', benefit: 'العلم النافع أثر باقٍ يرفع صاحبه حتى بعد رحيله.' },
  { id: 'h12', topic: 'العمل والمثابرة', text: 'احْرِصْ عَلَى مَا يَنْفَعُكَ، وَاسْتَعِنْ بِاللَّهِ وَلا تَعْجَزْ.', narrator: 'أبو هريرة رضي الله عنه', source: 'صحيح مسلم', benefit: 'منهج النجاح النبوي: تخطيط نافع + استعانة بالله + همة عالية بلا عجز.' },
];

const SEERAH_TIMELINE = [
  { id: 's1', period: 'عام الفيل (571 م)', title: 'المولد النبوي الشريف', summary: 'وُلد سيدنا محمد ﷺ في مكة المكرمة يتيماً فكفله جده عبد المطلب ثم عمه أبو طالب، وعُرف منذ شبابه بالصادق الأمين.', lesson: 'الأمانة والصدق يبنيان الثقة والمكانة قبل أي شيء.' },
  { id: 's2', period: 'قبل البعثة', title: 'التحنّث في غار حراء', summary: 'اعتاد النبي ﷺ الخلوة والتفكر في غار حراء طلباً للحقيقة ونبذاً لعبادة الأوثان.', lesson: 'الهدوء والتأمل يصفّيان العقل ويرتبان الأولويات.' },
  { id: 's3', period: 'السنة 1 للبعثة (13 ق.هـ)', title: 'نزول الوحي وبداية الرسالة', summary: 'نزل جبريل عليه السلام بأولى آيات القرآن: ﴿اقْرَأْ بِاسْمِ رَبِّكَ الَّذِي خَلَقَ﴾ فكانت أول رسالة للأمة هي القراءة والعلم.', lesson: 'العلم هو حجر الزاوية في بناء الحضارة والإيمان.' },
  { id: 's4', period: 'السنوات 1–3 للبعثة', title: 'الدعوة السرية وتربية الرعيل الأول', summary: 'بدأت الدعوة في دار الأرقم بن أبي الأرقم حيث تأسست نواة الصحابة على القرآن والأخلاق واليقين.', lesson: 'التأسيس المتين في البدايات يصنع إنجازات عظيمة لاحقاً.' },
  { id: 's5', period: 'السنوات 4–5 للبعثة', title: 'الجهر بالدعوة والهجرة إلى الحبشة', summary: 'واجه المسلمون الأذى بصبر وثبات، فأذن النبي ﷺ لبعض أصحابه بالهجرة إلى الحبشة حيث الملك العادل النجاشي.', lesson: 'الثبات على المبدأ والبحث عن البيئة الآمنة للخير.' },
  { id: 's6', period: 'السنة 10 للبعثة', title: 'عام الحزن والإسراء والمعراج', summary: 'بعد وفاة أبي طالب وخديجة رضي الله عنها أكرم الله نبيه برحلة الإسراء والمعراج وفُرضت الصلوات الخمس.', lesson: 'مع كل عسر يسرٌ قريب، والصلاة مصدر السكينة والقوة.' },
  { id: 's7', period: '1 هـ', title: 'الهجرة النبوية وبناء المدينة', summary: 'هاجر النبي ﷺ مع أبي بكر إلى المدينة المنورة، فبنى المسجد وآخى بين المهاجرين والأنصار وكتب وثيقة المدينة.', lesson: 'التخطيط الدقيق والتآخي والنظام أساس قيام أي مجتمع ناجح.' },
  { id: 's8', period: '2 هـ', title: 'غزوة بدر الكبرى', summary: 'أول نصر فاصل للمسلمين رغم قلة العدد والعدة، وتجلى فيها مبدأ الشورى والتوكل الصادق على الله.', lesson: 'النصر يأتي مع الأخذ بالأسباب والتوكل والوحدة.' },
  { id: 's9', period: '6 هـ', title: 'صلح الحديبية (الفتح المبين)', summary: 'أبرم النبي ﷺ صلحاً استراتيجياً فتح الباب أمام انتشار الإسلام السلمي في أرجاء الجزيرة العربية.', lesson: 'البصيرة الهادئة والنظر بعيد المدى يحققان مكاسب كبرى.' },
  { id: 's10', period: '8 هـ', title: 'فتح مكة الأعظم', summary: 'دخل النبي ﷺ مكة منتصراً متواضعاً وعفا عن أهلها قائلاً: «اذهبوا فأنتم الطلقاء».', lesson: 'قمة القوة تتجلى في التواضع والعفو عند المقدرة.' },
  { id: 's11', period: '10 هـ', title: 'حجة الوداع وخطبة المساواة', summary: 'ألقى النبي ﷺ خطبته الخالدة مؤكداً حقوق الإنسان والمساواة والتمسك بكتاب الله وسنته.', lesson: 'الميزان الحقيقي للتفاضل هو التقوى والعمل الصالح.' },
];

function getHijriParts(date: Date) {
  try {
    const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    });
    const parts = fmt.formatToParts(date);
    return {
      day: Number(parts.find((p) => p.type === 'day')?.value || 1),
      month: Number(parts.find((p) => p.type === 'month')?.value || 1),
      year: Number(parts.find((p) => p.type === 'year')?.value || 1448),
    };
  } catch {
    return { day: 1, month: 1, year: 1448 };
  }
}

function formatHijriFull(date: Date) {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toLocaleDateString('ar');
  }
}

function formatHijriMonthName(date: Date) {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export default function IslamicCompanionSuite({ mode }: IslamicCompanionSuiteProps) {
  // Hijri Calendar state
  const [monthOffset, setMonthOffset] = useState(0);

  // Adhkar & Tasbeeh state
  const [adhkarCat, setAdhkarCat] = useState('morning');
  const [adhkarProgress, setAdhkarProgress] = useState<Record<string, number>>({});
  const [tasbeehPhrase, setTasbeehPhrase] = useState('سبحان الله');
  const [tasbeehGoal, setTasbeehGoal] = useState<33 | 100 | 0>(33);
  const [tasbeehCount, setTasbeehCount] = useState(0);
  const [tasbeehTotal, setTasbeehTotal] = useState(() => {
    try {
      return Number(localStorage.getItem('manara_tasbeeh_total') || 0) || 0;
    } catch {
      return 0;
    }
  });

  // Hadith state
  const [hadithSearch, setHadithSearch] = useState('');
  const [hadithTopic, setHadithTopic] = useState('الكل');
  const [savedHadiths, setSavedHadiths] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_saved_hadiths') || '[]');
    } catch {
      return [];
    }
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Seerah state
  const [openSeerahId, setOpenSeerahId] = useState<string>('s3');

  const today = useMemo(() => new Date(), []);
  const todayHijri = useMemo(() => getHijriParts(today), [today]);

  const calendarDays = useMemo(() => {
    // Walk to the approximate target Hijri month
    const anchor = new Date(today);
    anchor.setDate(anchor.getDate() + monthOffset * 29.5);
    const targetHijri = getHijriParts(anchor);
    // Walk backward to Hijri day 1
    const firstDay = new Date(anchor);
    firstDay.setDate(firstDay.getDate() - (targetHijri.day - 1));
    // Build up to 30 days belonging to that Hijri month
    const days: Array<{ date: Date; hijri: { day: number; month: number; year: number }; gregDay: number; occasion?: { title: string; note: string } }> = [];
    for (let i = 0; i < 31; i++) {
      const d = new Date(firstDay);
      d.setDate(firstDay.getDate() + i);
      const hp = getHijriParts(d);
      if (i > 0 && hp.month !== targetHijri.month) break;
      const occ = ISLAMIC_OCCASIONS.find((o) => o.month === hp.month && o.day === hp.day);
      days.push({ date: d, hijri: hp, gregDay: d.getDate(), occasion: occ });
    }
    return { title: formatHijriMonthName(firstDay), monthNum: targetHijri.month, firstWeekday: firstDay.getDay(), days };
  }, [today, monthOffset]);

  const filteredHadiths = useMemo(() => {
    const q = hadithSearch.trim();
    return HADITH_LIBRARY.filter((h) => {
      if (hadithTopic === 'المفضلة' && !savedHadiths.includes(h.id)) return false;
      if (hadithTopic !== 'الكل' && hadithTopic !== 'المفضلة' && h.topic !== hadithTopic) return false;
      if (q && !`${h.text} ${h.benefit} ${h.narrator} ${h.topic}`.includes(q)) return false;
      return true;
    });
  }, [hadithSearch, hadithTopic, savedHadiths]);

  const copyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  // === CALENDAR ===
  if (mode === 'calendar') {
    const weekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    return (
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white dark:bg-[#073726] border border-[#D4AF37]/30 rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-4">
            <div>
              <div className="text-xs font-bold text-[#8A6708] dark:text-[#F5D061] flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                التقويم الهجري (أم القرى)
              </div>
              <h2 className="text-xl font-extrabold text-[#063B28] dark:text-white mt-0.5">
                {calendarDays.title}
              </h2>
              <p className="text-xs text-[#0B4F37]/80 dark:text-emerald-100/80 mt-0.5">
                اليوم: {formatHijriFull(today)}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMonthOffset((m) => m - 1)}
                className="p-2 rounded-xl border border-[#D4AF37]/35 hover:bg-[#FAF6EC] dark:hover:bg-[#0B4F37]"
                aria-label="الشهر السابق"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setMonthOffset(0)}
                className="px-3 py-1.5 rounded-xl bg-[#063B28] text-[#F5D061] text-xs font-bold"
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => setMonthOffset((m) => m + 1)}
                className="p-2 rounded-xl border border-[#D4AF37]/35 hover:bg-[#FAF6EC] dark:hover:bg-[#0B4F37]"
                aria-label="الشهر التالي"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-[#8A6708] dark:text-[#F5D061]">
            {weekdays.map((w) => (
              <div key={w} className="py-1.5">{w}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: calendarDays.firstWeekday }).map((_, i) => (
              <div key={`pad-${i}`} className="h-14 sm:h-16" />
            ))}
            {calendarDays.days.map((d) => {
              const isToday =
                d.hijri.day === todayHijri.day &&
                d.hijri.month === todayHijri.month &&
                d.hijri.year === todayHijri.year;
              return (
                <div
                  key={`${d.hijri.year}-${d.hijri.month}-${d.hijri.day}`}
                  title={d.occasion ? `${d.occasion.title}: ${d.occasion.note}` : undefined}
                  className={`h-14 sm:h-16 rounded-2xl border p-1.5 flex flex-col items-center justify-center transition ${
                    isToday
                      ? 'bg-[#063B28] border-[#D4AF37] text-[#F5D061] shadow-sm'
                      : d.occasion
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#063B28] dark:text-[#F5D061]'
                        : 'bg-[#FAF6EC]/80 dark:bg-[#042419]/60 border-[#D4AF37]/15 text-[#063B28] dark:text-white'
                  }`}
                >
                  <span className="text-sm sm:text-base font-extrabold tabular-nums leading-none">{d.hijri.day}</span>
                  <span className={`text-[10px] tabular-nums mt-1 ${isToday ? 'text-emerald-200' : 'text-slate-500 dark:text-emerald-200/70'}`}>
                    {d.gregDay} م
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-[#073726] border border-[#D4AF37]/30 rounded-3xl p-5 space-y-4 h-fit">
          <h3 className="font-extrabold text-base text-[#063B28] dark:text-[#F5D061] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#D4AF37]" />
            المناسبات الإسلامية في العام الهجري
          </h3>
          <div className="divide-y divide-[#D4AF37]/15">
            {ISLAMIC_OCCASIONS.map((ev) => (
              <div key={`${ev.month}-${ev.day}`} className="py-2.5 space-y-0.5">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-[#063B28] dark:text-white">{ev.title}</span>
                  <span className="tabular-nums text-[#8A6708] dark:text-[#F5D061]">
                    {ev.day} / {ev.month} هـ
                  </span>
                </div>
                <p className="text-[11px] text-[#0B4F37]/80 dark:text-emerald-100/75 leading-relaxed">{ev.note}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // === ADHKAR & TASBEEH ===
  if (mode === 'adhkar') {
    const activeCat = ADHKAR_CATEGORIES.find((c) => c.id === adhkarCat) || ADHKAR_CATEGORIES[0];
    return (
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-1.5 bg-white dark:bg-[#073726] border border-[#D4AF37]/25 rounded-2xl p-2">
            {ADHKAR_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setAdhkarCat(cat.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition ${
                  adhkarCat === cat.id
                    ? 'bg-[#063B28] text-[#F5D061]'
                    : 'text-[#0B4F37] dark:text-emerald-100 hover:bg-[#FAF6EC] dark:hover:bg-[#0B4F37]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {activeCat.items.map((item, idx) => {
              const key = `${activeCat.id}-${idx}`;
              const done = adhkarProgress[key] || 0;
              const finished = done >= item.count;
              return (
                <div
                  key={key}
                  className={`rounded-2xl border p-5 space-y-3 transition ${
                    finished
                      ? 'bg-emerald-50/80 dark:bg-[#0B4F37]/70 border-emerald-500/40'
                      : 'bg-white dark:bg-[#073726] border-[#D4AF37]/25'
                  }`}
                >
                  <p className="font-quran text-xl sm:text-2xl leading-loose text-[#063B28] dark:text-white">
                    {item.text}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D4AF37]/15">
                    <span className="text-[11px] font-semibold text-[#8A6708] dark:text-[#F5D061]">
                      المصدر: {item.source}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(key, item.text)}
                        className="p-2 rounded-xl border border-[#D4AF37]/30 hover:bg-[#FAF6EC] dark:hover:bg-[#042419]"
                        aria-label="نسخ الذكر"
                      >
                        {copiedId === key ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdhkarProgress((p) => ({ ...p, [key]: finished ? 0 : done + 1 }))}
                        className={`px-4 py-2 rounded-xl text-xs font-extrabold tabular-nums transition active:scale-95 ${
                          finished
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#063B28] text-[#F5D061] hover:bg-[#0B4F37]'
                        }`}
                      >
                        {finished ? 'اكتمل الذكر ✓ (إعادة)' : `اضغط للتكرار (${done} / ${item.count})`}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Digital Tasbeeh Counter */}
        <div className="lg:col-span-4 bg-white dark:bg-[#073726] border border-[#D4AF37]/30 rounded-3xl p-5 space-y-4 h-fit sticky top-20 text-center">
          <h3 className="font-extrabold text-base text-[#063B28] dark:text-[#F5D061]">المسبحة الإلكترونية</h3>
          <div className="flex flex-wrap justify-center gap-1.5">
            {['سبحان الله', 'الحمد لله', 'الله أكبر', 'لا إله إلا الله', 'أستغفر الله العظيم', 'اللهم صل على محمد'].map((ph) => (
              <button
                key={ph}
                type="button"
                onClick={() => {
                  setTasbeehPhrase(ph);
                  setTasbeehCount(0);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  tasbeehPhrase === ph ? 'bg-[#D4AF37] text-[#042419]' : 'bg-[#FAF6EC] dark:bg-[#042419] text-[#0B4F37] dark:text-emerald-100'
                }`}
              >
                {ph}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = tasbeehCount + 1;
              setTasbeehCount(tasbeehGoal > 0 && next > tasbeehGoal ? 1 : next);
              setTasbeehTotal((t) => {
                const nt = t + 1;
                try {
                  localStorage.setItem('manara_tasbeeh_total', String(nt));
                } catch {}
                return nt;
              });
            }}
            className="mx-auto flex h-44 w-44 flex-col items-center justify-center rounded-full bg-gradient-to-br from-[#063B28] to-[#0B4F37] border-4 border-[#D4AF37] text-[#F5D061] shadow-xl active:scale-95 transition-transform"
          >
            <span className="text-4xl font-extrabold tabular-nums">{tasbeehCount}</span>
            <span className="text-xs font-bold mt-1 text-emerald-100">{tasbeehPhrase}</span>
            {tasbeehGoal > 0 && <span className="text-[10px] text-amber-200/80 mt-0.5 tabular-nums">الهدف: {tasbeehGoal}</span>}
          </button>

          <div className="flex items-center justify-center gap-2 text-xs">
            {([33, 100, 0] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => { setTasbeehGoal(g); setTasbeehCount(0); }}
                className={`px-3 py-1 rounded-lg font-bold ${tasbeehGoal === g ? 'bg-[#063B28] text-[#F5D061]' : 'bg-[#FAF6EC] dark:bg-[#042419]'}`}
              >
                {g === 0 ? 'مفتوح' : g}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTasbeehCount(0)}
              className="p-1.5 rounded-lg border border-[#D4AF37]/30"
              title="تصفير العداد"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-xs text-[#0B4F37]/80 dark:text-emerald-100/80 tabular-nums pt-2 border-t border-[#D4AF37]/15">
            مجموع تسبيحاتك المحفوظة: <strong>{tasbeehTotal}</strong>
          </div>
        </div>
      </div>
    );
  }

  // === HADITH LIBRARY ===
  if (mode === 'hadith') {
    const topics = ['الكل', 'النية والإخلاص', 'طلب العلم', 'الأخلاق والمعاملة', 'العمل والمثابرة', 'العبادات والذكر', 'المفضلة'];
    return (
      <div className="space-y-5">
        <div className="bg-white dark:bg-[#073726] border border-[#D4AF37]/25 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#8A6708] absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={hadithSearch}
              onChange={(e) => setHadithSearch(e.target.value)}
              placeholder="ابحث في الأحاديث النبوية أو الشرح..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-[#FAF6EC] dark:bg-[#042419] border border-[#D4AF37]/25 text-xs outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {topics.map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setHadithTopic(tp)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${
                  hadithTopic === tp ? 'bg-[#063B28] text-[#F5D061]' : 'bg-[#FAF6EC] dark:bg-[#042419] text-[#0B4F37] dark:text-emerald-100'
                }`}
              >
                {tp}
              </button>
            ))}
          </div>
        </div>

        {filteredHadiths.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#073726] p-10 text-center text-xs text-slate-500">
            لا توجد أحاديث مطابقة لبحثك.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredHadiths.map((h) => {
              const saved = savedHadiths.includes(h.id);
              return (
                <article key={h.id} className="rounded-2xl bg-white dark:bg-[#073726] border border-[#D4AF37]/25 p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#8A6708] dark:text-[#F5D061]">
                      <span>{h.topic} · {h.source}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = saved ? savedHadiths.filter((x) => x !== h.id) : [...savedHadiths, h.id];
                            setSavedHadiths(next);
                            try { localStorage.setItem('manara_saved_hadiths', JSON.stringify(next)); } catch {}
                          }}
                          className={`p-1.5 rounded-lg ${saved ? 'text-rose-500' : 'text-slate-400 hover:text-rose-500'}`}
                          title="حفظ في المفضلة"
                        >
                          <Heart className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(h.id, `${h.text} — (${h.source})`)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#D4AF37]"
                          title="نسخ الحديث"
                        >
                          {copiedId === h.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <p className="font-quran text-xl leading-relaxed text-[#063B28] dark:text-white">
                      «{h.text}»
                    </p>
                    <p className="text-xs text-[#0B4F37]/80 dark:text-emerald-100/80">الراوي: {h.narrator}</p>
                  </div>
                  <div className="rounded-xl bg-[#FAF6EC] dark:bg-[#042419] p-3 text-xs text-[#063B28] dark:text-emerald-100 leading-relaxed">
                    <strong className="text-[#8A6708] dark:text-[#F5D061]">الفائدة العملية: </strong>
                    {h.benefit}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // === SEERAH TIMELINE ===
  return (
    <div className="bg-white dark:bg-[#073726] border border-[#D4AF37]/30 rounded-3xl p-5 sm:p-7 space-y-5">
      <div className="border-b border-[#D4AF37]/20 pb-4">
        <div className="text-xs font-bold text-[#8A6708] dark:text-[#F5D061] flex items-center gap-1.5">
          <History className="w-4 h-4" />
          السيرة النبوية الشريفة
        </div>
        <h2 className="text-xl font-extrabold text-[#063B28] dark:text-white mt-0.5">
          رحلة النور من المولد إلى حجة الوداع
        </h2>
        <p className="text-xs text-[#0B4F37]/80 dark:text-emerald-100/80 mt-1">
          محطات زمنية مرتبة مع الدروس العملية لحياة الطالب المسلم.
        </p>
      </div>

      <div className="space-y-3">
        {SEERAH_TIMELINE.map((st, idx) => {
          const open = openSeerahId === st.id;
          return (
            <div key={st.id} className="rounded-2xl border border-[#D4AF37]/25 overflow-hidden bg-[#FAF6EC]/60 dark:bg-[#042419]/60">
              <button
                type="button"
                onClick={() => setOpenSeerahId(open ? '' : st.id)}
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-[#FAF6EC] dark:hover:bg-[#0B4F37]/50 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#063B28] text-[#F5D061] text-xs font-extrabold tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#063B28] dark:text-white truncate">{st.title}</div>
                    <div className="text-[11px] font-semibold text-[#8A6708] dark:text-[#F5D061]">{st.period}</div>
                  </div>
                </div>
                <ScrollText className={`w-4 h-4 shrink-0 transition-transform ${open ? 'text-[#D4AF37]' : 'opacity-50'}`} />
              </button>
              {open && (
                <div className="px-5 pb-4 pt-1 space-y-2.5 text-xs sm:text-sm leading-relaxed border-t border-[#D4AF37]/15">
                  <p className="text-[#063B28] dark:text-emerald-50">{st.summary}</p>
                  <div className="rounded-xl bg-white dark:bg-[#073726] border border-[#D4AF37]/20 p-3 text-xs">
                    <strong className="text-[#8A6708] dark:text-[#F5D061]">العبرة التربوية: </strong>
                    {st.lesson}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
