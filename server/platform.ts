import crypto from 'node:crypto';
import { Router } from 'express';
import {
  clearSessionCookie,
  createRateLimiter,
  ensureFirebaseUserInDB,
  generateAiId,
  generateUniqueUsername,
  hashSecret,
  isOwnerSecondaryPinConfigured,
  isStaffModerator,
  normalizeUsername,
  requireAuth,
  requireOwner,
  requirePermission,
  requireStaff,
  resolveUserPermissions,
  sanitizeUserForClient,
  setSessionCookie,
  signSessionToken,
  verifyFirebaseOrGoogleToken,
  verifyOwnerSecondaryPin,
  verifySecret,
  type AuthenticatedRequest,
} from './auth.ts';
import { validateSafeExternalUrl, validateSafeThumbnailUrl } from './security.ts';
import {
  DEFAULT_ROLES,
  EMPTY_PERMISSIONS,
  appendAuditLog,
  getDB,
  saveDB,
  type ServerUser,
} from './store.ts';
import { repairArabicMojibake } from './textSanitize.ts';

const router = Router();
const authRateLimiter = createRateLimiter('auth', 15, 5 * 60 * 1000);
const reportsRateLimiter = createRateLimiter('reports', 15, 5 * 60 * 1000);

// ==================== AUTH & AI ID & PROFILE ====================

// Sync Firebase Auth or Google GIS credential into server DB & get permissions + AI ID
router.post('/auth/firebase-sync', authRateLimiter, async (req, res) => {
  const { idToken, credential } = req.body || {};
  const rawToken = String(idToken || credential || '').trim();
  const fb = await verifyFirebaseOrGoogleToken(rawToken);
  if (!fb) {
    res.status(401).json({ error: 'تعذر التحقق من جلسة المصادقة.' });
    return;
  }
  const user = ensureFirebaseUserInDB(fb);
  if (user.isSuspended) {
    res.status(403).json({ error: 'تم إيقاف هذا الحساب من قِبل الإدارة.' });
    return;
  }
  const sessionToken = signSessionToken(user);
  const permissions = resolveUserPermissions(user);
  setSessionCookie(res, req, sessionToken);
  res.json({
    user: sanitizeUserForClient(user, true),
    permissions,
    sessionToken,
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Register with Email & Password
router.post('/auth/email-register', authRateLimiter, (req, res) => {
  const { displayName, username: rawUsername, email, password, bacTrack } = req.body || {};
  const cleanName = repairArabicMojibake(String(displayName || ''), '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFC')
    .slice(0, 80);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  const cleanTrack = String(bacTrack || 'العلوم الفيزيائية').trim().slice(0, 64);

  if (cleanName.length < 2 || !cleanEmail.includes('@') || cleanPass.length < 6) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفين فأكثر)، بريد إلكتروني صحيح، وكلمة مرور لا تقل عن 6 أحرف.' });
    return;
  }
  if (cleanEmail === 'alherbawy550@gmail.com') {
    res.status(403).json({ error: 'حساب المالك الرئيسي يُسجل عبر مصادقة Google الرسمية لضمان الأمان الكامل.' });
    return;
  }

  const db = getDB();
  if (db.platformConfig.registrationOpen === false) {
    res.status(403).json({ error: 'تم إغلاق التسجيل الجديد مؤقتاً من قِبل إدارة المنصة.' });
    return;
  }
  const emailTaken = Object.values(db.users).some((u) => (u.email || '').toLowerCase() === cleanEmail);
  if (emailTaken) {
    res.status(409).json({ error: 'البريد الإلكتروني مسجل مسبقاً، يرجى تسجيل الدخول.' });
    return;
  }

  const requestedUser = normalizeUsername(String(rawUsername || ''));
  if (requestedUser && Object.values(db.users).some((u) => u.username.toLowerCase() === requestedUser.toLowerCase())) {
    res.status(409).json({ error: 'اسم المستخدم محجوز بالفعل، اختر اسماً آخر.' });
    return;
  }

  const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const aiId = generateAiId();
  const { hash, salt } = hashSecret(cleanPass);
  const now = new Date().toISOString();
  const username = requestedUser || generateUniqueUsername(cleanName, db);

  const user: ServerUser = {
    uid,
    email: cleanEmail,
    aiId,
    username,
    displayName: cleanName,
    bacTrack: cleanTrack,
    avatarUrl: '',
    coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
    bio: 'طالب الثانية باكالوريا في منصة المنارة الشاملة',
    tier: 0,
    isTeacher: false,
    roleName: 'طالب / عضو',
    isVerified: false,
    isSuspended: false,
    points: 50,
    level: 1,
    studyMinutes: 0,
    quranHifzCount: 0,
    privacyLevel: 'public',
    badges: ['عضو جديد'],
    ownedRewards: [],
    passwordHash: hash,
    passwordSalt: salt,
    storageUsedBytes: 0,
    storageQuotaBytes: 50 * 1024 * 1024,
    wirdReminderTime: '06:00',
    createdAt: now,
    updatedAt: now,
  };

  db.users[uid] = user;
  db.aiIdToUid[aiId] = uid;
  saveDB(db);

  const sessionToken = signSessionToken(user);
  setSessionCookie(res, req, sessionToken);
  res.status(201).json({
    user: sanitizeUserForClient(user, true),
    permissions: resolveUserPermissions(user),
    sessionToken,
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Login with Email & Password (supports also username, and Owner PIN / password for alherbawy550@gmail.com)
router.post('/auth/email-login', authRateLimiter, (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  if (!cleanEmail || !cleanPass) {
    res.status(400).json({ error: 'البريد الإلكتروني وكلمة المرور مطلوبان.' });
    return;
  }

  const db = getDB();
  let user = Object.values(db.users).find(
    (u) => (u.email || '').toLowerCase() === cleanEmail || u.username.toLowerCase() === cleanEmail
  );

  // Special verified Owner recovery/direct login when Owner PIN matches
  if (cleanEmail === 'alherbawy550@gmail.com') {
    const validPassword = Boolean(user?.passwordHash && user?.passwordSalt && verifySecret(cleanPass, user.passwordHash, user.passwordSalt));
    const validOwnerPin = isOwnerSecondaryPinConfigured() && verifyOwnerSecondaryPin(cleanPass);
    if (!validPassword && !validOwnerPin) {
      res.status(401).json({
        error: user?.passwordHash
          ? 'كلمة المرور غير صحيحة لحساب المالك الرئيسي.'
          : 'لدخول المالك عبر البريد: سجّل عبر Google أولاً لتعيين كلمة مرور المالك من لوحة التحكم، أو أدخل رمز الأمان الخاص بالمالك.',
      });
      return;
    }
    if (!user) {
      user = ensureFirebaseUserInDB({
        uid: 'owner_alherbawy550',
        email: 'alherbawy550@gmail.com',
        emailVerified: true,
        displayName: 'المالك الرئيسي',
      });
    } else if (user.tier !== 1) {
      user.tier = 1;
      user.roleName = DEFAULT_ROLES.tier_1_owner.name;
      user.isVerified = true;
      user.isSuspended = false;
      saveDB(db);
    }
    const sessionToken = signSessionToken(user);
    setSessionCookie(res, req, sessionToken);
    res.json({
      user: sanitizeUserForClient(user, true),
      permissions: resolveUserPermissions(user),
      sessionToken,
      ownerPinConfigured: isOwnerSecondaryPinConfigured(),
    });
    return;
  }

  if (!user) {
    res.status(401).json({ error: 'لا يوجد حساب مطابق لهذا البريد الإلكتروني.' });
    return;
  }
  if (user.isSuspended) {
    res.status(403).json({ error: 'تم إيقاف هذا الحساب من قِبل الإدارة.' });
    return;
  }
  if (!user.passwordHash || !user.passwordSalt || !verifySecret(cleanPass, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'كلمة المرور غير صحيحة أو أن الحساب مسجل عبر Google / AI ID.' });
    return;
  }

  const sessionToken = signSessionToken(user);
  setSessionCookie(res, req, sessionToken);
  res.json({
    user: sanitizeUserForClient(user, true),
    permissions: resolveUserPermissions(user),
    sessionToken,
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Set/Update Owner Email Login Password (OWNER only)
router.post('/auth/set-owner-password', requireOwner, (req: AuthenticatedRequest, res) => {
  const cleanPass = String(req.body?.password || '');
  if (cleanPass.length < 6 || cleanPass.length > 128) {
    res.status(400).json({ error: 'يجب أن لا تقل كلمة مرور المالك عن 6 أحرف.' });
    return;
  }
  const db = getDB();
  const user = db.users[req.user!.uid];
  if (!user) {
    res.status(404).json({ error: 'حساب المالك غير موجود.' });
    return;
  }
  const { hash, salt } = hashSecret(cleanPass);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  user.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorUid: user.uid,
    actorAiId: user.aiId,
    actorName: user.displayName,
    action: 'تعيين كلمة مرور دخول المالك بالبريد',
    targetType: 'security',
    details: 'تم تفعيل الدخول المباشر للمالك بالبريد الإلكتروني وكلمة المرور',
  });
  saveDB(db);
  res.json({ ok: true });
});

// Claim/Switch to Owner session via configured Owner Secondary Security PIN
router.post('/auth/owner-pin-upgrade', requireAuth, authRateLimiter, (req: AuthenticatedRequest, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (!isOwnerSecondaryPinConfigured() || !verifyOwnerSecondaryPin(pin)) {
    res.status(403).json({ error: 'رمز أمان المالك غير صحيح أو غير مفعّل.' });
    return;
  }
  const ownerUser = ensureFirebaseUserInDB({
    uid: 'owner_alherbawy550',
    email: 'alherbawy550@gmail.com',
    emailVerified: true,
    displayName: req.user?.displayName || 'المالك الرئيسي',
  });
  const sessionToken = signSessionToken(ownerUser);
  setSessionCookie(res, req, sessionToken);
  res.json({
    user: sanitizeUserForClient(ownerUser, true),
    permissions: resolveUserPermissions(ownerUser),
    sessionToken,
    ownerPinConfigured: true,
  });
});

router.post('/auth/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

// Independent AI ID Account Registration (for independent account system)
router.post('/auth/ai-id-register', authRateLimiter, (req, res) => {
  const { displayName, username, pin, bacTrack } = req.body || {};
  const cleanName = repairArabicMojibake(String(displayName || ''), '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFC')
    .slice(0, 80);
  const rawUser = normalizeUsername(String(username || ''));
  const cleanPin = String(pin || '').trim();
  const cleanTrack = String(bacTrack || 'العلوم الفيزيائية').trim().slice(0, 64);

  if (cleanName.length < 2 || cleanPin.length < 4) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفين فأكثر) ورمز PIN لا يقل عن 4 خانات.' });
    return;
  }

  const db = getDB();
  if (db.platformConfig.registrationOpen === false) {
    res.status(403).json({ error: 'تم إغلاق التسجيل الجديد مؤقتاً من قِبل إدارة المنصة.' });
    return;
  }
  if (rawUser && rawUser.length >= 2) {
    const usernameTaken = Object.values(db.users).some((u) => u.username.toLowerCase() === rawUser.toLowerCase());
    if (usernameTaken) {
      res.status(409).json({ error: 'اسم المستخدم محجوز بالفعل، اختر اسماً آخر أو اتركه ليتم توليده من اسمك.' });
      return;
    }
  }
  const cleanUser = rawUser.length >= 2 ? rawUser : generateUniqueUsername(cleanName, db);

  const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const aiId = generateAiId();
  const { hash, salt } = hashSecret(cleanPin);
  const now = new Date().toISOString();

  const user: ServerUser = {
    uid,
    email: `${aiId.toLowerCase()}@aiid.almanara.local`,
    aiId,
    username: cleanUser,
    displayName: cleanName,
    bacTrack: cleanTrack,
    avatarUrl: '',
    coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
    bio: 'عضو مسجل عبر نظام AI ID المستقل',
    tier: 0,
    isTeacher: false,
    roleName: 'طالب / عضو',
    isVerified: false,
    isSuspended: false,
    points: 50,
    level: 1,
    studyMinutes: 0,
    quranHifzCount: 0,
    privacyLevel: 'public',
    badges: ['عضو AI ID'],
    ownedRewards: [],
    pinHash: hash,
    pinSalt: salt,
    storageUsedBytes: 0,
    storageQuotaBytes: 50 * 1024 * 1024,
    wirdReminderTime: '06:00',
    createdAt: now,
    updatedAt: now,
  };

  db.users[uid] = user;
  db.aiIdToUid[aiId] = uid;
  saveDB(db);

  const sessionToken = signSessionToken(user);
  setSessionCookie(res, req, sessionToken);
  res.status(201).json({
    user: sanitizeUserForClient(user, true),
    permissions: resolveUserPermissions(user),
    sessionToken,
  });
});

// Login via AI ID + PIN
router.post('/auth/ai-id-login', authRateLimiter, (req, res) => {
  const { aiId, pin } = req.body || {};
  const cleanId = String(aiId || '').trim().toUpperCase();
  const cleanPin = String(pin || '').trim();
  const db = getDB();
  const uid = db.aiIdToUid[cleanId];
  if (!uid || !db.users[uid]) {
    res.status(401).json({ error: 'معرّف AI ID غير موجود.' });
    return;
  }
  const user = db.users[uid];
  if (user.isSuspended) {
    res.status(403).json({ error: 'تم إيقاف هذا الحساب من قِبل الإدارة.' });
    return;
  }
  if (!user.pinHash || !user.pinSalt || !verifySecret(cleanPin, user.pinHash, user.pinSalt)) {
    res.status(401).json({ error: 'رمز الدخول (PIN) غير صحيح أو لم يتم تعيينه لهذا الحساب.' });
    return;
  }
  const sessionToken = signSessionToken(user);
  setSessionCookie(res, req, sessionToken);
  res.json({
    user: sanitizeUserForClient(user, true),
    permissions: resolveUserPermissions(user),
    sessionToken,
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Set/Update personal AI ID PIN
router.post('/auth/set-pin', requireAuth, (req: AuthenticatedRequest, res) => {
  const cleanPin = String(req.body?.pin || '').trim();
  if (cleanPin.length < 4 || cleanPin.length > 32) {
    res.status(400).json({ error: 'يجب أن يكون الرمز بين 4 و 32 خانة.' });
    return;
  }
  const db = getDB();
  const user = db.users[req.user!.uid];
  const { hash, salt } = hashSecret(cleanPin);
  user.pinHash = hash;
  user.pinSalt = salt;
  user.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const freshToken = signSessionToken(req.user!);
  setSessionCookie(res, req, freshToken);
  res.json({
    user: sanitizeUserForClient(req.user!, true),
    permissions: req.permissions,
    sessionToken: freshToken,
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Update profile (Digital City & Privacy Settings)
router.patch('/users/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const user = db.users[req.user!.uid];
  const { displayName, username, bio, avatarUrl, coverUrl, privacyLevel, wirdReminderTime, bacTrack } = req.body || {};

  if (username && username !== user.username) {
    const clean = normalizeUsername(String(username));
    if (clean.length < 2) {
      res.status(400).json({ error: 'اسم المستخدم قصير جداً (حرفان فأكثر).' });
      return;
    }
    const taken = Object.values(db.users).some((u) => u.uid !== user.uid && u.username.toLowerCase() === clean.toLowerCase());
    if (taken) {
      res.status(409).json({ error: 'اسم المستخدم مستخدم من قبل عضو آخر.' });
      return;
    }
    user.username = clean;
  }
  if (typeof displayName === 'string') {
    const normalized = repairArabicMojibake(displayName, '').trim().replace(/\s+/g, ' ').normalize('NFC').slice(0, 80);
    if (normalized.length >= 2) user.displayName = normalized;
  }
  if (typeof bio === 'string') user.bio = bio.slice(0, 500);
  if (typeof bacTrack === 'string' && bacTrack.trim()) user.bacTrack = bacTrack.trim().slice(0, 64);
  if (typeof avatarUrl === 'string') {
    const safeAvatar = validateSafeThumbnailUrl(avatarUrl);
    if (safeAvatar === null) {
      res.status(400).json({ error: 'رابط الصورة الشخصية غير صالح.' });
      return;
    }
    user.avatarUrl = safeAvatar;
  }
  if (typeof coverUrl === 'string') {
    const safeCover = validateSafeThumbnailUrl(coverUrl);
    if (safeCover === null) {
      res.status(400).json({ error: 'رابط صورة الغلاف غير صالح.' });
      return;
    }
    user.coverUrl = safeCover;
  }
  if (privacyLevel === 'public' || privacyLevel === 'friends' || privacyLevel === 'private') {
    user.privacyLevel = privacyLevel;
  }
  if (typeof wirdReminderTime === 'string') user.wirdReminderTime = wirdReminderTime.slice(0, 16);
  user.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ user: sanitizeUserForClient(user, true) });
});

// Search users / Digital City Directory (authenticated only)
router.get('/users/search', requireAuth, (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const db = getDB();
  const isMod = Boolean(req.user && req.user.tier >= 1 && req.user.tier <= 10);
  const users = Object.values(db.users)
    .filter((u) => {
      if (u.uid === req.user?.uid) return true;
      if (!isMod && u.privacyLevel === 'private') return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.aiId.toLowerCase().includes(q)
      );
    })
    .slice(0, 40)
    .map((u) => sanitizeUserForClient(u, isMod && req.user?.tier === 1));
  res.json({ users });
});

// Digital City Showcase for a specific user (authenticated only)
router.get('/digital-city/:identifier', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const id = String(req.params.identifier);
  const uid = db.aiIdToUid[id.toUpperCase()] || id;
  const target = db.users[uid];
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود في المدينة الرقمية.' });
    return;
  }
  const isSelfOrOwner = req.user?.uid === target.uid || req.user?.tier === 1;
  if (target.privacyLevel === 'private' && !isSelfOrOwner) {
    res.status(403).json({ error: 'هذه المساحة الشخصية مضبوطة على الوضع الخاص.' });
    return;
  }
  const publicFiles = db.files.filter((f) => f.ownerUid === target.uid && (f.visibility === 'public' || isSelfOrOwner)).slice(0, 20);
  const publicPosts = db.posts.filter((p) => p.authorUid === target.uid).slice(0, 20);
  const certificates = db.certificates.filter((c) => c.userId === target.uid);
  res.json({
    profile: sanitizeUserForClient(target, isSelfOrOwner),
    files: publicFiles,
    posts: publicPosts,
    certificates,
  });
});

// ==================== GLOBAL CONFIG & UNIFIED SEARCH ====================

router.get('/config', (_req, res) => {
  const db = getDB();
  res.json({
    config: db.platformConfig,
    roles: Object.values(db.roles).sort((a, b) => a.tier - b.tier),
  });
});

router.get('/search', requireAuth, (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ courses: [], exams: [], files: [], users: [], tournaments: [] });
    return;
  }
  const db = getDB();
  const uid = req.user!.uid;
  res.json({
    courses: db.courses.filter((c) => `${c.title} ${c.subject} ${c.stage} ${c.bacTrack || ''}`.toLowerCase().includes(q)).slice(0, 10),
    exams: db.exams.filter((e) => `${e.title} ${e.subject}`.toLowerCase().includes(q)).slice(0, 10),
    files: db.files
      .filter((f) => (f.visibility === 'public' || f.ownerUid === uid) && `${f.title} ${f.textPreview || ''}`.toLowerCase().includes(q))
      .slice(0, 10),
    users: Object.values(db.users)
      .filter((u) => u.privacyLevel !== 'private' && `${u.displayName} ${u.aiId} ${u.username}`.toLowerCase().includes(q))
      .slice(0, 10)
      .map((u) => sanitizeUserForClient(u, false)),
    tournaments: db.tournaments.filter((t) => t.title.toLowerCase().includes(q)).slice(0, 10),
  });
});

// ==================== EDUCATION & SMART ACADEMY ====================

router.get('/education/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const isStaff = isStaffModerator(req.user);
  res.json({
    subjects: db.subjects || [],
    courses: db.courses,
    assignments: db.assignments,
    submissions: db.submissions.filter((s) => s.studentUid === uid || isStaff),
    dailyChallenges: db.dailyChallenges,
    studySessions: db.studySessions.filter((s) => s.userId === uid),
    certificates: db.certificates.filter((c) => c.userId === uid),
  });
});

router.post('/education/subjects', requireStaff, (req: AuthenticatedRequest, res) => {
  const { name, stage, grade, bacTrack, description, accentColor, coverImageUrl } = req.body || {};
  const cleanName = String(name || '').trim().normalize('NFC').slice(0, 80);
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'اسم المادة الدراسية مطلوب (حرفان فأكثر).' });
    return;
  }
  let safeCover = '';
  if (coverImageUrl) {
    const checked = validateSafeThumbnailUrl(coverImageUrl);
    if (checked === null) {
      res.status(400).json({ error: 'صورة غلاف المادة غير صالحة أو غير آمنة.' });
      return;
    }
    safeCover = checked;
  }
  const db = getDB();
  db.subjects = Array.isArray(db.subjects) ? db.subjects : [];
  if (db.subjects.length >= 120) {
    res.status(400).json({ error: 'تم الوصول إلى الحد الأقصى لعدد المواد.' });
    return;
  }
  const exists = db.subjects.find((s) => String(s.name || '').toLowerCase() === cleanName.toLowerCase());
  if (exists) {
    res.status(409).json({ error: 'هذه المادة مضافة بالفعل.' });
    return;
  }
  const subject = {
    id: `sub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    name: cleanName,
    stage: String(stage || 'الكل').trim().slice(0, 64),
    grade: String(grade || 'جميع الصفوف').trim().slice(0, 64),
    bacTrack: String(bacTrack || 'جميع المسالك').trim().slice(0, 64),
    description: String(description || '').trim().slice(0, 400),
    accentColor: String(accentColor || '#2563EB').trim().slice(0, 24),
    coverImageUrl: safeCover,
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    createdAt: new Date().toISOString(),
  };
  db.subjects.push(subject);
  saveDB(db);
  res.status(201).json({ subject, subjects: db.subjects });
});

router.delete('/education/subjects/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.subjects = Array.isArray(db.subjects) ? db.subjects : [];
  const idx = db.subjects.findIndex((s) => s.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'المادة غير موجودة.' });
    return;
  }
  db.subjects.splice(idx, 1);
  saveDB(db);
  res.json({ ok: true, deleted: true, subjects: db.subjects });
});

router.post('/education/courses', requireStaff, (req: AuthenticatedRequest, res) => {
  const {
    title,
    stage,
    grade,
    bacTrack,
    subject,
    level,
    description,
    thumbnailUrl,
    unitTitle,
    lessonTitle,
    lessonSummary,
    durationMin,
    videoUrl,
    lessonThumbnailUrl,
    lessonImages,
    flashcards,
  } = req.body || {};
  if (!title || !stage || !grade) {
    res.status(400).json({ error: 'عنوان الكورس والمرحلة والشعبة مطلوبة.' });
    return;
  }

  let safeCourseThumb = '';
  if (thumbnailUrl) {
    const checked = validateSafeThumbnailUrl(thumbnailUrl);
    if (checked === null) {
      res.status(400).json({ error: 'رابط أو صيغة صورة غلاف الكورس غير آمنة أو غير مدعومة.' });
      return;
    }
    safeCourseThumb = checked;
  }

  let safeLessonVideo = '';
  if (videoUrl) {
    const checked = validateSafeExternalUrl(videoUrl, true);
    if (checked === null) {
      res.status(400).json({ error: 'رابط فيديو الدرس غير صالح. استخدم رابط https:// أو http:// موثوق.' });
      return;
    }
    safeLessonVideo = checked;
  }

  let safeLessonThumb = safeCourseThumb;
  if (lessonThumbnailUrl) {
    const checked = validateSafeThumbnailUrl(lessonThumbnailUrl);
    if (checked === null) {
      res.status(400).json({ error: 'صورة غلاف الدرس غير صالحة.' });
      return;
    }
    safeLessonThumb = checked;
  }

  const safeLessonImages: string[] = Array.isArray(lessonImages)
    ? lessonImages
        .slice(0, 12)
        .map((img: unknown) => validateSafeThumbnailUrl(img))
        .filter((v): v is string => Boolean(v))
    : [];

  const db = getDB();
  const now = new Date().toISOString();
  const cleanTitle = String(title).trim().slice(0, 140);
  const course = {
    id: `course_${Date.now()}`,
    title: cleanTitle,
    stage: String(stage).trim().slice(0, 64),
    grade: String(grade).trim().slice(0, 64),
    bacTrack: String(bacTrack || grade || 'الثانية باكالوريا').trim().slice(0, 64),
    subject: String(subject || cleanTitle).trim().slice(0, 64),
    level: ['مبتدئ', 'متوسط', 'متقدم'].includes(level) ? level : 'متوسط',
    description: String(description || '').trim().slice(0, 1200),
    thumbnailUrl: safeCourseThumb,
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    visibility: 'public',
    enrolledUids: [req.user!.uid],
    ratingAvg: 5,
    ratingCount: 0,
    units: [
      {
        id: `unit_${Date.now()}`,
        title: String(unitTitle || 'الوحدة الأولى: المدخل التأسيسي').trim().slice(0, 120),
        lessons: lessonTitle
          ? [
              {
                id: `lesson_${Date.now()}`,
                title: String(lessonTitle).trim().slice(0, 140),
                durationMin: Math.max(1, Number(durationMin) || 15),
                videoUrl: safeLessonVideo,
                thumbnailUrl: safeLessonThumb,
                images: safeLessonImages,
                summary: String(lessonSummary || '').trim() || 'محتوى وشرح الدرس التفاعلي.',
                mindMap: {
                  root: String(lessonTitle).trim(),
                  branches: [{ label: 'الأفكار الرئيسية', children: ['المفهوم الأساسي', 'التطبيق العملي'] }],
                },
                flashcards: Array.isArray(flashcards) && flashcards.length
                  ? flashcards
                  : [{ front: `ما المحور الرئيسي في ${lessonTitle}؟`, back: lessonSummary || 'فهم القاعدة الأساسية وتطبيقها.' }],
                attachments: [],
                archived: false,
              },
            ]
          : [],
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
  db.courses.unshift(course);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إضافة كورس تعليمي',
    targetType: 'course',
    targetId: course.id,
    details: cleanTitle,
  });
  saveDB(db);
  res.status(201).json({ course });
});

router.patch('/education/courses/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const { title, stage, grade, bacTrack, subject, level, description, thumbnailUrl } = req.body || {};
  if (typeof title === 'string' && title.trim().length >= 2) course.title = title.trim().slice(0, 140);
  if (typeof stage === 'string' && stage.trim()) course.stage = stage.trim().slice(0, 64);
  if (typeof grade === 'string' && grade.trim()) course.grade = grade.trim().slice(0, 64);
  if (typeof bacTrack === 'string' && bacTrack.trim()) course.bacTrack = bacTrack.trim().slice(0, 64);
  if (typeof subject === 'string' && subject.trim()) course.subject = subject.trim().slice(0, 64);
  if (['مبتدئ', 'متوسط', 'متقدم'].includes(level)) course.level = level;
  if (typeof description === 'string') course.description = description.trim().slice(0, 1200);
  if (thumbnailUrl !== undefined) {
    if (!thumbnailUrl) {
      course.thumbnailUrl = '';
    } else {
      const checked = validateSafeThumbnailUrl(thumbnailUrl);
      if (checked === null) {
        res.status(400).json({ error: 'صورة غلاف الكورس غير صالحة.' });
        return;
      }
      course.thumbnailUrl = checked;
    }
  }
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ course });
});

router.post('/education/courses/:id/units', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  if (title.length < 2) {
    res.status(400).json({ error: 'عنوان الوحدة مطلوب (حرفان فأكثر).' });
    return;
  }
  course.units = Array.isArray(course.units) ? course.units : [];
  const unit = {
    id: `unit_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    title,
    lessons: [],
  };
  course.units.push(unit);
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.status(201).json({ course, unit });
});

router.patch('/education/courses/:id/units/:unitId', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const unit = (course.units || []).find((u: any) => u.id === req.params.unitId);
  if (!unit) {
    res.status(404).json({ error: 'الوحدة غير موجودة.' });
    return;
  }
  const title = String(req.body?.title || '').trim().slice(0, 120);
  if (title.length < 2) {
    res.status(400).json({ error: 'عنوان الوحدة مطلوب.' });
    return;
  }
  unit.title = title;
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ course, unit });
});

router.delete('/education/courses/:id/units/:unitId', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  course.units = (course.units || []).filter((u: any) => u.id !== req.params.unitId);
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ course, deleted: true });
});

router.post('/education/courses/:id/enroll', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  course.enrolledUids = Array.isArray(course.enrolledUids) ? course.enrolledUids : [];
  if (!course.enrolledUids.includes(req.user!.uid)) {
    course.enrolledUids.push(req.user!.uid);
    saveDB(db);
  }
  res.json({ course });
});

router.post('/education/courses/:id/lessons', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const { unitId, newUnitTitle, title, summary, durationMin, videoUrl, thumbnailUrl, images, attachments } = req.body || {};
  if (!title || typeof title !== 'string') {
    res.status(400).json({ error: 'عنوان الدرس مطلوب.' });
    return;
  }

  let safeVideo = '';
  if (videoUrl) {
    const checked = validateSafeExternalUrl(videoUrl, true);
    if (checked === null) {
      res.status(400).json({ error: 'رابط الفيديو غير صالح. يجب أن يبدأ بـ https:// أو http://.' });
      return;
    }
    safeVideo = checked;
  }

  let safeThumb = course.thumbnailUrl || '';
  if (thumbnailUrl) {
    const checked = validateSafeThumbnailUrl(thumbnailUrl);
    if (checked === null) {
      res.status(400).json({ error: 'صورة الغلاف المرفقة غير صالحة.' });
      return;
    }
    safeThumb = checked;
  }

  const safeImages: string[] = Array.isArray(images)
    ? images
        .slice(0, 12)
        .map((img: unknown) => validateSafeThumbnailUrl(img))
        .filter((v): v is string => Boolean(v))
    : [];

  const safeAttachments = Array.isArray(attachments)
    ? attachments
        .slice(0, 10)
        .map((att: any) => {
          const safeUrl = validateSafeExternalUrl(att?.url, true);
          if (!safeUrl) return null;
          return {
            title: String(att?.title || 'ملف مرفق').trim().slice(0, 120),
            url: safeUrl,
            mimeType: String(att?.mimeType || 'application/pdf').slice(0, 80),
          };
        })
        .filter(Boolean)
    : [];

  course.units = Array.isArray(course.units) ? course.units : [];
  let targetUnit = unitId ? course.units.find((u: any) => u.id === unitId) : course.units[0];
  if (newUnitTitle && String(newUnitTitle).trim()) {
    targetUnit = {
      id: `unit_${Date.now()}`,
      title: String(newUnitTitle).trim().slice(0, 120),
      lessons: [],
    };
    course.units.push(targetUnit);
  }
  if (!targetUnit) {
    targetUnit = { id: `unit_${Date.now()}`, title: 'الوحدة الأولى', lessons: [] };
    course.units.push(targetUnit);
  }
  const cleanLessonTitle = title.trim().slice(0, 140);
  const lesson = {
    id: `lesson_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    title: cleanLessonTitle,
    durationMin: Math.max(1, Number(durationMin) || 15),
    videoUrl: safeVideo,
    thumbnailUrl: safeThumb,
    images: safeImages,
    summary: String(summary || '').trim() || 'ملخص وشرح الدرس.',
    mindMap: {
      root: cleanLessonTitle,
      branches: [{ label: 'محاور الدرس', children: ['المفاهيم الأساسية', 'أمثلة وتطبيقات'] }],
    },
    flashcards: [{ front: `ما الفكرة الرئيسية في ${cleanLessonTitle}؟`, back: String(summary || 'مراجعة نقاط الدرس الأساسية.').trim() }],
    attachments: safeAttachments,
    archived: false,
  };
  targetUnit.lessons = Array.isArray(targetUnit.lessons) ? targetUnit.lessons : [];
  targetUnit.lessons.push(lesson);
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.status(201).json({ course, lesson });
});

router.patch('/education/courses/:id/lessons/:lessonId', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  let targetLesson: any = null;
  for (const unit of course.units || []) {
    const found = (unit.lessons || []).find((l: any) => l.id === req.params.lessonId);
    if (found) {
      targetLesson = found;
      break;
    }
  }
  if (!targetLesson) {
    res.status(404).json({ error: 'الدرس غير موجود.' });
    return;
  }
  const { title, summary, durationMin, videoUrl, thumbnailUrl, images } = req.body || {};
  if (typeof title === 'string' && title.trim()) targetLesson.title = title.trim().slice(0, 140);
  if (typeof summary === 'string') targetLesson.summary = summary.trim();
  if (durationMin !== undefined) targetLesson.durationMin = Math.max(1, Number(durationMin) || 15);
  if (videoUrl !== undefined) {
    if (!videoUrl) {
      targetLesson.videoUrl = '';
    } else {
      const checked = validateSafeExternalUrl(videoUrl, true);
      if (checked === null) {
        res.status(400).json({ error: 'رابط الفيديو غير صالح.' });
        return;
      }
      targetLesson.videoUrl = checked;
    }
  }
  if (thumbnailUrl !== undefined) {
    if (!thumbnailUrl) {
      targetLesson.thumbnailUrl = '';
    } else {
      const checked = validateSafeThumbnailUrl(thumbnailUrl);
      if (checked === null) {
        res.status(400).json({ error: 'صورة الدرس غير صالحة.' });
        return;
      }
      targetLesson.thumbnailUrl = checked;
    }
  }
  if (Array.isArray(images)) {
    targetLesson.images = images
      .slice(0, 12)
      .map((img: unknown) => validateSafeThumbnailUrl(img))
      .filter((v): v is string => Boolean(v));
  }
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ course, lesson: targetLesson });
});

router.delete('/education/courses/:id/lessons/:lessonId', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  for (const unit of course.units || []) {
    unit.lessons = (unit.lessons || []).filter((l: any) => l.id !== req.params.lessonId);
  }
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ course, deleted: true });
});

router.delete('/education/courses/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const idx = db.courses.findIndex((c) => c.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  db.courses.splice(idx, 1);
  saveDB(db);
  res.json({ deleted: true });
});

router.post('/education/certificates/claim', requireAuth, (req: AuthenticatedRequest, res) => {
  const { courseId, courseTitle } = req.body || {};
  if (!courseId) {
    res.status(400).json({ error: 'معرف الكورس مطلوب.' });
    return;
  }
  const db = getDB();
  const already = db.certificates.find((c) => c.userId === req.user!.uid && c.courseId === courseId);
  if (already) {
    res.json({ certificate: already });
    return;
  }
  const cert = {
    id: `cert_course_${Date.now()}`,
    userId: req.user!.uid,
    userName: req.user!.displayName,
    courseId,
    title: `شهادة إتمام كورس: ${courseTitle || 'كورس أكاديمي'}`,
    scoreText: '100% مكتمل',
    issuedAt: new Date().toISOString(),
  };
  db.certificates.unshift(cert);
  db.users[req.user!.uid].points += 100;
  saveDB(db);
  res.status(201).json({ certificate: cert, points: db.users[req.user!.uid].points });
});

router.post('/education/assignments', requireStaff, (req: AuthenticatedRequest, res) => {
  const { courseId, title, description, dueAt, maxScore } = req.body || {};
  if (!title) {
    res.status(400).json({ error: 'عنوان الواجب مطلوب.' });
    return;
  }
  const db = getDB();
  const assignment = {
    id: `assign_${Date.now()}`,
    courseId: courseId || 'general',
    title,
    description: description || '',
    authorUid: req.user!.uid,
    dueAt: dueAt || new Date(Date.now() + 7 * 86400000).toISOString(),
    maxScore: Number(maxScore) || 20,
    createdAt: new Date().toISOString(),
  };
  db.assignments.unshift(assignment);
  saveDB(db);
  res.status(201).json({ assignment });
});

router.post('/education/submissions', requireAuth, (req: AuthenticatedRequest, res) => {
  const { assignmentId, answerText, fileId } = req.body || {};
  if (!assignmentId || (!answerText && !fileId)) {
    res.status(400).json({ error: 'الإجابة أو الملف المرفق مطلوب.' });
    return;
  }
  const db = getDB();
  const sub = {
    id: `sub_${Date.now()}`,
    assignmentId,
    studentUid: req.user!.uid,
    studentName: req.user!.displayName,
    studentAiId: req.user!.aiId,
    answerText: String(answerText || '').slice(0, 5000),
    fileId: fileId || null,
    status: 'submitted',
    score: null,
    feedback: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.submissions.unshift(sub);
  db.users[req.user!.uid].points += 15;
  saveDB(db);
  res.status(201).json({ submission: sub });
});

router.post('/education/submissions/:id/grade', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const sub = db.submissions.find((s) => s.id === req.params.id);
  if (!sub) {
    res.status(404).json({ error: 'التسليم غير موجود.' });
    return;
  }
  sub.status = 'graded';
  sub.score = Number(req.body?.score) || 0;
  sub.feedback = String(req.body?.feedback || '');
  sub.updatedAt = new Date().toISOString();
  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    recipientUid: sub.studentUid,
    title: 'تم تصحيح واجبك الدراسي',
    body: `حصلت على ${sub.score} درجة. ${sub.feedback}`,
    category: 'education',
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  saveDB(db);
  res.json({ submission: sub });
});

router.post('/education/study-sessions', requireAuth, (req: AuthenticatedRequest, res) => {
  const { subject, minutes, mode } = req.body || {};
  const mins = Math.min(240, Math.max(1, Number(minutes) || 25));
  const db = getDB();
  const session = {
    id: `sess_${Date.now()}`,
    userId: req.user!.uid,
    subject: String(subject || 'مذاكرة عامة'),
    minutes: mins,
    mode: mode || 'focus',
    createdAt: new Date().toISOString(),
  };
  db.studySessions.unshift(session);
  const u = db.users[req.user!.uid];
  u.studyMinutes += mins;
  u.points += Math.round(mins / 5) * 2;
  u.level = Math.max(1, Math.floor(u.points / 150) + 1);
  saveDB(db);
  res.status(201).json({ session, studyMinutes: u.studyMinutes, points: u.points, level: u.level });
});

router.post('/education/rate-lesson', requireAuth, (req: AuthenticatedRequest, res) => {
  const { courseId, rating, comment } = req.body || {};
  const score = Math.min(5, Math.max(1, Number(rating) || 5));
  const db = getDB();
  const course = db.courses.find((c) => c.id === courseId);
  if (course) {
    const total = (course.ratingAvg || 5) * (course.ratingCount || 0) + score;
    course.ratingCount = (course.ratingCount || 0) + 1;
    course.ratingAvg = Number((total / course.ratingCount).toFixed(1));
  }
  db.lessonRatings.unshift({
    id: `rat_${Date.now()}`,
    courseId,
    userId: req.user!.uid,
    rating: score,
    comment: String(comment || '').slice(0, 300),
    createdAt: new Date().toISOString(),
  });
  saveDB(db);
  res.json({ ok: true, course });
});

// ==================== EXAMS, QUESTION BANK & APPEALS ====================

router.get('/exams', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const isStaff = isStaffModerator(req.user);
  res.json({
    exams: db.exams,
    questionBank: db.questionBank,
    attempts: db.examAttempts.filter((a) => a.userId === uid || isStaff),
    appeals: db.examAppeals.filter((ap) => ap.userId === uid || isStaff),
  });
});

router.post('/exams', requireStaff, (req: AuthenticatedRequest, res) => {
  const { title, subject, stage, category, durationMinutes, sections, randomizeQuestions, randomizeChoices, showCorrectAnswers } = req.body || {};
  if (!title || !sections?.length) {
    res.status(400).json({ error: 'عنوان الامتحان وأقسام الأسئلة مطلوبة.' });
    return;
  }
  const db = getDB();
  const exam = {
    id: `exam_${Date.now()}`,
    title,
    subject: subject || 'عام',
    stage: stage || 'عام',
    category: category || 'اختبار تدريبي',
    durationMinutes: Math.max(1, Number(durationMinutes) || 20),
    randomizeQuestions: Boolean(randomizeQuestions),
    randomizeChoices: Boolean(randomizeChoices),
    showCorrectAnswers: showCorrectAnswers !== false,
    visibility: 'public',
    authorUid: req.user!.uid,
    sections,
    createdAt: new Date().toISOString(),
  };
  db.exams.unshift(exam);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إنشاء امتحان جديد',
    targetType: 'exam',
    targetId: exam.id,
    details: title,
  });
  saveDB(db);
  res.status(201).json({ exam });
});

router.post('/question-bank', requireStaff, (req: AuthenticatedRequest, res) => {
  const { subject, lessonId, difficulty, type, prompt, choices, correctAnswer, points } = req.body || {};
  if (!prompt) {
    res.status(400).json({ error: 'نص السؤال مطلوب.' });
    return;
  }
  const db = getDB();
  const q = {
    id: `qb_${Date.now()}`,
    subject: subject || 'عام',
    lessonId: lessonId || 'general',
    difficulty: difficulty || 'متوسط',
    type: type || 'mcq',
    prompt,
    choices: Array.isArray(choices) ? choices : [],
    correctAnswer: String(correctAnswer || ''),
    points: Number(points) || 2,
  };
  db.questionBank.unshift(q);
  saveDB(db);
  res.status(201).json({ question: q });
});

// Submit exam & auto-grade objective questions + issue certificate if >= 80%
router.post('/exams/:id/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const exam = db.exams.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'الامتحان غير موجود.' });
    return;
  }
  const answers: Record<string, string> = req.body?.answers || {};
  let autoScore = 0;
  let maxScore = 0;
  let hasEssay = false;
  const breakdown: any[] = [];

  for (const sec of exam.sections || []) {
    for (const q of sec.questions || []) {
      const qPts = Number(q.points) || 1;
      maxScore += qPts;
      const userAns = String(answers[q.id] || '').trim();
      if (q.type === 'essay') {
        hasEssay = true;
        breakdown.push({ questionId: q.id, prompt: q.prompt, type: q.type, userAns, correctAnswer: q.correctAnswer, earned: 0, max: qPts, pendingManual: true });
      } else {
        const isCorrect = userAns.toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase();
        const earned = isCorrect ? qPts : 0;
        autoScore += earned;
        breakdown.push({ questionId: q.id, prompt: q.prompt, type: q.type, userAns, correctAnswer: exam.showCorrectAnswers ? q.correctAnswer : 'مخفي', earned, max: qPts, isCorrect });
      }
    }
  }

  const attempt = {
    id: `att_${Date.now()}`,
    examId: exam.id,
    examTitle: exam.title,
    subject: exam.subject,
    userId: req.user!.uid,
    userName: req.user!.displayName,
    userAiId: req.user!.aiId,
    answers,
    breakdown,
    score: autoScore,
    maxScore,
    status: hasEssay ? 'submitted' : 'graded',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.examAttempts.unshift(attempt);
  const u = db.users[req.user!.uid];
  u.points += autoScore * 2;
  u.level = Math.max(1, Math.floor(u.points / 150) + 1);

  if (maxScore > 0 && autoScore / maxScore >= 0.8) {
    db.certificates.unshift({
      id: `cert_${Date.now()}`,
      userId: u.uid,
      userName: u.displayName,
      userAiId: u.aiId,
      title: `شهادة تفوق في ${exam.title}`,
      scoreText: `${autoScore} / ${maxScore}`,
      issuedAt: new Date().toISOString(),
    });
  }
  saveDB(db);
  res.status(201).json({ attempt });
});

// Appeal exam grade
router.post('/exams/appeals', requireAuth, (req: AuthenticatedRequest, res) => {
  const { attemptId, reason } = req.body || {};
  if (!attemptId || !reason) {
    res.status(400).json({ error: 'بيانات التظلم مطلوبة.' });
    return;
  }
  const db = getDB();
  const attempt = db.examAttempts.find((a) => a.id === attemptId && a.userId === req.user!.uid);
  if (!attempt) {
    res.status(404).json({ error: 'المحاولة الاختبارية غير موجودة.' });
    return;
  }
  attempt.status = 'appealed';
  const appeal = {
    id: `app_${Date.now()}`,
    attemptId,
    examTitle: attempt.examTitle,
    userId: req.user!.uid,
    userName: req.user!.displayName,
    reason: String(reason).slice(0, 1000),
    status: 'open',
    newScore: null,
    createdAt: new Date().toISOString(),
  };
  db.examAppeals.unshift(appeal);
  saveDB(db);
  res.status(201).json({ appeal });
});

// Re-grade attempt or resolve appeal by authorized admin/teacher
router.post('/exams/appeals/:id/resolve', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const appeal = db.examAppeals.find((ap) => ap.id === req.params.id);
  if (!appeal) {
    res.status(404).json({ error: 'التظلم غير موجود.' });
    return;
  }
  const newScore = Number(req.body?.newScore);
  const note = String(req.body?.note || '');
  const attempt = db.examAttempts.find((a) => a.id === appeal.attemptId);
  if (attempt && Number.isFinite(newScore)) {
    attempt.score = Math.min(attempt.maxScore, Math.max(0, newScore));
    attempt.status = 'graded';
    attempt.updatedAt = new Date().toISOString();
  }
  appeal.status = 'resolved';
  appeal.newScore = newScore;
  appeal.resolutionNote = note;
  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    recipientUid: appeal.userId,
    title: 'تمت مراجعة تظلمك في الامتحان',
    body: `الدرجة المحدثة: ${newScore}. ${note}`,
    category: 'exam',
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إعادة تصحيح درجة تظلم',
    targetType: 'exam_appeal',
    targetId: appeal.id,
    details: `الدرجة الجديدة: ${newScore}`,
  });
  saveDB(db);
  res.json({ appeal, attempt });
});

// ==================== GAMES, REWARD SHOP & TOURNAMENTS ====================

router.get('/games/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const leaderboard = Object.values(db.users)
    .filter((u) => !u.isSuspended)
    .sort((a, b) => b.points - a.points)
    .slice(0, 20)
    .map((u) => sanitizeUserForClient(u, false));
  res.json({
    leaderboard,
    tournaments: db.tournaments,
    matches: db.gameMatches.slice(0, 30),
    rewardShop: db.rewardShop,
  });
});

router.post('/games/score', requireAuth, (req: AuthenticatedRequest, res) => {
  const { gameType, scoreEarned, won } = req.body || {};
  const pts = Math.min(200, Math.max(0, Number(scoreEarned) || 10));
  const db = getDB();
  const u = db.users[req.user!.uid];
  u.points += pts;
  u.level = Math.max(1, Math.floor(u.points / 150) + 1);
  if (won && !u.badges.includes('بطل المسابقات')) {
    u.badges.push('بطل المسابقات');
  }
  const match = {
    id: `match_${Date.now()}`,
    gameType: String(gameType || 'general'),
    playerUid: u.uid,
    playerName: u.displayName,
    playerAiId: u.aiId,
    scoreEarned: pts,
    won: Boolean(won),
    createdAt: new Date().toISOString(),
  };
  db.gameMatches.unshift(match);
  saveDB(db);
  res.json({ points: u.points, level: u.level, badges: u.badges, match });
});

router.post('/games/shop/buy', requireAuth, (req: AuthenticatedRequest, res) => {
  const { rewardId } = req.body || {};
  const db = getDB();
  const reward = db.rewardShop.find((r) => r.id === rewardId);
  if (!reward) {
    res.status(404).json({ error: 'المكافأة غير موجودة.' });
    return;
  }
  const u = db.users[req.user!.uid];
  if (u.ownedRewards.includes(reward.id)) {
    res.status(400).json({ error: 'تمتلك هذه المكافأة بالفعل.' });
    return;
  }
  if (u.points < reward.cost) {
    res.status(400).json({ error: 'نقاطك غير كافية لشراء هذه المكافأة.' });
    return;
  }
  u.points -= reward.cost;
  u.ownedRewards.push(reward.id);
  if (!u.badges.includes(reward.name)) u.badges.push(reward.name);
  saveDB(db);
  res.json({ points: u.points, ownedRewards: u.ownedRewards, badges: u.badges });
});

router.post('/games/tournaments', requireAuth, (req: AuthenticatedRequest, res) => {
  const { title, gameType, mode } = req.body || {};
  if (!title) {
    res.status(400).json({ error: 'اسم البطولة مطلوب.' });
    return;
  }
  const db = getDB();
  const tournament = {
    id: `tourn_${Date.now()}`,
    title,
    gameType: gameType || 'quiz_blitz',
    mode: mode || 'teams',
    status: 'open',
    participants: [req.user!.displayName],
    teams: [
      { name: 'الفريق الأول', members: [req.user!.displayName], score: 0 },
      { name: 'الفريق الثاني', members: [], score: 0 },
    ],
    bracket: [],
    creatorUid: req.user!.uid,
    createdAt: new Date().toISOString(),
  };
  db.tournaments.unshift(tournament);
  saveDB(db);
  res.status(201).json({ tournament });
});

router.post('/games/tournaments/:id/join', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const t = db.tournaments.find((x) => x.id === req.params.id);
  if (!t) {
    res.status(404).json({ error: 'البطولة غير موجودة.' });
    return;
  }
  const name = req.user!.displayName;
  if (!t.participants.includes(name)) {
    t.participants.push(name);
    // Automatic team balancing
    const teamA = t.teams[0];
    const teamB = t.teams[1];
    if (teamA.members.length <= teamB.members.length) {
      teamA.members.push(name);
    } else {
      teamB.members.push(name);
    }
    saveDB(db);
  }
  res.json({ tournament: t });
});

// ==================== COMMUNITY, CHATS, NOTIFICATIONS, REPORTS ====================

router.get('/community/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const sortedPosts = [...(db.posts || [])]
    .sort((a: any, b: any) => {
      if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .slice(0, 50);
  res.json({
    posts: sortedPosts,
    conversations: db.conversations,
    messages: db.messages,
    friendships: db.friendships.filter((f) => f.fromUid === uid || f.toUid === uid),
    notifications: db.notifications.filter((n) => n.recipientUid === uid).slice(0, 40),
    calendarEvents: db.calendarEvents.filter((e) => e.userId === uid),
  });
});

router.post('/community/posts', requireAuth, (req: AuthenticatedRequest, res) => {
  const content = String(req.body?.content || '').trim();
  const rawImage = req.body?.imageUrl;
  let safeImageUrl = '';
  if (rawImage) {
    const checked = validateSafeThumbnailUrl(rawImage);
    if (checked === null) {
      res.status(400).json({ error: 'الصورة المرفقة بالمنشور غير صالحة أو غير مدعومة.' });
      return;
    }
    safeImageUrl = checked;
  }
  if (!content && !safeImageUrl) {
    res.status(400).json({ error: 'يرجى كتابة محتوى المنشور أو إرفاق صورة.' });
    return;
  }
  const allowedCategories = ['نقاش عام', 'استفسار درس', 'ملخصات وفوائد', 'إعلانات الإدارة'];
  const requestedCategory = String(req.body?.category || 'نقاش عام').trim();
  const category =
    requestedCategory === 'إعلانات الإدارة' && !isStaffModerator(req.user)
      ? 'نقاش عام'
      : allowedCategories.includes(requestedCategory)
      ? requestedCategory
      : 'نقاش عام';

  const db = getDB();
  const post = {
    id: `post_${Date.now()}`,
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    authorAiId: req.user!.aiId,
    authorTier: req.user!.tier,
    authorRoleName: req.user!.roleName,
    category,
    imageUrl: safeImageUrl,
    isPinned: false,
    content: (content || 'مشاركة صورة').slice(0, 2000),
    likes: [] as string[],
    comments: [] as any[],
    createdAt: new Date().toISOString(),
  };
  db.posts.unshift(post);
  saveDB(db);
  res.status(201).json({ post });
});

router.post('/community/posts/:id/pin', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'المنشور غير موجود.' });
    return;
  }
  post.isPinned = !post.isPinned;
  saveDB(db);
  res.json({ post });
});

router.delete('/community/posts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const idx = db.posts.findIndex((p) => p.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'المنشور غير موجود.' });
    return;
  }
  const target = db.posts[idx];
  if (target.authorUid !== req.user!.uid && !isStaffModerator(req.user)) {
    res.status(403).json({ error: 'يمكن لصاحب المنشور أو الإدارة فقط حذفه.' });
    return;
  }
  db.posts.splice(idx, 1);
  saveDB(db);
  res.json({ deleted: true });
});

router.post('/community/posts/:id/like', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'المنشور غير موجود.' });
    return;
  }
  const uid = req.user!.uid;
  const idx = post.likes.indexOf(uid);
  if (idx >= 0) post.likes.splice(idx, 1);
  else post.likes.push(uid);
  saveDB(db);
  res.json({ post });
});

router.post('/community/posts/:id/comment', requireAuth, (req: AuthenticatedRequest, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) {
    res.status(400).json({ error: 'نص التعليق مطلوب.' });
    return;
  }
  const db = getDB();
  const post = db.posts.find((p) => p.id === req.params.id);
  if (!post) {
    res.status(404).json({ error: 'المنشور غير موجود.' });
    return;
  }
  post.comments.push({
    id: `cmt_${Date.now()}`,
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    text: text.slice(0, 1000),
    createdAt: new Date().toISOString(),
  });
  saveDB(db);
  res.json({ post });
});

router.post('/community/friends/request', requireAuth, (req: AuthenticatedRequest, res) => {
  const { targetUid, action } = req.body || {};
  if (!targetUid || targetUid === req.user!.uid) {
    res.status(400).json({ error: 'معرّف المستخدم غير صالح.' });
    return;
  }
  const db = getDB();
  const existing = db.friendships.find(
    (f) => (f.fromUid === req.user!.uid && f.toUid === targetUid) || (f.fromUid === targetUid && f.toUid === req.user!.uid)
  );
  if (action === 'block') {
    if (existing) existing.status = 'blocked';
    else db.friendships.push({ id: `fr_${Date.now()}`, fromUid: req.user!.uid, toUid: targetUid, status: 'blocked' });
    saveDB(db);
    res.json({ ok: true });
    return;
  }
  if (action === 'accept' && existing) {
    existing.status = 'accepted';
    saveDB(db);
    res.json({ friendship: existing });
    return;
  }
  if (!existing) {
    const fr = {
      id: `fr_${Date.now()}`,
      fromUid: req.user!.uid,
      fromName: req.user!.displayName,
      toUid: targetUid,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    db.friendships.push(fr);
    db.notifications.unshift({
      id: `notif_${Date.now()}`,
      recipientUid: targetUid,
      title: 'طلب صداقة جديد',
      body: `أرسل ${req.user!.displayName} (${req.user!.aiId}) طلب صداقة.`,
      category: 'social',
      isRead: false,
      createdAt: new Date().toISOString(),
    });
    saveDB(db);
    res.status(201).json({ friendship: fr });
    return;
  }
  res.json({ friendship: existing });
});

router.post('/community/conversations', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, type, subject } = req.body || {};
  if (!name) {
    res.status(400).json({ error: 'اسم المحادثة أو القناة مطلوب.' });
    return;
  }
  if (type === 'channel' && !isStaffModerator(req.user)) {
    res.status(403).json({ error: 'إنشاء القنوات الإعلانية يتطلب صلاحية المالك أو مشرف.' });
    return;
  }
  const db = getDB();
  const conv = {
    id: `conv_${Date.now()}`,
    type: type || 'group',
    name,
    subject: subject || 'عام',
    participants: [req.user!.uid],
    createdBy: req.user!.uid,
    createdAt: new Date().toISOString(),
  };
  db.conversations.push(conv);
  db.messages[conv.id] = [];
  saveDB(db);
  res.status(201).json({ conversation: conv });
});

router.post('/community/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  for (const n of db.notifications) {
    if (n.recipientUid === req.user!.uid) n.isRead = true;
  }
  saveDB(db);
  res.json({ ok: true });
});

router.post('/community/calendar', requireAuth, (req: AuthenticatedRequest, res) => {
  const { title, date, category } = req.body || {};
  if (!title || !date) {
    res.status(400).json({ error: 'العنوان والتاريخ مطلوبان.' });
    return;
  }
  const db = getDB();
  const ev = {
    id: `cal_${Date.now()}`,
    userId: req.user!.uid,
    title,
    date,
    category: category || 'شخصي',
    createdAt: new Date().toISOString(),
  };
  db.calendarEvents.unshift(ev);
  saveDB(db);
  res.status(201).json({ event: ev });
});

router.get('/my-reports', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const items = [...db.reports, ...db.suggestions]
    .filter((r) => r.reporterUid === uid)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ tickets: items });
});

router.post('/reports', requireAuth, reportsRateLimiter, (req: AuthenticatedRequest, res) => {
  const { kind, category, priority, targetId, reason, attachments } = req.body || {};
  const cleanReason = typeof reason === 'string' ? reason.trim() : '';
  const rawAtts = Array.isArray(attachments) ? attachments.slice(0, 12) : [];
  if (!cleanReason && rawAtts.length === 0) {
    res.status(400).json({ error: 'يرجى كتابة تفاصيل التذكرة أو إرفاق ملف أو صورة.' });
    return;
  }
  const safeAttachments = rawAtts
    .filter((a: any) => a && typeof a === 'object')
    .map((a: any) => {
      const rawDataUrl = typeof a.dataUrl === 'string' ? String(a.dataUrl) : '';
      const validDataUrl =
        validateSafeThumbnailUrl(rawDataUrl) ??
        (/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(rawDataUrl) ? rawDataUrl : '');
      return {
        name: String(a.name || 'مرفق').slice(0, 120),
        mimeType: String(a.mimeType || 'application/octet-stream').slice(0, 100),
        size: Number(a.size) || 0,
        dataUrl: validDataUrl,
      };
    });

  const db = getDB();
  const item = {
    id: `rep_${Date.now()}`,
    reporterUid: req.user!.uid,
    reporterName: req.user!.displayName,
    reporterAiId: req.user!.aiId,
    kind: kind || 'report',
    category: String(category || (kind === 'suggestion' ? 'اقتراح تطوير' : 'مشكلة تقنية')).slice(0, 60),
    priority: priority === 'urgent' || priority === 'high' ? priority : 'normal',
    targetId: targetId || '',
    reason: (cleanReason || 'مرفق بدون وصف نصي').slice(0, 2000),
    attachments: safeAttachments,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  if (kind === 'suggestion') db.suggestions.unshift(item);
  else db.reports.unshift(item);
  saveDB(db);
  res.status(201).json({ item });
});

// ==================== DIRECT LIVE SUPPORT CHAT ====================

function sanitizeSupportAttachments(rawAtts: unknown) {
  if (!Array.isArray(rawAtts)) return [];
  return rawAtts
    .slice(0, 12)
    .filter((a: any) => a && typeof a === 'object')
    .map((a: any) => {
      const rawDataUrl = typeof a.dataUrl === 'string' ? String(a.dataUrl) : '';
      const validDataUrl =
        validateSafeThumbnailUrl(rawDataUrl) ??
        (/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(rawDataUrl) ? rawDataUrl : '');
      return {
        name: String(a.name || 'مرفق').slice(0, 120),
        mimeType: String(a.mimeType || 'application/octet-stream').slice(0, 100),
        size: Number(a.size) || 0,
        dataUrl: validDataUrl,
      };
    });
}

router.get('/support/live', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.supportThreads = db.supportThreads || {};
  const isStaff = isStaffModerator(req.user);

  if (isStaff) {
    const requestedUid = String(req.query.uid || '').trim();
    const threads = Object.values(db.supportThreads).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    const activeThread = requestedUid ? db.supportThreads[requestedUid] || null : threads[0] || null;
    if (activeThread && activeThread.unreadForStaff > 0) {
      activeThread.unreadForStaff = 0;
      saveDB(db);
    }
    res.json({ isStaff: true, threads, thread: activeThread });
    return;
  }

  const uid = req.user!.uid;
  const now = new Date().toISOString();
  let thread = db.supportThreads[uid];
  if (!thread) {
    thread = {
      uid,
      userName: req.user!.displayName,
      userAiId: req.user!.aiId,
      bacTrack: req.user!.bacTrack || 'الثانية باكالوريا',
      topic: 'استفسار ودعم مباشر',
      status: 'open',
      unreadForStaff: 0,
      unreadForUser: 0,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    db.supportThreads[uid] = thread;
    saveDB(db);
  } else if (thread.unreadForUser > 0) {
    thread.unreadForUser = 0;
    saveDB(db);
  }
  res.json({ isStaff: false, thread, threads: [thread] });
});

router.post('/support/live/message', requireAuth, reportsRateLimiter, (req: AuthenticatedRequest, res) => {
  const { targetUid, topic, text, attachments } = req.body || {};
  const cleanText = typeof text === 'string' ? text.trim().slice(0, 3000) : '';
  const safeAttachments = sanitizeSupportAttachments(attachments);
  if (!cleanText && safeAttachments.length === 0) {
    res.status(400).json({ error: 'يرجى كتابة رسالتك أو إرفاق صورة/ملف.' });
    return;
  }

  const db = getDB();
  db.supportThreads = db.supportThreads || {};
  const isStaff = isStaffModerator(req.user);
  const now = new Date().toISOString();

  const resolvedUid = isStaff && targetUid && String(targetUid).trim() ? String(targetUid).trim() : req.user!.uid;
  let thread = db.supportThreads[resolvedUid];
  if (!thread) {
    const targetUser = db.users[resolvedUid] || req.user!;
    thread = {
      uid: resolvedUid,
      userName: targetUser.displayName,
      userAiId: targetUser.aiId,
      bacTrack: targetUser.bacTrack || 'الثانية باكالوريا',
      topic: String(topic || 'استفسار ودعم مباشر').trim().slice(0, 100),
      status: 'open',
      unreadForStaff: 0,
      unreadForUser: 0,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    db.supportThreads[resolvedUid] = thread;
  }

  if (topic && String(topic).trim()) {
    thread.topic = String(topic).trim().slice(0, 100);
  }

  const isStaffReply = isStaff && resolvedUid !== req.user!.uid;
  const message = {
    id: `sup_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    senderUid: req.user!.uid,
    senderName: req.user!.displayName,
    senderAiId: req.user!.aiId,
    senderTier: req.user!.tier,
    isStaffReply,
    text: cleanText || (safeAttachments.length ? 'مرفق توضيحي' : ''),
    attachments: safeAttachments,
    createdAt: now,
  };

  thread.messages.push(message);
  if (thread.messages.length > 200) {
    thread.messages = thread.messages.slice(-200);
  }
  thread.updatedAt = now;

  if (isStaffReply) {
    thread.unreadForUser = (thread.unreadForUser || 0) + 1;
    thread.unreadForStaff = 0;
  } else {
    thread.status = 'open';
    thread.unreadForStaff = (thread.unreadForStaff || 0) + 1;
    thread.unreadForUser = 0;
  }

  saveDB(db);
  res.status(201).json({ thread, message });
});

router.patch('/support/live/:uid/status', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.supportThreads = db.supportThreads || {};
  const targetUid = String(req.params.uid || '');
  if (targetUid !== req.user!.uid && !isStaffModerator(req.user)) {
    res.status(403).json({ error: 'غير مصرح بتغيير حالة هذه المحادثة.' });
    return;
  }
  const thread = db.supportThreads[targetUid];
  if (!thread) {
    res.status(404).json({ error: 'المحادثة غير موجودة.' });
    return;
  }
  const nextStatus = req.body?.status === 'resolved' ? 'resolved' : 'open';
  thread.status = nextStatus;
  thread.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ thread });
});

// ==================== OWNER & HIERARCHICAL ADMIN CONSOLE ====================

router.get('/admin/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  if (!isStaffModerator(req.user)) {
    res.status(403).json({ error: 'هذه اللوحة مخصصة للمالك والمشرفين فقط.' });
    return;
  }
  const db = getDB();
  const usersList = Object.values(db.users);
  const today = new Date().toISOString().slice(0, 10);
  const todayAiMap = db.aiUsageDaily[today] || {};
  const todayAiCalls = Object.values(todayAiMap).reduce((acc, v) => acc + v, 0);
  const supportThreadsList = Object.values(db.supportThreads || {});
  const openSupportCount = supportThreadsList.filter((t) => t.status === 'open').length;

  res.json({
    metrics: {
      totalUsers: usersList.length,
      activeUsers: usersList.filter((u) => !u.isSuspended).length,
      teachersCount: usersList.filter((u) => u.isTeacher).length,
      moderatorsCount: usersList.filter((u) => u.tier >= 1 && u.tier <= 10).length,
      filesCount: db.files.length,
      totalStorageBytes: usersList.reduce((acc, u) => acc + (u.storageUsedBytes || 0), 0),
      examsCount: db.exams.length,
      gamesMatchesCount: db.gameMatches.length,
      todayAiCalls,
      openSupportCount,
      supportThreadsCount: supportThreadsList.length,
    },
    users: usersList.map((u) => sanitizeUserForClient(u, req.user!.tier === 1)),
    roles: Object.values(db.roles).sort((a, b) => a.tier - b.tier),
    reports: db.reports,
    suggestions: db.suggestions,
    auditLogs: req.permissions?.canViewAuditLogs || req.user!.tier === 1 ? db.auditLogs.slice(0, 100) : [],
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// OWNER First-Run / Secondary PIN Setup
router.post('/admin/owner-pin/setup', requireOwner, (req: AuthenticatedRequest, res) => {
  const { pin, currentPin } = req.body || {};
  const cleanPin = String(pin || '').trim();
  if (cleanPin.length < 4) {
    res.status(400).json({ error: 'رمز حماية المالك يجب أن لا يقل عن 4 خانات.' });
    return;
  }
  const db = getDB();
  if (isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(currentPin || ''))) {
    res.status(403).json({ error: 'رمز حماية المالك الحالي غير صحيح.' });
    return;
  }
  const { hash, salt } = hashSecret(cleanPin);
  db.ownerPinHash = hash;
  db.ownerPinSalt = salt;
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تحديث رمز المصادقة الإضافية للمالك',
    targetType: 'security',
    details: 'تم تأمين حساب المالك بمصادقة إضافية',
  });
  saveDB(db);
  res.json({ ok: true });
});

// OWNER: Create or update custom moderator role (e.g., «مشرف القرآن»)
router.post('/admin/roles', requireOwner, (req: AuthenticatedRequest, res) => {
  const { id, name, tier, description, permissions } = req.body || {};
  if (!name || typeof permissions !== 'object') {
    res.status(400).json({ error: 'اسم الدور وصلاحياته مطلوبة.' });
    return;
  }
  const numericTier = Math.min(10, Math.max(2, Number(tier) || 5)); // Never allow creating another Tier 1 OWNER
  const db = getDB();
  const roleId = id && db.roles[id] ? id : `custom_role_${Date.now()}`;
  const role = {
    id: roleId,
    tier: numericTier,
    name: String(name).slice(0, 80),
    description: String(description || 'درجة إشراف مخصصة').slice(0, 200),
    isCustom: true,
    permissions: { ...EMPTY_PERMISSIONS, ...permissions },
    createdBy: req.user!.uid,
    createdAt: db.roles[roleId]?.createdAt || new Date().toISOString(),
  };
  db.roles[roleId] = role;
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إنشاء / تعديل درجة إشراف مخصصة',
    targetType: 'role',
    targetId: roleId,
    details: `${role.name} (الدرجة ${role.tier})`,
  });
  saveDB(db);
  res.status(201).json({ role });
});

// Manage user role, teacher flag, verification, or suspension (with strict OWNER protections)
router.post('/admin/users/:uid/manage', requirePermission('canManageUsers'), (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const target = db.users[req.params.uid];
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }

  // Protection #1: Nobody can modify/suspend/demote Tier 1 OWNER
  if (target.tier === 1 && req.user!.uid !== target.uid) {
    res.status(403).json({ error: 'حماية إدارية: لا يمكن لأي مشرف المساس بحساب المالك الرئيسي.' });
    return;
  }

  const { action, tier, customRoleId, isTeacher, isVerified, isSuspended, ownerPin } = req.body || {};

  // Protection #2: Only OWNER can assign/revoke moderators or create custom roles
  if (typeof tier === 'number' || customRoleId !== undefined) {
    if (req.user!.tier !== 1) {
      res.status(403).json({ error: 'حماية إدارية: فقط المالك الرئيسي يمكنه تعيين أو تعديل درجات المشرفين.' });
      return;
    }
    if (tier === 1 && target.tier !== 1) {
      res.status(403).json({ error: 'حماية إدارية: لا يمكن إنشاء حساب مالك رئيسي ثانٍ.' });
      return;
    }
    if (isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(ownerPin || ''))) {
      res.status(403).json({ error: 'يرجى إدخال رمز المصادقة الإضافية للمالك لتأكيد تعديل الصلاحيات.' });
      return;
    }
    if (customRoleId && db.roles[customRoleId]) {
      target.customRoleId = customRoleId;
      target.tier = db.roles[customRoleId].tier;
      target.roleName = db.roles[customRoleId].name;
    } else if (typeof tier === 'number') {
      target.customRoleId = undefined;
      target.tier = tier === 0 ? 0 : Math.min(10, Math.max(2, tier));
      const matched = Object.values(db.roles).find((r) => !r.isCustom && r.tier === target.tier);
      target.roleName = matched ? matched.name : 'طالب / عضو';
    }
  }

  if (typeof isTeacher === 'boolean') target.isTeacher = isTeacher;
  if (typeof isVerified === 'boolean') target.isVerified = isVerified;
  if (typeof isSuspended === 'boolean') {
    if (target.tier === 1) {
      res.status(403).json({ error: 'لا يمكن إيقاف حساب المالك الرئيسي.' });
      return;
    }
    target.isSuspended = isSuspended;
  }
  if (action === 'revoke_mod' && req.user!.tier === 1 && target.tier !== 1) {
    target.tier = 0;
    target.customRoleId = undefined;
    target.roleName = 'طالب / عضو';
  }

  target.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تحديث صلاحيات أو حالة مستخدم',
    targetType: 'user',
    targetId: target.uid,
    details: `${target.displayName} (${target.aiId}) -> ${target.roleName} | موقوف: ${target.isSuspended}`,
  });
  saveDB(db);
  res.json({ user: sanitizeUserForClient(target, req.user!.tier === 1) });
});

// OWNER: Update Platform Config (Sections, Pages, Theme, AI limits, External Links, Announcements)
router.post('/admin/config', requireOwner, (req: AuthenticatedRequest, res) => {
  const { platformConfig, ownerPin, dangerousOperation } = req.body || {};
  if (dangerousOperation && isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(ownerPin || ''))) {
    res.status(403).json({ error: 'تتطلب هذه العملية الحساسة رمز المصادقة الإضافية للمالك.' });
    return;
  }
  if (!platformConfig || typeof platformConfig !== 'object') {
    res.status(400).json({ error: 'بيانات الإعدادات غير صالحة.' });
    return;
  }
  const db = getDB();
  const sanitizedLinks = Array.isArray(platformConfig.externalLinks)
    ? platformConfig.externalLinks.filter((lnk: any) => Boolean(validateSafeExternalUrl(lnk?.url, false)))
    : db.platformConfig.externalLinks;
  db.platformConfig = {
    ...db.platformConfig,
    ...platformConfig,
    externalLinks: sanitizedLinks,
  };
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تحديث إعدادات وهيكلة المنصة',
    targetType: 'platform_config',
    details: 'تم تحديث الأقسام/التصميم/إعدادات الذكاء الاصطناعي',
  });
  saveDB(db);
  res.json({ config: db.platformConfig });
});

// OWNER / Quran Mod: Add custom reciter or Surah note
router.post('/admin/quran-content', requirePermission('canAddReciters'), (req: AuthenticatedRequest, res) => {
  const { kind, payload } = req.body || {};
  const db = getDB();
  if (kind === 'reciter' && payload?.name) {
    db.quranCustomContent.customReciters.push({
      id: `custom_rec_${Date.now()}`,
      name: String(payload.name),
      riwayah: String(payload.riwayah || 'حفص عن عاصم'),
      style: String(payload.style || 'مرتل'),
      surahServerBase: String(payload.surahServerBase || ''),
    });
  } else if (kind === 'surah_note' && payload?.surah && payload?.note) {
    db.quranCustomContent.customSurahNotes.push({
      id: `snote_${Date.now()}`,
      surah: Number(payload.surah),
      note: String(payload.note),
      authorName: req.user!.displayName,
      createdAt: new Date().toISOString(),
    });
  }
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إضافة محتوى قرآني إداري',
    targetType: 'quran',
    details: kind || 'update',
  });
  saveDB(db);
  res.json({ ok: true, quranCustomContent: db.quranCustomContent });
});

// Review Reports / Suggestions
router.post('/admin/reports/:id/resolve', requirePermission('canReviewReports'), (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const item = db.reports.find((r) => r.id === req.params.id) || db.suggestions.find((s) => s.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'السجل غير موجود.' });
    return;
  }
  item.status = 'resolved';
  item.resolutionNote = String(req.body?.note || 'تمت المراجعة والاعتماد');
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'معالجة بلاغ أو اقتراح',
    targetType: 'report',
    targetId: item.id,
    details: item.resolutionNote,
  });
  saveDB(db);
  res.json({ item });
});

// OWNER: Full Platform Backup Export & Restore
router.get('/admin/backup', requireOwner, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تصدير نسخة احتياطية كاملة',
    targetType: 'backup',
    details: 'تحميل أرشيف قاعدة بيانات المنصة',
  });
  res.json({ exportedAt: new Date().toISOString(), backup: db });
});

router.post('/admin/backup/restore', requireOwner, (req: AuthenticatedRequest, res) => {
  const { ownerPin, backup } = req.body || {};
  if (isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(ownerPin || ''))) {
    res.status(403).json({ error: 'يتطلب استعادة النسخة الاحتياطية رمز المصادقة الإضافية للمالك.' });
    return;
  }
  if (!backup || !backup.platformConfig || !backup.users) {
    res.status(400).json({ error: 'ملف النسخة الاحتياطية غير صالح.' });
    return;
  }
  const current = getDB();
  const restored = {
    ...current,
    ...backup,
    roles: { ...DEFAULT_ROLES, ...(backup.roles || {}) },
  };
  saveDB(restored);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'استعادة نسخة احتياطية كاملة',
    targetType: 'backup',
    details: 'تمت استعادة البيانات بنجاح',
  });
  res.json({ ok: true });
});

// ADMIN / OWNER: Global Notification Broadcast
router.post('/admin/notifications/broadcast', requirePermission('canSendGlobalNotifications'), (req: AuthenticatedRequest, res) => {
  const { title, body, targetTier } = req.body || {};
  if (!title || !body) {
    res.status(400).json({ error: 'عنوان الإشعار ومحتواه مطلوبان.' });
    return;
  }
  const db = getDB();
  const usersList = Object.values(db.users);
  let sentCount = 0;
  const now = new Date().toISOString();
  for (const u of usersList) {
    if (targetTier === 'mods' && u.tier < 1) continue;
    if (targetTier === 'teachers' && !u.isTeacher) continue;
    db.notifications.unshift({
      id: `notif_${Date.now()}_${sentCount}`,
      recipientUid: u.uid,
      title: String(title).slice(0, 120),
      body: String(body).slice(0, 600),
      category: 'broadcast',
      isRead: false,
      createdAt: now,
    });
    sentCount++;
  }
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إرسال إشعار جماعي',
    targetType: 'notification',
    details: `${title} (إلى ${sentCount} مستخدم)`,
  });
  saveDB(db);
  res.json({ sentCount });
});

// ADMIN / OWNER: Content Moderation Queue & Deletion
router.get('/admin/moderation-queue', requirePermission('canDeleteContent'), (_req, res) => {
  const db = getDB();
  res.json({
    posts: db.posts.slice(0, 30),
    courses: db.courses.slice(0, 30),
    exams: db.exams.slice(0, 30),
    files: db.files.slice(0, 30),
  });
});

router.delete('/admin/content/:kind/:id', requirePermission('canDeleteContent'), (req: AuthenticatedRequest, res) => {
  const { kind, id } = req.params;
  const db = getDB();
  let removed = false;
  if (kind === 'post') {
    const idx = db.posts.findIndex((p) => p.id === id);
    if (idx >= 0) { db.posts.splice(idx, 1); removed = true; }
  } else if (kind === 'course') {
    const idx = db.courses.findIndex((c) => c.id === id);
    if (idx >= 0) { db.courses.splice(idx, 1); removed = true; }
  } else if (kind === 'exam') {
    const idx = db.exams.findIndex((e) => e.id === id);
    if (idx >= 0) { db.exams.splice(idx, 1); removed = true; }
  }
  if (!removed) {
    res.status(404).json({ error: 'العنصر غير موجود.' });
    return;
  }
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'حذف محتوى إداري',
    targetType: String(kind),
    targetId: String(id),
    details: `تم حذف ${kind} (${id})`,
  });
  saveDB(db);
  res.json({ deleted: true });
});

export default router;
