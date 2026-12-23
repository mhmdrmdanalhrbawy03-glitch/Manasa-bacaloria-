import crypto from 'node:crypto';
import { Router } from 'express';
import {
  applyPendingRoleAssignment,
  clearSessionCookie,
  createRateLimiter,
  ensureFirebaseUserInDB,
  generateAiId,
  generateUniqueUsername,
  hashSecret,
  hydrateUserRoleFromFirestoreRest,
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
  verifyFirebaseIdToken,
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
  createDefaultPaymentSettings,
  getDB,
  saveDB,
  type ServerUser,
} from './store.ts';
import { repairArabicMojibake } from './textSanitize.ts';

const router = Router();
const authRateLimiter = createRateLimiter('auth', 15, 5 * 60 * 1000);
const ownerPinRateLimiter = createRateLimiter('owner_pin', 5, 15 * 60 * 1000);
const reportsRateLimiter = createRateLimiter('reports', 15, 5 * 60 * 1000);
const redeemIpRateLimiter = createRateLimiter('code_redeem_ip', 25, 10 * 60 * 1000);
const gamesScoreLimiter = createRateLimiter('games_score', 20, 60 * 1000);
const studySessionLimiter = createRateLimiter('study_sessions', 12, 5 * 60 * 1000);
const communityWriteLimiter = createRateLimiter('community_write', 30, 60 * 1000);
const ROOM_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const isSafeRoomId = (raw: unknown): raw is string =>
  typeof raw === 'string' && ROOM_ID_RE.test(raw) && raw !== '__proto__' && raw !== 'constructor' && raw !== 'prototype';

function sanitizeRolePermissions(raw: unknown): typeof EMPTY_PERMISSIONS {
  const out: typeof EMPTY_PERMISSIONS = { ...EMPTY_PERMISSIONS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const key of Object.keys(EMPTY_PERMISSIONS) as Array<keyof typeof EMPTY_PERMISSIONS>) {
    if (Object.prototype.hasOwnProperty.call(src, key)) {
      out[key] = Boolean(src[key]);
    }
  }
  return out;
}

function sanitizePlatformConfigPatch(current: any, rawPatch: any): any {
  const allowedKeys = new Set([
    'sections',
    'customPages',
    'externalLinks',
    'theme',
    'aiSettings',
    'announcements',
    'events',
    'maintenanceMode',
    'registrationOpen',
  ]);
  const next: any = { ...current };
  for (const key of Object.keys(rawPatch)) {
    if (!allowedKeys.has(key)) continue;
    const val = rawPatch[key];
    if (key === 'externalLinks') {
      next.externalLinks = Array.isArray(val)
        ? val.slice(0, 50).filter((lnk: any) => lnk && typeof lnk === 'object' && Boolean(validateSafeExternalUrl(lnk.url, false)))
        : current.externalLinks;
    } else if (key === 'aiSettings' && val && typeof val === 'object' && !Array.isArray(val)) {
      const limit = Number(val.dailyLimitPerUser);
      next.aiSettings = {
        enabled: val.enabled !== undefined ? Boolean(val.enabled) : current.aiSettings.enabled,
        dailyLimitPerUser: Number.isFinite(limit)
          ? Math.max(1, Math.min(500, Math.trunc(limit)))
          : current.aiSettings.dailyLimitPerUser,
        allowInExams: val.allowInExams !== undefined ? Boolean(val.allowInExams) : current.aiSettings.allowInExams,
        allowVoiceTTS: val.allowVoiceTTS !== undefined ? Boolean(val.allowVoiceTTS) : current.aiSettings.allowVoiceTTS,
        allowTranscription: val.allowTranscription !== undefined ? Boolean(val.allowTranscription) : current.aiSettings.allowTranscription,
        systemDirective: typeof val.systemDirective === 'string'
          ? val.systemDirective.slice(0, 2000)
          : current.aiSettings.systemDirective,
      };
    } else if (key === 'theme' && val && typeof val === 'object' && !Array.isArray(val)) {
      const themeKeys = ['platformName', 'fontFamily', 'quranBg', 'quranGold', 'eduBlue', 'eduBg', 'gamesAccent', 'filesDark'];
      const cleanTheme: any = { ...current.theme };
      for (const tk of themeKeys) {
        if (typeof val[tk] === 'string') {
          if (tk === 'fontFamily') {
            cleanTheme.fontFamily = val[tk] === 'Amiri' ? 'Amiri' : 'Cairo';
          } else {
            cleanTheme[tk] = val[tk].slice(0, 80);
          }
        }
      }
      next.theme = cleanTheme;
    } else if (key === 'maintenanceMode' || key === 'registrationOpen') {
      next[key] = Boolean(val);
    } else if (Array.isArray(val)) {
      next[key] = val.slice(0, 50);
    }
  }
  return next;
}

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
  await hydrateUserRoleFromFirestoreRest(rawToken, user);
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

// Register with Email & Password (unifies UID with Firebase Auth when provided)
router.post('/auth/email-register', authRateLimiter, async (req, res) => {
  const { displayName, username: rawUsername, email, password, bacTrack, firebaseIdToken } = req.body || {};
  const cleanName = repairArabicMojibake(String(displayName || ''), '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFC')
    .slice(0, 80);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  const cleanTrack = String(bacTrack || 'العلوم الفيزيائية').trim().slice(0, 64);

  if (cleanName.length < 2 || !EMAIL_RE.test(cleanEmail) || cleanPass.length < 6 || cleanPass.length > 128) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفين فأكثر)، بريد إلكتروني صحيح، وكلمة مرور بين 6 و 128 حرفاً.' });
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

  let uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
  if (typeof firebaseIdToken === 'string' && firebaseIdToken.trim()) {
    const fb = await verifyFirebaseIdToken(firebaseIdToken.trim()).catch(() => null);
    if (fb && fb.uid && String(fb.email || '').trim().toLowerCase() === cleanEmail && !db.users[fb.uid]) {
      uid = fb.uid;
    }
  }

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

  applyPendingRoleAssignment(user, db);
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

// Link an existing Email/AI-ID account to its Firebase Auth UID so it syncs cleanly to Firestore
router.post('/auth/link-firebase-uid', requireAuth, async (req: AuthenticatedRequest, res) => {
  const rawToken = String(req.body?.firebaseIdToken || '').trim();
  if (!rawToken) {
    res.status(400).json({ error: 'رمز المصادقة مطلوب.' });
    return;
  }
  const fb = await verifyFirebaseIdToken(rawToken).catch(() => null);
  if (!fb || !fb.uid) {
    res.status(401).json({ error: 'تعذر التحقق من جلسة Firebase.' });
    return;
  }
  const caller = req.user!;
  const fbEmail = String(fb.email || '').trim().toLowerCase();
  const callerEmail = String(caller.email || '').trim().toLowerCase();
  const expectedAiEmail = `${String(caller.aiId || '').toLowerCase()}@aiid.almanara.local`;
  if (fbEmail !== callerEmail && fbEmail !== expectedAiEmail) {
    res.status(403).json({ error: 'البريد غير مطابق للحساب الحالي.' });
    return;
  }
  const db = getDB();
  const existingTarget = db.users[fb.uid];
  if (existingTarget && existingTarget.uid !== caller.uid) {
    const sessionToken = signSessionToken(existingTarget);
    setSessionCookie(res, req, sessionToken);
    res.json({
      user: sanitizeUserForClient(existingTarget, true),
      permissions: resolveUserPermissions(existingTarget),
      sessionToken,
      ownerPinConfigured: isOwnerSecondaryPinConfigured(),
    });
    return;
  }
  if (caller.uid !== fb.uid) {
    const oldUid = caller.uid;
    const migrated: ServerUser = { ...caller, uid: fb.uid, updatedAt: new Date().toISOString() };
    db.users[fb.uid] = migrated;
    db.aiIdToUid[migrated.aiId] = fb.uid;
    delete db.users[oldUid];
    saveDB(db);
    const sessionToken = signSessionToken(migrated);
    setSessionCookie(res, req, sessionToken);
    res.json({
      user: sanitizeUserForClient(migrated, true),
      permissions: resolveUserPermissions(migrated),
      sessionToken,
      ownerPinConfigured: isOwnerSecondaryPinConfigured(),
    });
    return;
  }
  res.json({
    user: sanitizeUserForClient(caller, true),
    permissions: resolveUserPermissions(caller),
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Login with Email & Password (supports also username, and Owner PIN / password for alherbawy550@gmail.com)
router.post('/auth/email-login', authRateLimiter, (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  if (!cleanEmail || !cleanPass || cleanPass.length > 128) {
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

  if (applyPendingRoleAssignment(user, db)) {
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

// Claim/Switch to Owner session via configured Owner Secondary Security PIN (strictly rate-limited)
router.post('/auth/owner-pin-upgrade', requireAuth, ownerPinRateLimiter, (req: AuthenticatedRequest, res) => {
  const pin = String(req.body?.pin || '').trim();
  if (!pin || pin.length > 128 || !isOwnerSecondaryPinConfigured() || !verifyOwnerSecondaryPin(pin)) {
    appendAuditLog({
      actorUid: req.user!.uid,
      actorAiId: req.user!.aiId,
      actorName: req.user!.displayName,
      action: 'محاولة غير ناجحة لرمز أمان المالك',
      targetType: 'security',
      details: `IP: ${req.ip || 'unknown'}`,
    });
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

  if (cleanName.length < 2 || cleanPin.length < 4 || cleanPin.length > 32) {
    res.status(400).json({ error: 'يرجى إدخال الاسم الكامل (حرفين فأكثر) ورمز PIN بين 4 و 32 خانة.' });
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

  applyPendingRoleAssignment(user, db);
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
  if (applyPendingRoleAssignment(user, db)) {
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

const redeemFailTracker = new Map<string, { count: number; resetAt: number }>();
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateSecureAccessCode(prefix = 'MNR'): string {
  const cleanPrefix =
    String(prefix || 'MNR')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'MNR';
  const bytes = crypto.randomBytes(8);
  let partA = '';
  let partB = '';
  for (let i = 0; i < 4; i++) partA += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  for (let i = 4; i < 8; i++) partB += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${cleanPrefix}-${partA}-${partB}`;
}

function normalizeAccessCode(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 48);
}

function normalizeExpiryEndOfDay(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Date-only input YYYY-MM-DD should expire at end of that day, not start (UTC midnight)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parsed = new Date(`${s}T23:59:59.999Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function validateReceiptDataUrl(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
    // Cap around ~750KB base64 payload (~550KB image)
    if (s.length > 780_000) return null;
    return s;
  }
  return validateSafeThumbnailUrl(s);
}

function getEffectivePaymentSettings(db: any) {
  const defaults = createDefaultPaymentSettings();
  const existing = db.paymentSettings;
  if (!existing || typeof existing !== 'object') return defaults;
  return {
    ...defaults,
    ...existing,
    methods: Array.isArray(existing.methods) && existing.methods.length > 0
      ? existing.methods
      : defaults.methods,
  };
}

function pushPaymentNotification(
  db: any,
  recipientUid: string,
  title: string,
  body: string,
  linkTargetId?: string
): void {
  if (!recipientUid) return;
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifications.unshift({
    id: `notif_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    recipientUid,
    title: String(title).slice(0, 160),
    body: String(body).slice(0, 600),
    category: 'education',
    priority: 'important',
    linkSection: 'education',
    ...(linkTargetId ? { linkTargetId: String(linkTargetId).slice(0, 128) } : {}),
    senderName: 'نظام الاشتراكات — المنارة',
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 3000) {
    db.notifications = db.notifications.slice(0, 3000);
  }
}

function isFutureIso(iso?: string): boolean {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return Number.isFinite(ts) && ts > Date.now();
}

function getUserActiveAllPass(userRec: any): boolean {
  if (!userRec || userRec.unlockedAllCourses !== true) return false;
  if (userRec.unlockedAllExpiresAt && !isFutureIso(userRec.unlockedAllExpiresAt)) {
    return false;
  }
  return true;
}

function userActiveExpiryForCourse(userRec: any, courseId: string): string {
  if (!userRec) return '';
  if (getUserActiveAllPass(userRec)) {
    return userRec.unlockedAllExpiresAt || '';
  }
  const expMap = userRec.unlockedCourseExpiries;
  if (expMap && typeof expMap === 'object' && typeof expMap[courseId] === 'string') {
    return expMap[courseId];
  }
  return '';
}

function userHasCourseAccess(userRec: any, course: any, isStaff: boolean): boolean {
  if (!course || !course.isPaid) return true;
  if (isStaff) return true;
  if (!userRec) return false;
  if (course.authorUid && course.authorUid === userRec.uid) return true;
  if (getUserActiveAllPass(userRec)) return true;
  const unlocked = Array.isArray(userRec.unlockedCourseIds) ? userRec.unlockedCourseIds : [];
  if (!unlocked.includes(course.id)) return false;
  const expiry = userRec.unlockedCourseExpiries?.[course.id];
  if (expiry && !isFutureIso(expiry)) {
    return false;
  }
  return true;
}

function computeCourseDiscountPercent(price: number, originalPrice: number): number {
  if (!originalPrice || originalPrice <= price || price < 0) return 0;
  return Math.min(99, Math.max(1, Math.round(((originalPrice - price) / originalPrice) * 100)));
}

function sanitizeCourseForViewer(course: any, userRec: any, isStaff: boolean): any {
  const isPaid = Boolean(course?.isPaid);
  const hasAccess = userHasCourseAccess(userRec, course, isStaff);
  const price = isPaid ? Math.max(0, Number(course?.price) || 0) : 0;
  const originalPrice = isPaid ? Math.max(0, Number(course?.originalPrice) || 0) : 0;
  const discountPercent = isPaid ? computeCourseDiscountPercent(price, originalPrice) : 0;
  const accessDurationDays = isPaid ? Math.max(0, Math.min(3650, Math.trunc(Number(course?.accessDurationDays) || 0))) : 0;
  const accessExpiresAt = isPaid && hasAccess && userRec ? userActiveExpiryForCourse(userRec, course.id) : '';
  const commonMeta = {
    isPaid,
    price,
    originalPrice,
    discountPercent,
    accessDurationDays,
    currency: String(course?.currency || 'ج.م').slice(0, 16),
    paymentHint: String(course?.paymentHint || '').slice(0, 300),
    accessExpiresAt,
  };
  if (!isPaid || hasAccess) {
    return {
      ...course,
      ...commonMeta,
      hasAccess: true,
    };
  }
  const safeUnits = Array.isArray(course?.units)
    ? course.units.map((u: any) => ({
        ...u,
        lessons: Array.isArray(u?.lessons)
          ? u.lessons.map((l: any) => {
              if (l?.isFreePreview) {
                return { ...l, isLocked: false };
              }
              return {
                id: l.id,
                title: l.title,
                durationMin: l.durationMin,
                thumbnailUrl: l.thumbnailUrl || '',
                archived: Boolean(l.archived),
                isFreePreview: false,
                isLocked: true,
                videoUrl: '',
                images: [],
                attachments: [],
                summary: 'هذا الدرس جزء من كورس مدفوع. يمكنك تفعيل الكود أو إرسال طلب دفع لفتح الشرح والملفات والامتحانات المرفقة.',
                mindMap: null,
                flashcards: [],
              };
            })
          : [],
      }))
    : [];
  return {
    ...course,
    ...commonMeta,
    hasAccess: false,
    units: safeUnits,
  };
}

function getActiveUnlockedCourseIdsForClient(userRec: any): string[] {
  if (!userRec || !Array.isArray(userRec.unlockedCourseIds)) return [];
  const expMap = userRec.unlockedCourseExpiries || {};
  return userRec.unlockedCourseIds.filter((cid: string) => {
    const exp = expMap[cid];
    return !exp || isFutureIso(exp);
  });
}

function computePaymentAnalytics(db: any) {
  const requests = Array.isArray(db.paymentRequests) ? db.paymentRequests : [];
  const codes = Array.isArray(db.courseCodes) ? db.courseCodes : [];
  const revenueByCurrency: Record<string, number> = {};
  const addRev = (currency: string, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const cur = String(currency || 'ج.م').trim() || 'ج.م';
    revenueByCurrency[cur] = Math.round(((revenueByCurrency[cur] || 0) + amount) * 100) / 100;
  };
  let approvedRequestsCount = 0;
  let pendingRequestsCount = 0;
  let rejectedRequestsCount = 0;
  for (const r of requests) {
    if (r.status === 'approved') {
      approvedRequestsCount++;
      addRev(r.currency, Number(r.amount) || 0);
    } else if (r.status === 'pending') {
      pendingRequestsCount++;
    } else if (r.status === 'rejected') {
      rejectedRequestsCount++;
    }
  }
  let paidCodeRedemptions = 0;
  for (const c of codes) {
    for (const red of Array.isArray(c.redemptions) ? c.redemptions : []) {
      const snapAmt = Number(red.amountSnapshot) || 0;
      if (snapAmt > 0) {
        paidCodeRedemptions++;
        addRev(red.currencySnapshot || 'ج.م', snapAmt);
      }
    }
  }
  return {
    revenueByCurrency,
    pendingRequestsCount,
    approvedRequestsCount,
    rejectedRequestsCount,
    totalRequestsCount: requests.length,
    paidCodeRedemptions,
  };
}

function applyCourseAccessToUser(userRec: any, course: any | null, scope: 'course' | 'all', durationDays: number) {
  const safeDays = Math.max(0, Math.min(3650, Math.trunc(Number(durationDays) || 0)));
  const expiresAtIso = safeDays > 0 ? new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000).toISOString() : '';
  if (scope === 'all') {
    userRec.unlockedAllCourses = true;
    if (expiresAtIso) {
      userRec.unlockedAllExpiresAt = expiresAtIso;
    } else {
      delete userRec.unlockedAllExpiresAt;
    }
  } else if (course) {
    userRec.unlockedCourseIds = Array.isArray(userRec.unlockedCourseIds) ? userRec.unlockedCourseIds : [];
    if (!userRec.unlockedCourseIds.includes(course.id)) {
      userRec.unlockedCourseIds.push(course.id);
    }
    userRec.unlockedCourseExpiries =
      userRec.unlockedCourseExpiries && typeof userRec.unlockedCourseExpiries === 'object'
        ? userRec.unlockedCourseExpiries
        : {};
    if (expiresAtIso) {
      userRec.unlockedCourseExpiries[course.id] = expiresAtIso;
    } else {
      delete userRec.unlockedCourseExpiries[course.id];
    }
    course.enrolledUids = Array.isArray(course.enrolledUids) ? course.enrolledUids : [];
    if (!course.enrolledUids.includes(userRec.uid)) {
      course.enrolledUids.push(userRec.uid);
    }
  }
  userRec.updatedAt = new Date().toISOString();
  return expiresAtIso;
}

router.get('/education/overview', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const isStaff = isStaffModerator(req.user);
  const userRec = db.users[uid];
  const sortedCourses = [...(db.courses || [])].sort((a: any, b: any) => {
    const aHas = typeof a?.orderIndex === 'number' && Number.isFinite(a.orderIndex);
    const bHas = typeof b?.orderIndex === 'number' && Number.isFinite(b.orderIndex);
    if (aHas && bHas && a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    const aTs = new Date(a?.createdAt || 0).getTime();
    const bTs = new Date(b?.createdAt || 0).getTime();
    if (bTs !== aTs) return bTs - aTs;
    return String(a?.id || '').localeCompare(String(b?.id || ''));
  });
  const paymentRequests = Array.isArray(db.paymentRequests) ? db.paymentRequests : [];
  const pendingPaymentRequestsCount = isStaff
    ? paymentRequests.filter((r) => r.status === 'pending').length
    : 0;
  const myPendingPaymentCourseIds = paymentRequests
    .filter((r) => r.studentUid === uid && r.status === 'pending')
    .map((r) => r.courseId);

  res.json({
    subjects: db.subjects || [],
    courses: sortedCourses.map((c: any) => sanitizeCourseForViewer(c, userRec, isStaff)),
    assignments: db.assignments,
    exams: (db.exams || []).map((e: any) => ({
      id: e.id,
      title: e.title,
      subject: e.subject,
      stage: e.stage,
      category: e.category,
      durationMinutes: e.durationMinutes,
      createdAt: e.createdAt,
    })),
    submissions: db.submissions.filter((s) => s.studentUid === uid || isStaff),
    dailyChallenges: db.dailyChallenges,
    studySessions: db.studySessions.filter((s) => s.userId === uid),
    certificates: db.certificates.filter((c) => c.userId === uid),
    completedLessons: Array.isArray(userRec?.completedLessons)
      ? userRec.completedLessons
      : [],
    unlockedCourseIds: getActiveUnlockedCourseIdsForClient(userRec),
    unlockedAllCourses: getUserActiveAllPass(userRec),
    unlockedCourseExpiries: userRec?.unlockedCourseExpiries || {},
    unlockedAllExpiresAt: userRec?.unlockedAllExpiresAt || '',
    pendingPaymentRequestsCount,
    myPendingPaymentCourseIds,
  });
});

// ==================== COURSE ACCESS, PAYMENT CODES & REQUESTS ====================

const paymentRequestLimiter = createRateLimiter('payment_requests', 12, 10 * 60 * 1000);

router.get('/education/codes', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.courseCodes = Array.isArray(db.courseCodes) ? db.courseCodes : [];
  const now = Date.now();
  const codes = db.courseCodes.map((item) => {
    const expired = Boolean(item.expiresAt && new Date(item.expiresAt).getTime() < now);
    const exhausted = item.usesCount >= item.maxUses;
    const status = !item.isActive ? 'revoked' : expired ? 'expired' : exhausted ? 'used' : 'active';
    return { ...item, status };
  });
  const stats = {
    total: codes.length,
    active: codes.filter((c) => c.status === 'active').length,
    used: codes.filter((c) => c.status === 'used').length,
    expired: codes.filter((c) => c.status === 'expired').length,
    revoked: codes.filter((c) => c.status === 'revoked').length,
    totalRedemptions: codes.reduce((acc, c) => acc + (Number(c.usesCount) || 0), 0),
  };
  res.json({ codes, stats, analytics: computePaymentAnalytics(db) });
});

router.post('/education/codes', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.courseCodes = Array.isArray(db.courseCodes) ? db.courseCodes : [];
  const {
    scope = 'course',
    courseId,
    courseTitle: fallbackCourseTitle = '',
    prefix = 'MNR',
    customCode = '',
    count = 1,
    maxUses = 1,
    expiresAt = '',
    durationDays = 0,
    note = '',
  } = req.body || {};

  const safeScope: 'course' | 'all' = scope === 'all' ? 'all' : 'course';
  let linkedCourse: any = null;
  let resolvedCourseId = '';
  let resolvedCourseTitle = 'باقة شاملة لجميع الكورسات';

  if (safeScope === 'course') {
    const cleanCid = String(courseId || '').trim();
    if (!cleanCid) {
      res.status(400).json({ error: 'يرجى اختيار الكورس المرتبط بالكود.' });
      return;
    }
    linkedCourse = (db.courses || []).find((c: any) => c.id === cleanCid);
    resolvedCourseId = linkedCourse?.id || cleanCid;
    resolvedCourseTitle = String(linkedCourse?.title || fallbackCourseTitle || '').trim().slice(0, 150);
    if (!resolvedCourseTitle) {
      res.status(400).json({ error: 'الكورس غير متزامن بعد مع الخادم. أعد فتح الصفحة أو اختر كورساً آخر.' });
      return;
    }
  }

  const safeMaxUses = Math.max(1, Math.min(5000, Math.trunc(Number(maxUses) || 1)));
  const safeDurationDays = Math.max(0, Math.min(3650, Math.trunc(Number(durationDays) || 0)));
  const normalizedExp = normalizeExpiryEndOfDay(expiresAt);
  if (normalizedExp === null) {
    res.status(400).json({ error: 'تاريخ انتهاء الصلاحية غير صالح.' });
    return;
  }
  const safeExpiresAt = normalizedExp;
  const safeNote = String(note || '').trim().slice(0, 200);
  const existingSet = new Set(db.courseCodes.map((c) => c.code.toUpperCase()));
  const created: any[] = [];
  const nowIso = new Date().toISOString();

  const normalizedCustom = normalizeAccessCode(customCode);
  if (normalizedCustom) {
    if (normalizedCustom.length < 4 || !/^[A-Z0-9-]+$/.test(normalizedCustom)) {
      res.status(400).json({ error: 'الكود المخصص يجب أن يتكون من 4 أحرف إنجليزية أو أرقام على الأقل (مسموح بالشرطة -).' });
      return;
    }
    if (existingSet.has(normalizedCustom)) {
      res.status(409).json({ error: 'هذا الكود موجود بالفعل. اختر كوداً مختلفاً.' });
      return;
    }
    const rec = {
      id: `code_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      code: normalizedCustom,
      scope: safeScope,
      ...(safeScope === 'course' ? { courseId: resolvedCourseId, courseTitle: resolvedCourseTitle } : { courseTitle: resolvedCourseTitle }),
      maxUses: safeMaxUses,
      usesCount: 0,
      isActive: true,
      durationDays: safeDurationDays,
      note: safeNote,
      ...(safeExpiresAt ? { expiresAt: safeExpiresAt } : {}),
      createdByUid: req.user!.uid,
      createdByName: req.user!.displayName,
      createdAt: nowIso,
      redemptions: [],
    };
    db.courseCodes.unshift(rec);
    created.push(rec);
  } else {
    const safeCount = Math.max(1, Math.min(100, Math.trunc(Number(count) || 1)));
    let guard = 0;
    while (created.length < safeCount && guard < safeCount * 15) {
      guard++;
      const candidate = generateSecureAccessCode(prefix);
      if (existingSet.has(candidate)) continue;
      existingSet.add(candidate);
      const rec = {
        id: `code_${Date.now()}_${crypto.randomBytes(3).toString('hex')}_${created.length}`,
        code: candidate,
        scope: safeScope,
        ...(safeScope === 'course' ? { courseId: resolvedCourseId, courseTitle: resolvedCourseTitle } : { courseTitle: resolvedCourseTitle }),
        maxUses: safeMaxUses,
        usesCount: 0,
        isActive: true,
        durationDays: safeDurationDays,
        note: safeNote,
        ...(safeExpiresAt ? { expiresAt: safeExpiresAt } : {}),
        createdByUid: req.user!.uid,
        createdByName: req.user!.displayName,
        createdAt: nowIso,
        redemptions: [],
      };
      db.courseCodes.unshift(rec);
      created.push(rec);
    }
  }

  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إنشاء أكواد تفعيل كورسات',
    targetType: 'course_code',
    targetId: resolvedCourseId || 'all_courses',
    details: `العدد: ${created.length} · ${safeScope === 'all' ? 'باقة شاملة' : resolvedCourseTitle}${safeDurationDays > 0 ? ` · مدة ${safeDurationDays} يوم` : ' · مدى الحياة'}`,
  });
  saveDB(db);
  res.status(201).json({ created, count: created.length });
});

router.patch('/education/codes/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.courseCodes = Array.isArray(db.courseCodes) ? db.courseCodes : [];
  const item = db.courseCodes.find((c) => c.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'الكود غير موجود.' });
    return;
  }
  const { isActive, maxUses, note, expiresAt, durationDays } = req.body || {};
  if (typeof isActive === 'boolean') item.isActive = isActive;
  if (typeof maxUses === 'number' && Number.isFinite(maxUses) && maxUses >= 1) {
    item.maxUses = Math.max(item.usesCount || 1, Math.min(5000, Math.trunc(maxUses)));
  }
  if (typeof durationDays === 'number' && Number.isFinite(durationDays) && durationDays >= 0) {
    item.durationDays = Math.min(3650, Math.trunc(durationDays));
  }
  if (typeof note === 'string') item.note = note.trim().slice(0, 200);
  if (expiresAt !== undefined) {
    if (!expiresAt) {
      delete item.expiresAt;
    } else {
      const normalized = normalizeExpiryEndOfDay(expiresAt);
      if (normalized) item.expiresAt = normalized;
    }
  }
  saveDB(db);
  res.json({ code: item });
});

router.delete('/education/codes/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.courseCodes = Array.isArray(db.courseCodes) ? db.courseCodes : [];
  const idx = db.courseCodes.findIndex((c) => c.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الكود غير موجود.' });
    return;
  }
  const [removed] = db.courseCodes.splice(idx, 1);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'حذف كود تفعيل',
    targetType: 'course_code',
    targetId: removed.id,
    details: removed.code,
  });
  saveDB(db);
  res.json({ deleted: true });
});

router.post('/education/codes/redeem', requireAuth, redeemIpRateLimiter, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const userRec = db.users[uid];
  if (!userRec) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }

  // Brute-force protection: max 8 failed attempts per 10 minutes
  const now = Date.now();
  const tracker = redeemFailTracker.get(uid);
  if (tracker && tracker.resetAt > now && tracker.count >= 8) {
    const mins = Math.max(1, Math.ceil((tracker.resetAt - now) / 60000));
    res.status(429).json({ error: `تم تجاوز عدد المحاولات المسموح. يرجى الانتظار ${mins} دقيقة ثم المحاولة مجدداً.` });
    return;
  }

  const recordFailure = () => {
    const cur = redeemFailTracker.get(uid);
    if (!cur || cur.resetAt <= now) {
      redeemFailTracker.set(uid, { count: 1, resetAt: now + 10 * 60 * 1000 });
    } else {
      cur.count += 1;
    }
  };

  const rawCode = normalizeAccessCode(req.body?.code);
  const targetCourseId = String(req.body?.courseId || '').trim();
  if (!rawCode || rawCode.length < 4) {
    recordFailure();
    res.status(400).json({ error: 'يرجى إدخال كود تفعيل صحيح.' });
    return;
  }

  db.courseCodes = Array.isArray(db.courseCodes) ? db.courseCodes : [];
  const item = db.courseCodes.find((c) => c.code.toUpperCase() === rawCode);
  if (!item) {
    recordFailure();
    res.status(404).json({ error: 'كود التفعيل غير صحيح. تأكد من كتابته بشكل سليم.' });
    return;
  }
  if (!item.isActive) {
    res.status(403).json({ error: 'هذا الكود تم إيقافه من قبل إدارة المنصة.' });
    return;
  }
  if (item.expiresAt && new Date(item.expiresAt).getTime() < now) {
    res.status(410).json({ error: 'انتهت صلاحية هذا الكود.' });
    return;
  }
  if (targetCourseId && item.scope === 'course' && item.courseId && item.courseId !== targetCourseId) {
    res.status(400).json({
      error: `هذا الكود مخصص لكورس آخر: "${item.courseTitle || 'كورس محدد'}". يمكنك تفعيله من صفحة ذلك الكورس أو زر تفعيل كود.`,
    });
    return;
  }
  item.redemptions = Array.isArray(item.redemptions) ? item.redemptions : [];
  if (item.redemptions.some((r) => r.uid === uid)) {
    res.status(409).json({ error: 'لقد قمت باستخدام هذا الكود بالفعل على حسابك.' });
    return;
  }
  if (item.usesCount >= item.maxUses) {
    res.status(410).json({ error: 'هذا الكود تم استخدامه بالكامل ولا يمكن استعماله مرة أخرى.' });
    return;
  }

  // Prevent burning codes on deleted courses or already-unlocked courses
  let foundCourse: any = null;
  if (item.scope === 'course') {
    foundCourse = (db.courses || []).find((c: any) => c.id === item.courseId);
    if (!foundCourse) {
      res.status(404).json({
        error: 'الكورس المرتبط بهذا الكود غير موجود أو تم حذفه. لم يُستهلك الكود — تواصل مع إدارة المنصة.',
      });
      return;
    }
    const isStaff = isStaffModerator(req.user);
    if (isStaff || userHasCourseAccess(userRec, foundCourse, false)) {
      res.status(409).json({
        error: 'أنت تمتلك صلاحية الوصول لهذا الكورس بالفعل! لم يتم استهلاك الكود، ويمكنك استخدامه لاحقاً أو الاحتفاظ به.',
      });
      return;
    }
  } else if (getUserActiveAllPass(userRec) && !userRec.unlockedAllExpiresAt) {
    res.status(409).json({
      error: 'لديك بالفعل باقة شاملة دائمة لجميع الكورسات! لم يتم استهلاك الكود.',
    });
    return;
  }

  const durationDays = Math.max(0, Number(item.durationDays || foundCourse?.accessDurationDays || 0));
  const expiresAtIso = applyCourseAccessToUser(userRec, foundCourse, item.scope, durationDays);

  let unlockedCourse: any = null;
  let amountSnapshot = 0;
  let currencySnapshot = 'ج.م';
  if (item.scope === 'all') {
    for (const c of db.courses || []) {
      if (c.isPaid) {
        c.enrolledUids = Array.isArray(c.enrolledUids) ? c.enrolledUids : [];
        if (!c.enrolledUids.includes(uid)) c.enrolledUids.push(uid);
      }
    }
  } else if (foundCourse) {
    unlockedCourse = sanitizeCourseForViewer(foundCourse, userRec, isStaffModerator(req.user));
    amountSnapshot = foundCourse.isPaid ? Math.max(0, Number(foundCourse.price) || 0) : 0;
    currencySnapshot = String(foundCourse.currency || 'ج.م');
  }

  item.usesCount += 1;
  item.redemptions.unshift({
    uid,
    userName: req.user!.displayName,
    userAiId: req.user!.aiId,
    redeemedAt: new Date().toISOString(),
    ...(durationDays > 0 ? { durationDays } : {}),
    ...(amountSnapshot > 0 ? { amountSnapshot, currencySnapshot } : {}),
  });
  redeemFailTracker.delete(uid);

  const accessSummary = expiresAtIso
    ? `متاح حتى ${new Date(expiresAtIso).toLocaleDateString('ar-EG')}`
    : 'وصول دائم مدى الحياة';
  pushPaymentNotification(
    db,
    uid,
    item.scope === 'all' ? 'تم تفعيل الباقة الشاملة!' : `تم فتح كورس: ${foundCourse?.title || item.courseTitle}`,
    `تم تفعيل الكود ${item.code} بنجاح (${accessSummary}). يمكنك البدء بالمشاهدة الآن.`,
    foundCourse?.id
  );

  appendAuditLog({
    actorUid: uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تفعيل كود كورس',
    targetType: 'course_code',
    targetId: item.id,
    details: `${item.code} → ${item.scope === 'all' ? 'جميع الكورسات' : foundCourse?.title || item.courseTitle || item.courseId} (${accessSummary})`,
  });
  saveDB(db);

  res.json({
    ok: true,
    scope: item.scope,
    courseId: item.courseId || '',
    courseTitle: foundCourse?.title || item.courseTitle || '',
    course: unlockedCourse,
    accessExpiresAt: expiresAtIso,
    unlockedCourseIds: getActiveUnlockedCourseIdsForClient(userRec),
    unlockedAllCourses: getUserActiveAllPass(userRec),
    unlockedCourseExpiries: userRec.unlockedCourseExpiries || {},
    unlockedAllExpiresAt: userRec.unlockedAllExpiresAt || '',
    message:
      item.scope === 'all'
        ? `تم تفعيل الباقة الشاملة بنجاح! (${accessSummary})`
        : `تم فتح كورس "${foundCourse?.title || item.courseTitle || 'الكورس'}" بنجاح! (${accessSummary})`,
  });
});

// ==================== PAYMENT SETTINGS & MANUAL TRANSFER REQUESTS ====================

router.get('/education/payment-settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const isStaff = isStaffModerator(req.user);
  const settings = getEffectivePaymentSettings(db);
  res.json({
    settings: isStaff
      ? settings
      : {
          ...settings,
          methods: (settings.methods || []).filter((m: any) => m.enabled),
        },
  });
});

router.put('/education/payment-settings', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const {
    methods,
    generalNote = '',
    supportContact = '',
    requireReceiptImage = false,
    allowManualRequests = true,
    defaultCurrency = 'ج.م',
  } = req.body || {};

  if (!Array.isArray(methods) || methods.length === 0) {
    res.status(400).json({ error: 'يجب إضافة طريقة دفع واحدة على الأقل.' });
    return;
  }

  const allowedTypes = new Set(['wallet', 'instapay', 'bank', 'cash', 'other']);
  const cleanMethods = methods.slice(0, 12).map((m: any, idx: number) => ({
    id: String(m?.id || `method_${Date.now()}_${idx}`).trim().slice(0, 64),
    label: String(m?.label || 'طريقة دفع').trim().slice(0, 80),
    type: allowedTypes.has(m?.type) ? m.type : 'other',
    accountValue: String(m?.accountValue || '').trim().slice(0, 160),
    accountHolder: String(m?.accountHolder || '').trim().slice(0, 100),
    instructions: String(m?.instructions || '').trim().slice(0, 400),
    enabled: Boolean(m?.enabled),
  }));

  db.paymentSettings = {
    methods: cleanMethods,
    generalNote: String(generalNote || '').trim().slice(0, 600),
    supportContact: String(supportContact || '').trim().slice(0, 120),
    requireReceiptImage: Boolean(requireReceiptImage),
    allowManualRequests: Boolean(allowManualRequests),
    defaultCurrency: String(defaultCurrency || 'ج.م').trim().slice(0, 16) || 'ج.م',
    updatedAt: new Date().toISOString(),
    updatedBy: req.user!.displayName,
  };

  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تحديث إعدادات وطرق الدفع',
    targetType: 'payment_settings',
    targetId: 'global',
    details: `عدد طرق الدفع: ${cleanMethods.length}`,
  });
  saveDB(db);
  res.json({ settings: db.paymentSettings });
});

router.get('/education/payment-requests/mine', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const requests = (Array.isArray(db.paymentRequests) ? db.paymentRequests : [])
    .filter((r) => r.studentUid === uid)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ requests });
});

router.post('/education/payment-requests', requireAuth, paymentRequestLimiter, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const userRec = db.users[uid];
  if (!userRec) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }

  const settings = getEffectivePaymentSettings(db);
  if (!settings.allowManualRequests) {
    res.status(403).json({ error: 'طلبات الدفع اليدوي مغلقة حالياً. يمكنك استخدام كود التفعيل فقط.' });
    return;
  }

  const { courseId, methodId, senderInfo, receiptImageUrl = '', studentNote = '' } = req.body || {};
  const cleanCourseId = String(courseId || '').trim();
  const course = (db.courses || []).find((c: any) => c.id === cleanCourseId);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  if (!course.isPaid) {
    res.status(400).json({ error: 'هذا الكورس مجاني ولا يحتاج إلى طلب دفع.' });
    return;
  }
  if (userHasCourseAccess(userRec, course, false)) {
    res.status(409).json({ error: 'أنت تمتلك صلاحية الوصول لهذا الكورس بالفعل!' });
    return;
  }

  db.paymentRequests = Array.isArray(db.paymentRequests) ? db.paymentRequests : [];
  const existingPending = db.paymentRequests.find(
    (r) => r.studentUid === uid && r.courseId === course.id && r.status === 'pending'
  );
  if (existingPending) {
    res.status(409).json({
      error: 'لديك طلب دفع قيد المراجعة لهذا الكورس بالفعل. يرجى انتظار موافقة الإدارة.',
    });
    return;
  }

  const method = (settings.methods || []).find((m: any) => m.id === String(methodId || '').trim() && m.enabled);
  if (!method) {
    res.status(400).json({ error: 'يرجى اختيار طريقة دفع متاحة.' });
    return;
  }

  const cleanSender = String(senderInfo || '').trim().slice(0, 120);
  if (cleanSender.length < 3) {
    res.status(400).json({ error: 'يرجى إدخال رقم المحفظة أو اسم الحساب أو رقم المرجع للتحويل.' });
    return;
  }

  const validatedReceipt = validateReceiptDataUrl(receiptImageUrl);
  if (validatedReceipt === null) {
    res.status(400).json({ error: 'صورة الإيصال غير صالحة أو حجمها كبير جداً (الحد الأقصى 550KB وبصيغة JPG/PNG/WEBP).' });
    return;
  }
  if (settings.requireReceiptImage && !validatedReceipt) {
    res.status(400).json({ error: 'يرجى إرفاق صورة إيصال التحويل لإتمام إرسال الطلب.' });
    return;
  }

  // Server computes authoritative amount, currency, and durationDays (never trust client values)
  const nowIso = new Date().toISOString();
  const requestRecord = {
    id: `payreq_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    studentUid: uid,
    studentName: userRec.displayName || req.user!.displayName,
    studentAiId: userRec.aiId || req.user!.aiId,
    studentEmail: userRec.email || req.user!.email || '',
    courseId: course.id,
    courseTitle: course.title,
    amount: Math.max(0, Number(course.price) || 0),
    currency: String(course.currency || settings.defaultCurrency || 'ج.م').slice(0, 16),
    durationDays: Math.max(0, Math.min(3650, Math.trunc(Number(course.accessDurationDays) || 0))),
    methodId: method.id,
    methodLabel: method.label,
    senderInfo: cleanSender,
    ...(validatedReceipt ? { receiptImageUrl: validatedReceipt } : {}),
    studentNote: String(studentNote || '').trim().slice(0, 400),
    status: 'pending' as const,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  db.paymentRequests.unshift(requestRecord);
  if (db.paymentRequests.length > 2000) {
    const pending = db.paymentRequests.filter((r) => r.status === 'pending');
    const handled = db.paymentRequests.filter((r) => r.status !== 'pending').slice(0, 1500);
    db.paymentRequests = [...pending, ...handled];
  }

  // Notify staff members (capped at 10)
  const staffUsers = Object.values(db.users || {})
    .filter((u: any) => u && u.tier >= 1 && u.tier <= 6 && !u.isSuspended)
    .slice(0, 10);
  for (const st of staffUsers) {
    pushPaymentNotification(
      db,
      st.uid,
      'طلب دفع جديد بانتظار المراجعة',
      `أرسل الطالب ${requestRecord.studentName} طلب اشتراك في "${course.title}" بقيمة ${requestRecord.amount} ${requestRecord.currency}.`,
      course.id
    );
  }

  appendAuditLog({
    actorUid: uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إرسال طلب دفع كورس',
    targetType: 'payment_request',
    targetId: requestRecord.id,
    details: `${course.title} · ${requestRecord.amount} ${requestRecord.currency} · ${method.label}`,
  });
  saveDB(db);
  res.status(201).json({ request: requestRecord });
});

router.get('/education/payment-requests', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.paymentRequests = Array.isArray(db.paymentRequests) ? db.paymentRequests : [];
  const requests = [...db.paymentRequests].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  res.json({ requests, analytics: computePaymentAnalytics(db) });
});

router.post('/education/payment-requests/:id/review', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.paymentRequests = Array.isArray(db.paymentRequests) ? db.paymentRequests : [];
  const item = db.paymentRequests.find((r) => r.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'طلب الدفع غير موجود.' });
    return;
  }
  if (item.status !== 'pending') {
    res.status(409).json({ error: 'تمت مراجعة هذا الطلب مسبقاً.' });
    return;
  }

  const action = String(req.body?.action || '').trim();
  const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 400);
  if (action !== 'approve' && action !== 'reject') {
    res.status(400).json({ error: 'إجراء المراجعة غير صالح.' });
    return;
  }

  const nowIso = new Date().toISOString();
  item.reviewNote = reviewNote;
  item.reviewedByUid = req.user!.uid;
  item.reviewedByName = req.user!.displayName;
  item.reviewedAt = nowIso;
  item.updatedAt = nowIso;

  if (action === 'approve') {
    const studentRec = db.users[item.studentUid];
    const course = (db.courses || []).find((c: any) => c.id === item.courseId);
    if (!studentRec) {
      res.status(404).json({ error: 'حساب الطالب غير موجود في قاعدة البيانات.' });
      return;
    }
    if (!course) {
      res.status(404).json({ error: 'الكورس المرتبط بهذا الطلب غير موجود أو تم حذفه.' });
      return;
    }
    const expiresAtIso = applyCourseAccessToUser(studentRec, course, 'course', item.durationDays || 0);
    item.status = 'approved';
    const accessSummary = expiresAtIso
      ? `متاح حتى ${new Date(expiresAtIso).toLocaleDateString('ar-EG')}`
      : 'وصول دائم مدى الحياة';
    pushPaymentNotification(
      db,
      studentRec.uid,
      `تمت الموافقة على اشتراكك: ${course.title}`,
      `تم قبول طلب الدفع الخاص بك وفتح الكورس (${accessSummary}).${reviewNote ? ` ملاحظة الإدارة: ${reviewNote}` : ''}`,
      course.id
    );
    appendAuditLog({
      actorUid: req.user!.uid,
      actorAiId: req.user!.aiId,
      actorName: req.user!.displayName,
      action: 'الموافقة على طلب دفع كورس',
      targetType: 'payment_request',
      targetId: item.id,
      details: `${studentRec.displayName} → ${course.title} (${item.amount} ${item.currency})`,
    });
  } else {
    item.status = 'rejected';
    pushPaymentNotification(
      db,
      item.studentUid,
      `تم رفض طلب الدفع لكورس: ${item.courseTitle}`,
      `عذراً، تعذر قبول طلب الدفع.${reviewNote ? ` السبب: ${reviewNote}` : ' يرجى التأكد من بيانات التحويل وإعادة المحاولة.'}`,
      item.courseId
    );
    appendAuditLog({
      actorUid: req.user!.uid,
      actorAiId: req.user!.aiId,
      actorName: req.user!.displayName,
      action: 'رفض طلب دفع كورس',
      targetType: 'payment_request',
      targetId: item.id,
      details: `${item.studentName} → ${item.courseTitle}${reviewNote ? ` | ${reviewNote}` : ''}`,
    });
  }

  saveDB(db);
  res.json({ ok: true, request: item, analytics: computePaymentAnalytics(db) });
});

router.get('/education/courses/:id/access', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const isAllScope = req.params.id === 'all';
  if (isAllScope) {
    const members = Object.values(db.users || {})
      .filter((u) => u.unlockedAllCourses === true)
      .map((u) => ({
        uid: u.uid,
        displayName: u.displayName,
        aiId: u.aiId,
        email: u.email,
        allAccess: true,
        expiresAt: u.unlockedAllExpiresAt || '',
      }));
    res.json({ courseId: 'all', members });
    return;
  }
  const course = db.courses.find((c: any) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const members = Object.values(db.users || {})
    .filter((u) => getUserActiveAllPass(u) || (Array.isArray(u.unlockedCourseIds) && u.unlockedCourseIds.includes(course.id)))
    .map((u) => ({
      uid: u.uid,
      displayName: u.displayName,
      aiId: u.aiId,
      email: u.email,
      allAccess: getUserActiveAllPass(u),
      expiresAt: getUserActiveAllPass(u)
        ? u.unlockedAllExpiresAt || ''
        : u.unlockedCourseExpiries?.[course.id] || '',
    }));
  res.json({ courseId: course.id, members });
});

router.post('/education/courses/:id/access/grant', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const isAllScope = req.params.id === 'all' || req.body?.scope === 'all';
  const course = isAllScope ? null : db.courses.find((c: any) => c.id === req.params.id);
  if (!isAllScope && !course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const identifier = String(req.body?.identifier || '').trim().toLowerCase();
  if (!identifier) {
    res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني أو المعرّف AI ID للطالب.' });
    return;
  }
  const targetUser = Object.values(db.users || {}).find(
    (u) =>
      u.uid.toLowerCase() === identifier ||
      u.aiId.toLowerCase() === identifier ||
      u.email.toLowerCase() === identifier ||
      u.username.toLowerCase() === identifier
  );
  if (!targetUser) {
    res.status(404).json({ error: 'لم يتم العثور على طالب بهذا المعرّف أو البريد.' });
    return;
  }
  const durationDays = Math.max(0, Math.min(3650, Math.trunc(Number(req.body?.durationDays) || 0)));
  const expiresAtIso = applyCourseAccessToUser(targetUser, course, isAllScope ? 'all' : 'course', durationDays);

  if (isAllScope) {
    for (const c of db.courses || []) {
      if (c.isPaid) {
        c.enrolledUids = Array.isArray(c.enrolledUids) ? c.enrolledUids : [];
        if (!c.enrolledUids.includes(targetUser.uid)) c.enrolledUids.push(targetUser.uid);
      }
    }
  }

  const accessSummary = expiresAtIso
    ? `متاح حتى ${new Date(expiresAtIso).toLocaleDateString('ar-EG')}`
    : 'وصول دائم مدى الحياة';
  pushPaymentNotification(
    db,
    targetUser.uid,
    isAllScope ? 'تم منحك الباقة الشاملة لجميع الكورسات!' : `تم تفعيل كورس: ${course?.title}`,
    `قامت إدارة المنارة بتفعيل الاشتراك في حسابك (${accessSummary}).`,
    course?.id
  );
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: isAllScope ? 'منح باقة شاملة يدوياً' : 'تفعيل يدوي لكورس مدفوع',
    targetType: 'course',
    targetId: isAllScope ? 'all_courses' : course.id,
    details: `${targetUser.displayName} (${targetUser.aiId}) → ${isAllScope ? 'جميع الكورسات' : course.title} (${accessSummary})`,
  });
  saveDB(db);
  res.json({
    ok: true,
    member: {
      uid: targetUser.uid,
      displayName: targetUser.displayName,
      aiId: targetUser.aiId,
      email: targetUser.email,
      allAccess: getUserActiveAllPass(targetUser),
      expiresAt: expiresAtIso,
    },
  });
});

router.post('/education/courses/:id/access/revoke', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const isAllScope = req.params.id === 'all' || Boolean(req.body?.revokeAll);
  const course = isAllScope ? null : db.courses.find((c: any) => c.id === req.params.id);
  if (!isAllScope && !course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const targetUid = String(req.body?.uid || '').trim();
  const targetUser = db.users[targetUid];
  if (!targetUser) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }

  if (isAllScope) {
    targetUser.unlockedAllCourses = false;
    delete targetUser.unlockedAllExpiresAt;
    pushPaymentNotification(
      db,
      targetUser.uid,
      'تحديث صلاحية الباقة الشاملة',
      'تم إيقاف الباقة الشاملة على حسابك من قِبل الإدارة.'
    );
  } else if (course) {
    targetUser.unlockedCourseIds = (Array.isArray(targetUser.unlockedCourseIds) ? targetUser.unlockedCourseIds : []).filter(
      (id) => id !== course.id
    );
    if (targetUser.unlockedCourseExpiries && typeof targetUser.unlockedCourseExpiries === 'object') {
      delete targetUser.unlockedCourseExpiries[course.id];
    }
    if (Array.isArray(course.enrolledUids)) {
      course.enrolledUids = course.enrolledUids.filter((id: string) => id !== targetUser.uid);
    }
    pushPaymentNotification(
      db,
      targetUser.uid,
      `تحديث اشتراك كورس: ${course.title}`,
      'تم سحب صلاحية الوصول إلى هذا الكورس من حسابك من قِبل الإدارة.',
      course.id
    );
  }

  targetUser.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: isAllScope ? 'سحب باقة شاملة من طالب' : 'سحب اشتراك كورس من طالب',
    targetType: 'course',
    targetId: isAllScope ? 'all_courses' : course.id,
    details: `${targetUser.displayName} (${targetUser.aiId})`,
  });
  saveDB(db);
  res.json({ ok: true });
});

// Permanent append-only watched lesson endpoint (cannot be unchecked)
router.post('/education/lessons/:lessonId/watched', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const lessonId = String(req.params.lessonId || '').trim().slice(0, 140);
  if (!lessonId) {
    res.status(400).json({ error: 'معرّف الدرس غير صالح.' });
    return;
  }
  const userRec = db.users[uid];
  if (!userRec) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  const current = Array.isArray(userRec.completedLessons) ? userRec.completedLessons : [];
  if (!current.includes(lessonId)) {
    userRec.completedLessons = Array.from(new Set([...current, lessonId])).slice(-1000);
    userRec.updatedAt = new Date().toISOString();
    saveDB(db);
  }
  res.json({ completedLessons: userRec.completedLessons || [] });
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

router.patch('/education/subjects/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.subjects = Array.isArray(db.subjects) ? db.subjects : [];
  const target = db.subjects.find((s) => s.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'المادة غير موجودة.' });
    return;
  }
  const { name, stage, grade, bacTrack, description, accentColor } = req.body || {};
  if (name !== undefined) {
    const cleanName = String(name || '').trim().normalize('NFC').slice(0, 80);
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'اسم المادة الدراسية مطلوب (حرفان فأكثر).' });
      return;
    }
    const conflict = db.subjects.find(
      (s) => s.id !== target.id && String(s.name || '').toLowerCase() === cleanName.toLowerCase()
    );
    if (conflict) {
      res.status(409).json({ error: 'يوجد نوع/مادة أخرى بنفس الاسم.' });
      return;
    }
    target.name = cleanName;
  }
  if (stage !== undefined) target.stage = String(stage || 'الكل').trim().slice(0, 64);
  if (grade !== undefined) target.grade = String(grade || 'جميع الصفوف').trim().slice(0, 64);
  if (bacTrack !== undefined) target.bacTrack = String(bacTrack || 'جميع المسالك').trim().slice(0, 64);
  if (description !== undefined) target.description = String(description || '').trim().slice(0, 400);
  if (accentColor !== undefined) target.accentColor = String(accentColor || '#0F766E').trim().slice(0, 24);
  saveDB(db);
  res.json({ subject: target, subjects: db.subjects });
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
    stage: rawStage,
    grade: rawGrade,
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
    isPaid,
    price,
    originalPrice,
    accessDurationDays,
    currency,
    paymentHint,
  } = req.body || {};
  const stage = String(rawStage || 'الثانية باكالوريا').trim();
  const grade = String(rawGrade || bacTrack || 'الثانية باكالوريا').trim();
  if (!title || String(title).trim().length < 2) {
    res.status(400).json({ error: 'عنوان الكورس مطلوب (حرفان فأكثر).' });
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
    isPaid: Boolean(isPaid),
    price: isPaid ? Math.max(0, Math.min(100000, Number(price) || 0)) : 0,
    originalPrice: isPaid ? Math.max(0, Math.min(100000, Number(originalPrice) || 0)) : 0,
    accessDurationDays: isPaid ? Math.max(0, Math.min(3650, Math.trunc(Number(accessDurationDays) || 0))) : 0,
    currency: String(currency || 'ج.م').trim().slice(0, 16) || 'ج.م',
    paymentHint: String(paymentHint || '').trim().slice(0, 300),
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
    orderIndex:
      db.courses.reduce(
        (max: number, item: any) =>
          typeof item?.orderIndex === 'number' && Number.isFinite(item.orderIndex)
            ? Math.max(max, item.orderIndex)
            : max,
        -1
      ) + 1,
    createdAt: now,
    updatedAt: now,
  };
  db.courses.push(course);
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

router.patch('/education/courses/reorder', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const rawIds: unknown = req.body?.courseIds;
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    res.status(400).json({ error: 'قائمة ترتيب الكورسات مطلوبة.' });
    return;
  }
  const courseIds = rawIds.map((id) => String(id || '').trim()).filter(Boolean);
  const byId = new Map<string, any>((db.courses || []).map((c: any) => [String(c.id), c]));
  const reordered: any[] = [];
  for (const cid of courseIds) {
    const found = byId.get(cid);
    if (found) {
      reordered.push(found);
      byId.delete(cid);
    }
  }
  for (const leftover of byId.values()) {
    reordered.push(leftover);
  }
  reordered.forEach((c: any, idx: number) => {
    c.orderIndex = idx;
  });
  db.courses = reordered;
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إعادة ترتيب الكورسات',
    targetType: 'course',
    targetId: 'courses_order',
    details: `عدد الكورسات: ${reordered.length}`,
  });
  saveDB(db);
  res.json({ courses: db.courses });
});

router.patch('/education/courses/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const { title, stage, grade, bacTrack, subject, level, description, thumbnailUrl, visibility, orderIndex, isPaid, price, originalPrice, accessDurationDays, currency, paymentHint } = req.body || {};
  if (typeof title === 'string' && title.trim().length >= 2) course.title = title.trim().slice(0, 140);
  if (typeof stage === 'string' && stage.trim()) course.stage = stage.trim().slice(0, 64);
  if (typeof grade === 'string' && grade.trim()) course.grade = grade.trim().slice(0, 64);
  if (typeof bacTrack === 'string' && bacTrack.trim()) course.bacTrack = bacTrack.trim().slice(0, 64);
  if (typeof subject === 'string' && subject.trim()) course.subject = subject.trim().slice(0, 64);
  if (['مبتدئ', 'متوسط', 'متقدم'].includes(level)) course.level = level;
  if (visibility === 'public' || visibility === 'private') course.visibility = visibility;
  if (typeof isPaid === 'boolean') {
    course.isPaid = isPaid;
    if (!isPaid) {
      course.price = 0;
      course.originalPrice = 0;
      course.accessDurationDays = 0;
    }
  }
  if (price !== undefined && Number.isFinite(Number(price))) {
    course.price = course.isPaid ? Math.max(0, Math.min(100000, Number(price))) : 0;
  }
  if (originalPrice !== undefined && Number.isFinite(Number(originalPrice))) {
    course.originalPrice = course.isPaid ? Math.max(0, Math.min(100000, Number(originalPrice))) : 0;
  }
  if (accessDurationDays !== undefined && Number.isFinite(Number(accessDurationDays))) {
    course.accessDurationDays = course.isPaid ? Math.max(0, Math.min(3650, Math.trunc(Number(accessDurationDays)))) : 0;
  }
  if (typeof currency === 'string' && currency.trim()) course.currency = currency.trim().slice(0, 16);
  if (typeof paymentHint === 'string') course.paymentHint = paymentHint.trim().slice(0, 300);
  if (typeof orderIndex === 'number' && Number.isFinite(orderIndex) && orderIndex >= 0) {
    course.orderIndex = Math.trunc(orderIndex);
  }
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

router.patch('/education/courses/:id/units/reorder', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const unitIds: string[] = Array.isArray(req.body?.unitIds) ? req.body.unitIds.map(String) : [];
  const units = Array.isArray(course.units) ? course.units : [];
  const byId = new Map(units.map((u: any) => [u.id, u]));
  const reordered: any[] = [];
  for (const uid of unitIds) {
    const found = byId.get(uid);
    if (found) {
      reordered.push(found);
      byId.delete(uid);
    }
  }
  for (const leftover of byId.values()) {
    reordered.push(leftover);
  }
  course.units = reordered;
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
  const userRec = db.users[req.user!.uid];
  const isStaff = isStaffModerator(req.user);
  if (course.isPaid && !userHasCourseAccess(userRec, course, isStaff)) {
    res.status(403).json({ error: 'هذا الكورس مدفوع. يرجى إدخال كود التفعيل لفتح الكورس والاشتراك فيه.' });
    return;
  }
  course.enrolledUids = Array.isArray(course.enrolledUids) ? course.enrolledUids : [];
  if (!course.enrolledUids.includes(req.user!.uid)) {
    course.enrolledUids.push(req.user!.uid);
    saveDB(db);
  }
  res.json({ course: sanitizeCourseForViewer(course, userRec, isStaff) });
});

router.post('/education/courses/:id/lessons', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const { unitId, newUnitTitle, title, summary, durationMin, videoUrl, thumbnailUrl, images, attachments, isFreePreview } = req.body || {};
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
        .slice(0, 20)
        .map((att: any) => {
          const kind = att?.kind === 'exam' ? 'exam' : 'file';
          if (kind === 'exam') {
            const examId = String(att?.examId || '').trim().slice(0, 128);
            if (!examId) return null;
            return {
              kind: 'exam',
              examId,
              title: String(att?.title || 'امتحان مرفق').trim().slice(0, 140),
              subject: String(att?.subject || '').trim().slice(0, 80),
              durationMinutes: Math.max(0, Number(att?.durationMinutes) || 0),
            };
          }
          const safeUrl = validateSafeExternalUrl(att?.url, true);
          if (!safeUrl) return null;
          return {
            kind: 'file',
            fileId: att?.fileId ? String(att.fileId).trim().slice(0, 128) : undefined,
            title: String(att?.title || 'ملف مرفق').trim().slice(0, 140),
            url: safeUrl,
            mimeType: String(att?.mimeType || 'application/octet-stream').slice(0, 100),
            sizeBytes: Number.isFinite(Number(att?.sizeBytes)) ? Math.max(0, Number(att.sizeBytes)) : 0,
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
    isFreePreview: Boolean(isFreePreview),
    archived: false,
  };
  targetUnit.lessons = Array.isArray(targetUnit.lessons) ? targetUnit.lessons : [];
  targetUnit.lessons.push(lesson);
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.status(201).json({ course, lesson });
});

router.patch('/education/courses/:id/lessons/reorder', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const { unitId, lessonIds } = req.body || {};
  const unit = (course.units || []).find((u: any) => u.id === unitId);
  if (!unit) {
    res.status(404).json({ error: 'الوحدة غير موجودة.' });
    return;
  }
  const lessons = Array.isArray(unit.lessons) ? unit.lessons : [];
  const byId = new Map(lessons.map((l: any) => [l.id, l]));
  const reordered: any[] = [];
  for (const lid of Array.isArray(lessonIds) ? lessonIds.map(String) : []) {
    const found = byId.get(lid);
    if (found) {
      reordered.push(found);
      byId.delete(lid);
    }
  }
  for (const leftover of byId.values()) {
    reordered.push(leftover);
  }
  unit.lessons = reordered;
  course.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ course, unit });
});

router.patch('/education/courses/:id/lessons/:lessonId', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const course = db.courses.find((c) => c.id === req.params.id);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  let targetLesson: any = null;
  let currentUnit: any = null;
  for (const unit of course.units || []) {
    const found = (unit.lessons || []).find((l: any) => l.id === req.params.lessonId);
    if (found) {
      targetLesson = found;
      currentUnit = unit;
      break;
    }
  }
  if (!targetLesson) {
    res.status(404).json({ error: 'الدرس غير موجود.' });
    return;
  }
  const { title, summary, durationMin, videoUrl, thumbnailUrl, images, flashcards, archived, unitId: nextUnitId, attachments, isFreePreview } = req.body || {};
  if (typeof title === 'string' && title.trim()) targetLesson.title = title.trim().slice(0, 140);
  if (typeof summary === 'string') targetLesson.summary = summary.trim();
  if (durationMin !== undefined) targetLesson.durationMin = Math.max(1, Number(durationMin) || 15);
  if (typeof archived === 'boolean') targetLesson.archived = archived;
  if (typeof isFreePreview === 'boolean') targetLesson.isFreePreview = isFreePreview;
  if (Array.isArray(flashcards)) {
    targetLesson.flashcards = flashcards
      .slice(0, 30)
      .map((f: any) => ({
        front: String(f?.front || '').trim().slice(0, 400),
        back: String(f?.back || '').trim().slice(0, 800),
      }))
      .filter((f: any) => f.front && f.back);
  }
  if (Array.isArray(attachments)) {
    targetLesson.attachments = attachments
      .slice(0, 20)
      .map((att: any) => {
        const kind = att?.kind === 'exam' ? 'exam' : 'file';
        if (kind === 'exam') {
          const examId = String(att?.examId || '').trim().slice(0, 128);
          if (!examId) return null;
          return {
            kind: 'exam',
            examId,
            title: String(att?.title || 'امتحان مرفق').trim().slice(0, 140),
            subject: String(att?.subject || '').trim().slice(0, 80),
            durationMinutes: Math.max(0, Number(att?.durationMinutes) || 0),
          };
        }
        const safeUrl = validateSafeExternalUrl(att?.url, true);
        if (!safeUrl) return null;
        return {
          kind: 'file',
          fileId: att?.fileId ? String(att.fileId).trim().slice(0, 128) : undefined,
          title: String(att?.title || 'ملف مرفق').trim().slice(0, 140),
          url: safeUrl,
          mimeType: String(att?.mimeType || 'application/octet-stream').slice(0, 100),
          sizeBytes: Number.isFinite(Number(att?.sizeBytes)) ? Math.max(0, Number(att.sizeBytes)) : 0,
        };
      })
      .filter(Boolean);
  }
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
  if (nextUnitId && currentUnit && nextUnitId !== currentUnit.id) {
    const destinationUnit = (course.units || []).find((u: any) => u.id === nextUnitId);
    if (destinationUnit) {
      currentUnit.lessons = (currentUnit.lessons || []).filter((l: any) => l.id !== targetLesson.id);
      destinationUnit.lessons = Array.isArray(destinationUnit.lessons) ? destinationUnit.lessons : [];
      destinationUnit.lessons.push(targetLesson);
    }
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
  const courseId = String(req.body?.courseId || '').trim();
  if (!courseId) {
    res.status(400).json({ error: 'معرف الكورس مطلوب.' });
    return;
  }
  const db = getDB();
  const isStaff = isStaffModerator(req.user);
  const course = db.courses.find((c) => c.id === courseId);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  if (course.visibility === 'private' && !isStaff && course.authorUid !== req.user!.uid) {
    res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى هذا الكورس.' });
    return;
  }
  const u = db.users[req.user!.uid];
  if (!u || !userHasCourseAccess(u, course, isStaff)) {
    res.status(403).json({ error: 'يجب الاشتراك في الكورس أولاً للحصول على الشهادة.' });
    return;
  }
  const already = db.certificates.find((c) => c.userId === req.user!.uid && c.courseId === courseId);
  if (already) {
    res.json({ certificate: already });
    return;
  }
  const cert = {
    id: `cert_course_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    userId: req.user!.uid,
    userName: req.user!.displayName,
    courseId,
    title: `شهادة إتمام كورس: ${String(course.title || 'كورس أكاديمي').slice(0, 140)}`,
    scoreText: '100% مكتمل',
    issuedAt: new Date().toISOString(),
  };
  db.certificates.unshift(cert);
  u.points += 100;
  u.level = Math.max(1, Math.floor(u.points / 150) + 1);
  saveDB(db);
  res.status(201).json({ certificate: cert, points: u.points });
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

router.post('/education/study-sessions', requireAuth, studySessionLimiter, (req: AuthenticatedRequest, res) => {
  const { subject, minutes, mode } = req.body || {};
  const mins = Math.min(240, Math.max(1, Math.trunc(Number(minutes) || 25)));
  const db = getDB();
  const u = db.users[req.user!.uid];
  if (!u) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  const session = {
    id: `sess_${Date.now()}`,
    userId: req.user!.uid,
    subject: String(subject || 'مذاكرة عامة').slice(0, 120),
    minutes: mins,
    mode: ['focus', 'pomodoro', 'review', 'break'].includes(mode) ? mode : 'focus',
    createdAt: new Date().toISOString(),
  };
  db.studySessions.unshift(session);
  if (db.studySessions.length > 2000) db.studySessions = db.studySessions.slice(0, 2000);
  u.studyMinutes += mins;
  u.points += Math.round(mins / 5) * 2;
  u.level = Math.max(1, Math.floor(u.points / 150) + 1);
  saveDB(db);
  res.status(201).json({ session, studyMinutes: u.studyMinutes, points: u.points, level: u.level });
});

router.post('/education/rate-lesson', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const courseId = String(req.body?.courseId || '').trim();
  const { rating, comment } = req.body || {};
  const score = Math.min(5, Math.max(1, Math.trunc(Number(rating) || 5)));
  const db = getDB();
  const course = db.courses.find((c) => c.id === courseId);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const existingIdx = db.lessonRatings.findIndex((r: any) => r.courseId === courseId && r.userId === req.user!.uid);
  const entry = {
    id: existingIdx >= 0 ? db.lessonRatings[existingIdx].id : `rat_${Date.now()}`,
    courseId,
    userId: req.user!.uid,
    rating: score,
    comment: String(comment || '').slice(0, 300),
    createdAt: new Date().toISOString(),
  };
  if (existingIdx >= 0) db.lessonRatings[existingIdx] = entry;
  else db.lessonRatings.unshift(entry);
  const courseRatings = db.lessonRatings.filter((r: any) => r.courseId === courseId);
  course.ratingCount = courseRatings.length;
  course.ratingAvg = Number(
    (courseRatings.reduce((acc: number, r: any) => acc + (Number(r.rating) || 5), 0) / Math.max(1, courseRatings.length)).toFixed(1)
  );
  saveDB(db);
  res.json({ ok: true, course });
});

// ==================== LIVE CLASSES & ATTENDANCE ====================

const ALLOWED_LIVE_PLATFORMS = ['Zoom', 'Google Meet', 'YouTube Live', 'Microsoft Teams', 'بث مباشر'];
const ALLOWED_LIVE_STATUSES = ['scheduled', 'live', 'ended'];

router.get('/education/live-classes', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const isStaff = isStaffModerator(req.user);
  db.liveClasses = Array.isArray(db.liveClasses) ? db.liveClasses : [];
  db.attendance = Array.isArray(db.attendance) ? db.attendance : [];

  const statusRank: Record<string, number> = { live: 0, scheduled: 1, ended: 2 };
  const classes = [...db.liveClasses]
    .sort((a: any, b: any) => {
      const ra = statusRank[a.status] ?? 1;
      const rb = statusRank[b.status] ?? 1;
      if (ra !== rb) return ra - rb;
      const ta = new Date(a.scheduledAt || a.createdAt || 0).getTime();
      const tb = new Date(b.scheduledAt || b.createdAt || 0).getTime();
      return a.status === 'ended' ? tb - ta : ta - tb;
    })
    .map((lc: any) => {
      const records = db.attendance.filter((att: any) => att.liveClassId === lc.id);
      const myAttended = records.some((att: any) => att.userId === uid);
      return {
        id: lc.id,
        title: lc.title,
        subject: lc.subject || 'عام',
        courseId: lc.courseId || '',
        courseTitle: lc.courseTitle || '',
        bacTrack: lc.bacTrack || 'جميع المسالك',
        teacherName: lc.teacherName || 'المعلم',
        platform: lc.platform || 'Zoom',
        meetingUrl: lc.meetingUrl || '',
        recordingUrl: lc.recordingUrl || '',
        scheduledAt: lc.scheduledAt,
        durationMin: Number(lc.durationMin) || 60,
        status: ALLOWED_LIVE_STATUSES.includes(lc.status) ? lc.status : 'scheduled',
        notes: lc.notes || '',
        createdByUid: lc.createdByUid,
        createdAt: lc.createdAt,
        updatedAt: lc.updatedAt,
        attendeesCount: records.length,
        myAttended,
        ...(isStaff ? { attendees: records.slice(0, 200) } : {}),
      };
    });

  const myAttendanceCount = db.attendance.filter((att: any) => att.userId === uid).length;
  res.json({ liveClasses: classes, myAttendanceCount });
});

router.post('/education/live-classes', requireStaff, (req: AuthenticatedRequest, res) => {
  const {
    title,
    subject,
    courseId,
    bacTrack,
    teacherName,
    platform,
    meetingUrl,
    recordingUrl,
    scheduledAt,
    durationMin,
    status,
    notes,
    notifyStudents,
  } = req.body || {};

  const cleanTitle = String(title || '').trim().slice(0, 160);
  if (cleanTitle.length < 2) {
    res.status(400).json({ error: 'يرجى إدخال عنوان الحصة المباشرة.' });
    return;
  }

  const rawMeetingUrl = String(meetingUrl || '').trim();
  const safeMeetingUrl = rawMeetingUrl ? validateSafeExternalUrl(rawMeetingUrl, false) : '';
  if (rawMeetingUrl && !safeMeetingUrl) {
    res.status(400).json({ error: 'رابط الحصة المباشرة غير صالح أو غير آمن (استخدم رابط https صحيح).' });
    return;
  }

  const rawRecordingUrl = String(recordingUrl || '').trim();
  const safeRecordingUrl = rawRecordingUrl ? validateSafeExternalUrl(rawRecordingUrl, false) : '';
  if (rawRecordingUrl && !safeRecordingUrl) {
    res.status(400).json({ error: 'رابط تسجيل الحصة غير صالح أو غير آمن.' });
    return;
  }

  const schedDate = new Date(scheduledAt || Date.now() + 60 * 60 * 1000);
  if (!Number.isFinite(schedDate.getTime())) {
    res.status(400).json({ error: 'موعد الحصة المباشرة غير صالح.' });
    return;
  }

  const db = getDB();
  db.liveClasses = Array.isArray(db.liveClasses) ? db.liveClasses : [];
  const linkedCourse = courseId ? db.courses.find((c: any) => c.id === String(courseId)) : null;
  const now = new Date().toISOString();
  const nextStatus = ALLOWED_LIVE_STATUSES.includes(status) ? status : 'scheduled';
  const entry = {
    id: `live_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    title: cleanTitle,
    subject: String(subject || linkedCourse?.subject || 'عام').trim().slice(0, 80),
    courseId: linkedCourse ? linkedCourse.id : '',
    courseTitle: linkedCourse ? String(linkedCourse.title || '').slice(0, 140) : '',
    bacTrack: String(bacTrack || linkedCourse?.bacTrack || 'جميع المسالك').trim().slice(0, 80),
    teacherName: String(teacherName || req.user!.displayName || 'المعلم').trim().slice(0, 80),
    platform: ALLOWED_LIVE_PLATFORMS.includes(platform) ? platform : 'Zoom',
    meetingUrl: safeMeetingUrl || '',
    recordingUrl: safeRecordingUrl || '',
    scheduledAt: schedDate.toISOString(),
    durationMin: Math.max(10, Math.min(360, Math.trunc(Number(durationMin) || 60))),
    status: nextStatus,
    notes: String(notes || '').trim().slice(0, 600),
    createdByUid: req.user!.uid,
    createdAt: now,
    updatedAt: now,
  };

  db.liveClasses.unshift(entry);
  if (db.liveClasses.length > 300) db.liveClasses = db.liveClasses.slice(0, 300);

  if (notifyStudents) {
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    const recipients = Object.values(db.users)
      .filter((u) => !u.isSuspended && u.uid !== req.user!.uid)
      .slice(0, 150);
    for (const u of recipients) {
      db.notifications.unshift({
        id: `notif_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        recipientUid: u.uid,
        title: nextStatus === 'live' ? `بث مباشر الآن: ${entry.title}` : `حصة مباشرة قادمة: ${entry.title}`,
        body: `${entry.teacherName} · ${entry.subject} · ${entry.platform}`,
        category: 'education',
        priority: nextStatus === 'live' ? 'urgent' : 'important',
        linkSection: 'education',
        senderName: entry.teacherName,
        isRead: false,
        createdAt: now,
      });
    }
    if (db.notifications.length > 3000) db.notifications = db.notifications.slice(0, 3000);
  }

  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'جدولة حصة مباشرة',
    targetType: 'live_class',
    targetId: entry.id,
    details: `${entry.title} (${entry.platform})`,
  });

  saveDB(db);
  res.status(201).json({ liveClass: { ...entry, attendeesCount: 0, myAttended: false, attendees: [] } });
});

router.patch('/education/live-classes/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.liveClasses = Array.isArray(db.liveClasses) ? db.liveClasses : [];
  const lc = db.liveClasses.find((item: any) => item.id === req.params.id);
  if (!lc) {
    res.status(404).json({ error: 'الحصة المباشرة غير موجودة.' });
    return;
  }

  const {
    title,
    subject,
    bacTrack,
    teacherName,
    platform,
    meetingUrl,
    recordingUrl,
    scheduledAt,
    durationMin,
    status,
    notes,
  } = req.body || {};

  if (typeof title === 'string' && title.trim().length >= 2) lc.title = title.trim().slice(0, 160);
  if (typeof subject === 'string' && subject.trim()) lc.subject = subject.trim().slice(0, 80);
  if (typeof bacTrack === 'string' && bacTrack.trim()) lc.bacTrack = bacTrack.trim().slice(0, 80);
  if (typeof teacherName === 'string' && teacherName.trim()) lc.teacherName = teacherName.trim().slice(0, 80);
  if (ALLOWED_LIVE_PLATFORMS.includes(platform)) lc.platform = platform;
  if (ALLOWED_LIVE_STATUSES.includes(status)) lc.status = status;
  if (typeof notes === 'string') lc.notes = notes.trim().slice(0, 600);
  if (durationMin !== undefined) lc.durationMin = Math.max(10, Math.min(360, Math.trunc(Number(durationMin) || 60)));

  if (meetingUrl !== undefined) {
    const raw = String(meetingUrl || '').trim();
    const safe = raw ? validateSafeExternalUrl(raw, false) : '';
    if (raw && !safe) {
      res.status(400).json({ error: 'رابط الحصة المباشرة غير صالح.' });
      return;
    }
    lc.meetingUrl = safe || '';
  }

  if (recordingUrl !== undefined) {
    const raw = String(recordingUrl || '').trim();
    const safe = raw ? validateSafeExternalUrl(raw, false) : '';
    if (raw && !safe) {
      res.status(400).json({ error: 'رابط التسجيل غير صالح.' });
      return;
    }
    lc.recordingUrl = safe || '';
  }

  if (scheduledAt) {
    const d = new Date(scheduledAt);
    if (Number.isFinite(d.getTime())) lc.scheduledAt = d.toISOString();
  }

  lc.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ liveClass: lc });
});

router.delete('/education/live-classes/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.liveClasses = Array.isArray(db.liveClasses) ? db.liveClasses : [];
  db.attendance = Array.isArray(db.attendance) ? db.attendance : [];
  const idx = db.liveClasses.findIndex((item: any) => item.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الحصة المباشرة غير موجودة.' });
    return;
  }
  const [removed] = db.liveClasses.splice(idx, 1);
  db.attendance = db.attendance.filter((a: any) => a.liveClassId !== removed.id);
  saveDB(db);
  res.json({ deleted: true, id: removed.id });
});

router.post('/education/live-classes/:id/attend', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.liveClasses = Array.isArray(db.liveClasses) ? db.liveClasses : [];
  db.attendance = Array.isArray(db.attendance) ? db.attendance : [];
  const lc = db.liveClasses.find((item: any) => item.id === req.params.id);
  if (!lc) {
    res.status(404).json({ error: 'الحصة المباشرة غير موجودة.' });
    return;
  }
  const uid = req.user!.uid;
  const existing = db.attendance.find((a: any) => a.liveClassId === lc.id && a.userId === uid);
  let awardedPoints = 0;
  let userPoints = db.users[uid]?.points ?? req.user!.points;
  let userLevel = db.users[uid]?.level ?? req.user!.level;

  if (!existing) {
    const rec = {
      id: `attd_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      liveClassId: lc.id,
      liveClassTitle: lc.title,
      subject: lc.subject || 'عام',
      userId: uid,
      userName: req.user!.displayName,
      userAiId: req.user!.aiId,
      bacTrack: req.user!.bacTrack || 'الثانية باكالوريا',
      attendedAt: new Date().toISOString(),
    };
    db.attendance.unshift(rec);
    if (db.attendance.length > 5000) db.attendance = db.attendance.slice(0, 5000);
    const u = db.users[uid];
    if (u) {
      u.points += 10;
      u.level = Math.max(1, Math.floor(u.points / 150) + 1);
      awardedPoints = 10;
      userPoints = u.points;
      userLevel = u.level;
    }
    saveDB(db);
  }

  const attendeesCount = db.attendance.filter((a: any) => a.liveClassId === lc.id).length;
  res.json({
    ok: true,
    alreadyAttended: Boolean(existing),
    awardedPoints,
    points: userPoints,
    level: userLevel,
    attendeesCount,
    meetingUrl: lc.meetingUrl || '',
    recordingUrl: lc.recordingUrl || '',
  });
});

// ==================== LESSON Q&A («اسأل المعلم») ====================

router.get('/education/lessons/:lessonId/questions', requireAuth, (req: AuthenticatedRequest, res) => {
  const lessonId = String(req.params.lessonId || '').trim();
  const courseId = String(req.query.courseId || '').trim();
  const db = getDB();
  const isStaff = isStaffModerator(req.user);
  const u = db.users[req.user!.uid];

  if (courseId) {
    const course = db.courses.find((c: any) => c.id === courseId);
    if (course && !userHasCourseAccess(u, course, isStaff)) {
      res.status(403).json({ error: 'اشترك في الكورس أولاً للاطلاع على أسئلة الدرس.' });
      return;
    }
  }

  db.lessonQuestions = Array.isArray(db.lessonQuestions) ? db.lessonQuestions : [];
  const items = db.lessonQuestions
    .filter((q) => q.lessonId === lessonId && (!courseId || q.courseId === courseId))
    .sort((a, b) => {
      const aResolved = a.isResolved ? 1 : 0;
      const bResolved = b.isResolved ? 1 : 0;
      if (aResolved !== bResolved) return aResolved - bResolved;
      const upDiff = (b.upvotes?.length || 0) - (a.upvotes?.length || 0);
      if (upDiff !== 0) return upDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  res.json({ questions: items });
});

router.post('/education/lessons/:lessonId/questions', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const lessonId = String(req.params.lessonId || '').trim().slice(0, 128);
  const courseId = String(req.body?.courseId || '').trim().slice(0, 128);
  const text = String(req.body?.text || '').trim().slice(0, 1500);
  const rawTs = req.body?.timestampSec;
  const timestampSec =
    rawTs !== undefined && rawTs !== null && Number.isFinite(Number(rawTs)) && Number(rawTs) >= 0
      ? Math.min(86400, Math.floor(Number(rawTs)))
      : undefined;

  if (!lessonId || !courseId || text.length < 3) {
    res.status(400).json({ error: 'اكتب سؤالك بوضوح (3 أحرف على الأقل).' });
    return;
  }

  const db = getDB();
  const course = db.courses.find((c: any) => c.id === courseId);
  if (!course) {
    res.status(404).json({ error: 'الكورس غير موجود.' });
    return;
  }
  const isStaff = isStaffModerator(req.user);
  const u = db.users[req.user!.uid];
  if (!userHasCourseAccess(u, course, isStaff)) {
    res.status(403).json({ error: 'يجب الاشتراك في الكورس لطرح أسئلة على هذا الدرس.' });
    return;
  }

  let lessonTitle = String(req.body?.lessonTitle || 'درس').slice(0, 140);
  for (const unit of course.units || []) {
    const found = (unit.lessons || []).find((l: any) => l.id === lessonId);
    if (found) {
      lessonTitle = String(found.title || lessonTitle).slice(0, 140);
      break;
    }
  }

  db.lessonQuestions = Array.isArray(db.lessonQuestions) ? db.lessonQuestions : [];
  const now = new Date().toISOString();
  const question = {
    id: `lqa_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    courseId,
    lessonId,
    lessonTitle,
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    authorAiId: req.user!.aiId,
    text,
    ...(timestampSec !== undefined ? { timestampSec } : {}),
    upvotes: [],
    isResolved: false,
    replies: [],
    createdAt: now,
    updatedAt: now,
  };

  db.lessonQuestions.unshift(question);
  if (db.lessonQuestions.length > 3000) db.lessonQuestions = db.lessonQuestions.slice(0, 3000);

  if (course.authorUid && course.authorUid !== req.user!.uid) {
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    db.notifications.unshift({
      id: `notif_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      recipientUid: course.authorUid,
      title: `سؤال جديد في درس: ${lessonTitle}`,
      body: `${req.user!.displayName}: ${text.slice(0, 140)}`,
      category: 'education',
      priority: 'normal',
      linkSection: 'education',
      linkTargetId: courseId,
      senderName: req.user!.displayName,
      isRead: false,
      createdAt: now,
    });
  }

  saveDB(db);
  res.status(201).json({ question });
});

router.post('/education/lessons/:lessonId/questions/:qId/reply', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const { qId } = req.params;
  const text = String(req.body?.text || '').trim().slice(0, 1500);
  if (text.length < 2) {
    res.status(400).json({ error: 'نص الرد مطلوب.' });
    return;
  }
  const db = getDB();
  db.lessonQuestions = Array.isArray(db.lessonQuestions) ? db.lessonQuestions : [];
  const q = db.lessonQuestions.find((item) => item.id === qId);
  if (!q) {
    res.status(404).json({ error: 'السؤال غير موجود.' });
    return;
  }
  const course = db.courses.find((c: any) => c.id === q.courseId);
  const isStaff = isStaffModerator(req.user) || Boolean(req.user!.isTeacher) || Boolean(course && course.authorUid === req.user!.uid);
  const u = db.users[req.user!.uid];
  if (course && !userHasCourseAccess(u, course, isStaff)) {
    res.status(403).json({ error: 'لا تملك صلاحية الرد على هذا الدرس.' });
    return;
  }
  if (q.replies.length >= 100) {
    res.status(400).json({ error: 'وصل السؤال للحد الأقصى للردود.' });
    return;
  }

  const now = new Date().toISOString();
  const reply = {
    id: `lqar_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    authorAiId: req.user!.aiId,
    authorRoleName: isStaff ? (req.user!.roleName || 'المعلم / الإدارة') : undefined,
    isTeacherReply: isStaff,
    text,
    createdAt: now,
  };
  q.replies.push(reply);
  if (isStaff && req.body?.markResolved !== false) {
    q.isResolved = true;
  }
  q.updatedAt = now;

  if (q.authorUid !== req.user!.uid) {
    db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
    db.notifications.unshift({
      id: `notif_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      recipientUid: q.authorUid,
      title: isStaff ? `رد المعلم على سؤالك في: ${q.lessonTitle}` : `رد جديد على سؤالك في: ${q.lessonTitle}`,
      body: `${req.user!.displayName}: ${text.slice(0, 140)}`,
      category: 'education',
      priority: isStaff ? 'important' : 'normal',
      linkSection: 'education',
      linkTargetId: q.courseId,
      senderName: req.user!.displayName,
      isRead: false,
      createdAt: now,
    });
  }

  saveDB(db);
  res.status(201).json({ question: q });
});

router.post('/education/lessons/:lessonId/questions/:qId/upvote', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.lessonQuestions = Array.isArray(db.lessonQuestions) ? db.lessonQuestions : [];
  const q = db.lessonQuestions.find((item) => item.id === req.params.qId);
  if (!q) {
    res.status(404).json({ error: 'السؤال غير موجود.' });
    return;
  }
  q.upvotes = Array.isArray(q.upvotes) ? q.upvotes : [];
  const idx = q.upvotes.indexOf(req.user!.uid);
  if (idx >= 0) q.upvotes.splice(idx, 1);
  else q.upvotes.push(req.user!.uid);
  saveDB(db);
  res.json({ question: q });
});

router.patch('/education/lessons/:lessonId/questions/:qId/resolve', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.lessonQuestions = Array.isArray(db.lessonQuestions) ? db.lessonQuestions : [];
  const q = db.lessonQuestions.find((item) => item.id === req.params.qId);
  if (!q) {
    res.status(404).json({ error: 'السؤال غير موجود.' });
    return;
  }
  const isStaff = isStaffModerator(req.user) || Boolean(req.user!.isTeacher);
  if (q.authorUid !== req.user!.uid && !isStaff) {
    res.status(403).json({ error: 'يمكن لصاحب السؤال أو المعلم فقط تغيير حالة الإجابة.' });
    return;
  }
  q.isResolved = typeof req.body?.isResolved === 'boolean' ? req.body.isResolved : !q.isResolved;
  q.updatedAt = new Date().toISOString();
  saveDB(db);
  res.json({ question: q });
});

router.delete('/education/lessons/:lessonId/questions/:qId', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.lessonQuestions = Array.isArray(db.lessonQuestions) ? db.lessonQuestions : [];
  const idx = db.lessonQuestions.findIndex((item) => item.id === req.params.qId);
  if (idx < 0) {
    res.status(404).json({ error: 'السؤال غير موجود.' });
    return;
  }
  const target = db.lessonQuestions[idx];
  const isStaff = isStaffModerator(req.user);
  if (target.authorUid !== req.user!.uid && !isStaff) {
    res.status(403).json({ error: 'يمكن لصاحب السؤال أو الإدارة فقط حذفه.' });
    return;
  }
  db.lessonQuestions.splice(idx, 1);
  saveDB(db);
  res.json({ deleted: true, id: target.id });
});

// ==================== HONOR ROLL, STUDENT TRACKING & PARENT REPORT ====================

function buildStudentMetrics(db: ReturnType<typeof getDB>, u: ServerUser) {
  const watchedLessons = Array.isArray(u.completedLessons) ? u.completedLessons.length : 0;
  const attendanceRecords = (Array.isArray(db.attendance) ? db.attendance : []).filter((a: any) => a.userId === u.uid);
  const attempts = (Array.isArray(db.examAttempts) ? db.examAttempts : []).filter((a: any) => a.userId === u.uid);
  const gradedAttempts = attempts.filter((a: any) => Number(a.maxScore) > 0);
  const examAvgPct =
    gradedAttempts.length > 0
      ? Math.round(
          gradedAttempts.reduce((acc: number, a: any) => acc + (Number(a.score) / Math.max(1, Number(a.maxScore))) * 100, 0) /
            gradedAttempts.length
        )
      : null;
  const submissions = (Array.isArray(db.submissions) ? db.submissions : []).filter((s: any) => s.studentUid === u.uid);
  const gradedSubmissions = submissions.filter((s: any) => s.status === 'graded').length;
  const certsCount = (Array.isArray(db.certificates) ? db.certificates : []).filter((c: any) => c.userId === u.uid).length;
  const unlockedCount = Array.isArray(u.unlockedCourseIds) ? u.unlockedCourseIds.length : 0;

  return {
    uid: u.uid,
    displayName: u.displayName,
    aiId: u.aiId,
    bacTrack: u.bacTrack || 'الثانية باكالوريا',
    avatarUrl: u.avatarUrl || '',
    points: Number(u.points) || 0,
    level: Number(u.level) || 1,
    studyMinutes: Number(u.studyMinutes) || 0,
    watchedLessons,
    attendanceCount: attendanceRecords.length,
    examsCount: attempts.length,
    examAvgPct,
    submissionsCount: submissions.length,
    gradedSubmissions,
    certificatesCount: certsCount,
    unlockedCoursesCount: unlockedCount,
    unlockedAllCourses: getUserActiveAllPass(u),
    badges: Array.isArray(u.badges) ? u.badges.slice(0, 6) : [],
    updatedAt: u.updatedAt,
  };
}

router.get('/education/honor-roll', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const rankedUsers = Object.values(db.users)
    .filter((u) => !u.isSuspended)
    .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0));

  const myRank = rankedUsers.findIndex((u) => u.uid === uid) + 1;
  const topStudents = rankedUsers.slice(0, 12).map((u, idx) => ({
    rank: idx + 1,
    uid: u.uid,
    displayName: u.privacyLevel === 'private' && u.uid !== uid && !isStaffModerator(req.user)
      ? 'طالب متميز'
      : u.displayName,
    aiId: u.aiId,
    bacTrack: u.bacTrack || 'الثانية باكالوريا',
    avatarUrl: u.privacyLevel === 'private' && u.uid !== uid ? '' : (u.avatarUrl || ''),
    points: Number(u.points) || 0,
    level: Number(u.level) || 1,
    watchedLessons: Array.isArray(u.completedLessons) ? u.completedLessons.length : 0,
    badges: Array.isArray(u.badges) ? u.badges.slice(0, 3) : [],
  }));

  const meUser = db.users[uid];
  const myReport = meUser ? { ...buildStudentMetrics(db, meUser), rank: myRank || 1, totalStudents: rankedUsers.length } : null;
  res.json({ topStudents, myReport, totalStudents: rankedUsers.length });
});

router.get('/education/students/tracking', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const students = Object.values(db.users)
    .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0))
    .slice(0, 300)
    .map((u) => ({
      ...buildStudentMetrics(db, u),
      tier: u.tier,
      isTeacher: Boolean(u.isTeacher),
      isSuspended: Boolean(u.isSuspended),
    }));

  const activeStudents = students.filter((s) => !s.isSuspended);
  const avgAttendance =
    activeStudents.length > 0
      ? Number((activeStudents.reduce((acc, s) => acc + s.attendanceCount, 0) / activeStudents.length).toFixed(1))
      : 0;
  const studentsWithExams = activeStudents.filter((s) => s.examAvgPct !== null);
  const avgExamScore =
    studentsWithExams.length > 0
      ? Math.round(studentsWithExams.reduce((acc, s) => acc + (s.examAvgPct || 0), 0) / studentsWithExams.length)
      : null;

  res.json({
    students,
    summary: {
      totalStudents: activeStudents.length,
      avgAttendance,
      avgExamScore,
      totalWatchedLessons: activeStudents.reduce((acc, s) => acc + s.watchedLessons, 0),
    },
  });
});

router.post('/education/students/:uid/notify', requireStaff, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const targetUid = String(req.params.uid || '').trim();
  const title = String(req.body?.title || 'رسالة متابعة من المعلم').trim().slice(0, 140);
  const body = String(req.body?.body || '').trim().slice(0, 600);
  const priority = ['normal', 'important', 'urgent'].includes(req.body?.priority) ? req.body.priority : 'important';
  if (!body) {
    res.status(400).json({ error: 'يرجى كتابة نص الرسالة أو التنبيه.' });
    return;
  }
  const db = getDB();
  const target = db.users[targetUid];
  if (!target) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  db.notifications = Array.isArray(db.notifications) ? db.notifications : [];
  db.notifications.unshift({
    id: `notif_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    recipientUid: targetUid,
    title,
    body,
    category: 'education',
    priority,
    linkSection: 'education',
    senderName: req.user!.displayName,
    isRead: false,
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 3000) db.notifications = db.notifications.slice(0, 3000);
  saveDB(db);
  res.json({ ok: true });
});

// ==================== EXAMS, QUESTION BANK & APPEALS ====================

router.get('/exams', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user!.uid;
  const isStaff = isStaffModerator(req.user);
  const safeExams = (Array.isArray(db.exams) ? db.exams : [])
    .filter((e: any) => isStaff || e.visibility !== 'private' || e.authorUid === uid)
    .map((e: any) => {
      if (isStaff || e.showCorrectAnswers !== false) return e;
      return {
        ...e,
        sections: (Array.isArray(e.sections) ? e.sections : []).map((sec: any) => ({
          ...sec,
          questions: (Array.isArray(sec.questions) ? sec.questions : []).map((q: any) => {
            const { correctAnswer: _ca, modelAnswerImageUrl: _ma, ...rest } = q || {};
            return rest;
          }),
        })),
      };
    });
  const safeQuestionBank = isStaff
    ? db.questionBank
    : (Array.isArray(db.questionBank) ? db.questionBank : []).map((q: any) => {
        const { correctAnswer: _ca, ...rest } = q || {};
        return rest;
      });
  res.json({
    exams: safeExams,
    questionBank: safeQuestionBank,
    attempts: db.examAttempts.filter((a) => a.userId === uid || isStaff),
    appeals: db.examAppeals.filter((ap) => ap.userId === uid || isStaff),
  });
});

function sanitizeExamSections(rawSections: any[]): any[] {
  return (Array.isArray(rawSections) ? rawSections : []).slice(0, 20).map((sec: any, sIdx: number) => ({
    id: String(sec?.id || `sec_${Date.now()}_${sIdx}`),
    title: String(sec?.title || 'القسم الرئيسي').trim().slice(0, 140) || 'القسم الرئيسي',
    questions: (Array.isArray(sec?.questions) ? sec.questions : []).slice(0, 80).map((q: any, qIdx: number) => {
      const cleanQuestionImg = q?.questionImageUrl ? validateSafeThumbnailUrl(q.questionImageUrl) || '' : '';
      const cleanModelImg = q?.modelAnswerImageUrl ? validateSafeThumbnailUrl(q.modelAnswerImageUrl) || '' : '';
      const cleanChoices = Array.isArray(q?.choices)
        ? q.choices.map((c: any) => String(c || '').trim().slice(0, 400)).filter(Boolean).slice(0, 8)
        : [];
      const cleanChoiceImages: Record<string, string> = {};
      if (q?.choiceImages && typeof q.choiceImages === 'object') {
        for (const [key, rawImg] of Object.entries(q.choiceImages).slice(0, 8)) {
          const valid = validateSafeThumbnailUrl(rawImg);
          if (valid) cleanChoiceImages[String(key)] = valid;
        }
      }
      return {
        id: String(q?.id || `q_${Date.now()}_${sIdx}_${qIdx}`),
        type: ['mcq', 'tf', 'fill', 'essay', 'matching'].includes(q?.type) ? q.type : 'mcq',
        prompt: String(q?.prompt || '').trim().slice(0, 2000),
        questionImageUrl: cleanQuestionImg,
        choices: cleanChoices,
        choiceImages: Object.keys(cleanChoiceImages).length > 0 ? cleanChoiceImages : undefined,
        correctAnswer: String(q?.correctAnswer || '').trim().slice(0, 1500),
        modelAnswerImageUrl: cleanModelImg,
        points: Math.max(1, Math.min(200, Math.trunc(Number(q?.points) || 2))),
        ...(q?.syllabusUnit ? { syllabusUnit: String(q.syllabusUnit).trim().slice(0, 140) } : {}),
        ...(q?.difficulty ? { difficulty: String(q.difficulty).trim().slice(0, 60) } : {}),
        ...(q?.explanation ? { explanation: String(q.explanation).trim().slice(0, 1000) } : {}),
      };
    }),
  }));
}

router.post('/exams', requireStaff, (req: AuthenticatedRequest, res) => {
  const { title, subject, stage, category, durationMinutes, sections, randomizeQuestions, randomizeChoices, showCorrectAnswers } = req.body || {};
  const cleanSections = sanitizeExamSections(sections);
  const totalQ = cleanSections.reduce((acc, s) => acc + s.questions.length, 0);
  if (!title || totalQ === 0) {
    res.status(400).json({ error: 'عنوان الامتحان وإضافة سؤال واحد على الأقل مطلوبة.' });
    return;
  }
  const db = getDB();
  const now = new Date().toISOString();
  const exam = {
    id: `exam_${Date.now()}`,
    title: String(title).trim().slice(0, 180),
    subject: String(subject || 'عام').trim().slice(0, 80),
    stage: String(stage || 'الثانية باكالوريا').trim().slice(0, 80),
    category: String(category || 'اختبار تدريبي').trim().slice(0, 64),
    durationMinutes: Math.max(1, Math.min(360, Number(durationMinutes) || 20)),
    randomizeQuestions: Boolean(randomizeQuestions),
    randomizeChoices: Boolean(randomizeChoices),
    showCorrectAnswers: showCorrectAnswers !== false,
    visibility: 'public',
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    sections: cleanSections,
    createdAt: now,
    updatedAt: now,
  };
  db.exams.unshift(exam);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إنشاء امتحان جديد',
    targetType: 'exam',
    targetId: exam.id,
    details: exam.title,
  });
  saveDB(db);
  res.status(201).json({ exam });
});

router.patch('/exams/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const exam = db.exams.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'الامتحان غير موجود.' });
    return;
  }
  const { title, subject, stage, category, durationMinutes, sections, randomizeQuestions, randomizeChoices, showCorrectAnswers } = req.body || {};
  if (typeof title === 'string' && title.trim().length >= 2) exam.title = title.trim().slice(0, 180);
  if (typeof subject === 'string' && subject.trim()) exam.subject = subject.trim().slice(0, 80);
  if (typeof stage === 'string' && stage.trim()) exam.stage = stage.trim().slice(0, 80);
  if (typeof category === 'string' && category.trim()) exam.category = category.trim().slice(0, 64);
  if (durationMinutes !== undefined) exam.durationMinutes = Math.max(1, Math.min(360, Number(durationMinutes) || 20));
  if (typeof randomizeQuestions === 'boolean') exam.randomizeQuestions = randomizeQuestions;
  if (typeof randomizeChoices === 'boolean') exam.randomizeChoices = randomizeChoices;
  if (typeof showCorrectAnswers === 'boolean') exam.showCorrectAnswers = showCorrectAnswers;
  if (Array.isArray(sections)) {
    const cleanSections = sanitizeExamSections(sections);
    const totalQ = cleanSections.reduce((acc, s) => acc + s.questions.length, 0);
    if (totalQ === 0) {
      res.status(400).json({ error: 'يجب أن يحتوي الامتحان على سؤال واحد على الأقل.' });
      return;
    }
    exam.sections = cleanSections;
  }
  exam.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تعديل امتحان',
    targetType: 'exam',
    targetId: exam.id,
    details: exam.title,
  });
  saveDB(db);
  res.json({ exam });
});

router.delete('/exams/:id', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const idx = db.exams.findIndex((e) => e.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الامتحان غير موجود.' });
    return;
  }
  const [removed] = db.exams.splice(idx, 1);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'حذف امتحان',
    targetType: 'exam',
    targetId: removed.id,
    details: removed.title,
  });
  saveDB(db);
  res.json({ deleted: true, id: removed.id });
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

// Submit exam & auto-grade objective questions + support answer images & manual essay queue
router.post('/exams/:id/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const exam = db.exams.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'الامتحان غير موجود.' });
    return;
  }
  if (exam.visibility === 'private' && !isStaffModerator(req.user) && exam.authorUid !== req.user!.uid) {
    res.status(403).json({ error: 'هذا الامتحان خاص ولا تملك صلاحية الدخول إليه.' });
    return;
  }
  const rawAnswers = req.body?.answers;
  const answers: Record<string, string> =
    rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers) ? rawAnswers : {};
  const rawAnswerImages = req.body?.answerImages;
  const answerImages: Record<string, string> = {};
  if (rawAnswerImages && typeof rawAnswerImages === 'object' && !Array.isArray(rawAnswerImages)) {
    for (const [qid, rawImg] of Object.entries(rawAnswerImages).slice(0, 50)) {
      if (!qid || qid.length > 80 || qid === '__proto__' || qid === 'constructor' || qid === 'prototype') continue;
      if (!rawImg || typeof rawImg !== 'string') continue;
      const valid = validateSafeThumbnailUrl(rawImg);
      if (valid) answerImages[qid] = valid;
    }
  }

  let autoScore = 0;
  let maxScore = 0;
  let hasEssay = false;
  const breakdown: any[] = [];

  for (const sec of exam.sections || []) {
    for (const q of sec.questions || []) {
      const qPts = Number(q.points) || 1;
      maxScore += qPts;
      const userAns = String(answers[q.id] || '').trim();
      const userImageAns = answerImages[q.id] || '';
      if (q.type === 'essay') {
        hasEssay = true;
        breakdown.push({
          questionId: q.id,
          prompt: q.prompt,
          questionImageUrl: q.questionImageUrl || '',
          type: q.type,
          userAns,
          userImageAns,
          correctAnswer: q.correctAnswer || '',
          modelAnswerImageUrl: q.modelAnswerImageUrl || '',
          earned: 0,
          max: qPts,
          pendingManual: true,
          teacherFeedback: '',
        });
      } else {
        const isCorrect = userAns.toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase();
        const earned = isCorrect ? qPts : 0;
        autoScore += earned;
        breakdown.push({
          questionId: q.id,
          prompt: q.prompt,
          questionImageUrl: q.questionImageUrl || '',
          type: q.type,
          userAns,
          userImageAns,
          correctAnswer: exam.showCorrectAnswers ? q.correctAnswer : 'مخفي',
          modelAnswerImageUrl: exam.showCorrectAnswers ? q.modelAnswerImageUrl || '' : '',
          ...(q.syllabusUnit ? { syllabusUnit: q.syllabusUnit } : {}),
          ...(q.difficulty ? { difficulty: q.difficulty } : {}),
          ...(exam.showCorrectAnswers && q.explanation ? { explanation: q.explanation } : {}),
          earned,
          max: qPts,
          isCorrect,
        });
      }
    }
  }

  const awardedPoints = autoScore * 2;
  const attempt = {
    id: `att_${Date.now()}`,
    examId: exam.id,
    examTitle: exam.title,
    subject: exam.subject,
    userId: req.user!.uid,
    userName: req.user!.displayName,
    userAiId: req.user!.aiId,
    answers,
    answerImages,
    breakdown,
    score: autoScore,
    maxScore,
    gradedPointsAwarded: awardedPoints,
    status: hasEssay ? 'pending_grading' : 'graded',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  db.examAttempts.unshift(attempt);
  const u = db.users[req.user!.uid];
  if (u) {
    u.points += awardedPoints;
    u.level = Math.max(1, Math.floor(u.points / 150) + 1);
  }

  if (!hasEssay && maxScore > 0 && autoScore / maxScore >= 0.8 && u) {
    db.certificates.unshift({
      id: `cert_${Date.now()}`,
      examId: exam.id,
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

// Manual Essay Grading by authorized teacher/moderator/owner
router.post('/exams/attempts/:attemptId/grade', requireStaff, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const attempt = db.examAttempts.find((a) => a.id === req.params.attemptId);
  if (!attempt) {
    res.status(404).json({ error: 'محاولة الامتحان غير موجودة.' });
    return;
  }
  const questionScores: Record<string, { score?: number | string; feedback?: string }> =
    req.body?.questionScores && typeof req.body.questionScores === 'object' ? req.body.questionScores : {};
  const generalNote = String(req.body?.generalNote || '').trim().slice(0, 1000);

  let newTotal = 0;
  attempt.breakdown = (Array.isArray(attempt.breakdown) ? attempt.breakdown : []).map((item: any) => {
    const qEntry = questionScores[item.questionId];
    if (item.type === 'essay' || item.pendingManual || qEntry) {
      const maxPts = Math.max(1, Number(item.max) || 1);
      const rawEarned = qEntry?.score !== undefined ? Number(qEntry.score) : Number(item.earned) || 0;
      const earned = Math.min(maxPts, Math.max(0, Number.isFinite(rawEarned) ? rawEarned : 0));
      const feedback =
        qEntry?.feedback !== undefined
          ? String(qEntry.feedback).trim().slice(0, 600)
          : String(item.teacherFeedback || '');
      newTotal += earned;
      return {
        ...item,
        earned,
        pendingManual: false,
        teacherFeedback: feedback,
        isCorrect: earned >= maxPts * 0.5,
      };
    }
    newTotal += Number(item.earned) || 0;
    return item;
  });

  attempt.score = Math.min(Number(attempt.maxScore) || newTotal, Math.max(0, newTotal));
  attempt.status = 'graded';
  attempt.gradedBy = req.user!.displayName;
  attempt.generalNote = generalNote;
  attempt.updatedAt = new Date().toISOString();

  const targetAwarded = attempt.score * 2;
  const previousAwarded = Number(attempt.gradedPointsAwarded || 0);
  const deltaPoints = Math.max(0, targetAwarded - previousAwarded);
  attempt.gradedPointsAwarded = Math.max(previousAwarded, targetAwarded);

  const student = db.users[attempt.userId];
  if (student && deltaPoints > 0) {
    student.points += deltaPoints;
    student.level = Math.max(1, Math.floor(student.points / 150) + 1);
  }

  let issuedCertificate = false;
  if (student && attempt.maxScore > 0 && attempt.score / attempt.maxScore >= 0.8) {
    const hasCert = db.certificates.some(
      (c) => c.userId === student.uid && (c.examId === attempt.examId || c.title === `شهادة تفوق في ${attempt.examTitle}`)
    );
    if (!hasCert) {
      db.certificates.unshift({
        id: `cert_${Date.now()}`,
        examId: attempt.examId,
        userId: student.uid,
        userName: student.displayName,
        userAiId: student.aiId,
        title: `شهادة تفوق في ${attempt.examTitle}`,
        scoreText: `${attempt.score} / ${attempt.maxScore}`,
        issuedAt: new Date().toISOString(),
      });
      issuedCertificate = true;
    }
  }

  db.notifications.unshift({
    id: `notif_${Date.now()}`,
    recipientUid: attempt.userId,
    title: `تم تصحيح امتحان: ${attempt.examTitle}`,
    body: `الدرجة النهائية: ${attempt.score} / ${attempt.maxScore}${generalNote ? ` — ${generalNote}` : ''}`,
    category: 'exam',
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'تصحيح امتحان مقالي يدوياً',
    targetType: 'exam_attempt',
    targetId: attempt.id,
    details: `${attempt.examTitle} — ${attempt.score}/${attempt.maxScore}`,
  });

  saveDB(db);
  res.json({ attempt, issuedCertificate });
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

router.post('/games/score', requireAuth, gamesScoreLimiter, (req: AuthenticatedRequest, res) => {
  const { gameType, scoreEarned, won } = req.body || {};
  const pts = Math.min(200, Math.max(0, Math.trunc(Number(scoreEarned) || 10)));
  const db = getDB();
  const u = db.users[req.user!.uid];
  if (!u) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }
  u.points += pts;
  u.level = Math.max(1, Math.floor(u.points / 150) + 1);
  if (won && !u.badges.includes('بطل المسابقات')) {
    u.badges.push('بطل المسابقات');
  }
  const match = {
    id: `match_${Date.now()}`,
    gameType: String(gameType || 'general').slice(0, 64),
    playerUid: u.uid,
    playerName: u.displayName,
    playerAiId: u.aiId,
    scoreEarned: pts,
    won: Boolean(won),
    createdAt: new Date().toISOString(),
  };
  db.gameMatches.unshift(match);
  if (db.gameMatches.length > 500) db.gameMatches = db.gameMatches.slice(0, 500);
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
  if (t.status !== 'open') {
    res.status(400).json({ error: 'هذه البطولة مغلقة حالياً ولا تقبل مشاركين جدد.' });
    return;
  }
  const name = req.user!.displayName;
  if (!t.participants.includes(name)) {
    if (t.participants.length >= 200) {
      res.status(400).json({ error: 'اكتمل العدد الأقصى للمشاركين في هذه البطولة.' });
      return;
    }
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

router.post('/community/posts', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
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
  if (db.posts.length > 500) db.posts = db.posts.slice(0, 500);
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

router.post('/community/posts/:id/like', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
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

router.post('/community/posts/:id/comment', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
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
  if (post.comments.length >= 200) {
    res.status(400).json({ error: 'بلغ المنشور الحد الأقصى للتعليقات.' });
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

router.post('/community/friends/request', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const targetUid = String(req.body?.targetUid || '').trim();
  const action = req.body?.action;
  if (!targetUid || targetUid === req.user!.uid) {
    res.status(400).json({ error: 'معرّف المستخدم غير صالح.' });
    return;
  }
  const db = getDB();
  if (!db.users[targetUid]) {
    res.status(404).json({ error: 'المستخدم المطلوب غير موجود.' });
    return;
  }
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
    if (existing.toUid !== req.user!.uid) {
      res.status(403).json({ error: 'فقط مستلم الطلب يمكنه قبوله.' });
      return;
    }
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

router.post('/community/conversations', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const { name, type, subject } = req.body || {};
  const cleanName = String(name || '').trim().slice(0, 120);
  if (!cleanName) {
    res.status(400).json({ error: 'اسم المحادثة أو القناة مطلوب.' });
    return;
  }
  const convType = ['public', 'group', 'channel'].includes(type) ? type : 'group';
  if (convType === 'channel' && !isStaffModerator(req.user)) {
    res.status(403).json({ error: 'إنشاء القنوات الإعلانية يتطلب صلاحية المالك أو مشرف.' });
    return;
  }
  const db = getDB();
  const conv = {
    id: `conv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    type: convType,
    name: cleanName,
    subject: String(subject || 'عام').trim().slice(0, 80),
    participants: [req.user!.uid],
    createdBy: req.user!.uid,
    createdAt: new Date().toISOString(),
  };
  db.conversations.push(conv);
  db.messages[conv.id] = [];
  saveDB(db);
  res.status(201).json({ conversation: conv });
});

router.get('/community/rooms/:roomId/messages', requireAuth, (req: AuthenticatedRequest, res) => {
  const { roomId } = req.params;
  if (!isSafeRoomId(roomId)) {
    res.status(400).json({ error: 'معرّف الغرفة غير صالح.' });
    return;
  }
  const db = getDB();
  let room = db.conversations.find((c) => c.id === roomId);
  if (!room) {
    res.status(404).json({ error: 'غرفة المحادثة غير موجودة.' });
    return;
  }
  const messages = Array.isArray(db.messages[room.id]) ? db.messages[room.id].slice(-100) : [];
  res.json({ room, messages });
});

router.post('/community/rooms/:roomId/messages', requireAuth, communityWriteLimiter, (req: AuthenticatedRequest, res) => {
  const { roomId } = req.params;
  if (!isSafeRoomId(roomId)) {
    res.status(400).json({ error: 'معرّف الغرفة غير صالح.' });
    return;
  }
  const { text, attachmentFileId, attachmentTitle, imageUrl, roomName } = req.body || {};
  const db = getDB();
  let room = db.conversations.find((c) => c.id === roomId);
  if (!room) {
    if (roomId.startsWith('conv_')) {
      room = {
        id: roomId,
        type: 'group',
        name: String(roomName || 'غرفة مذاكرة طلابية').trim().slice(0, 100),
        subject: 'الثانية باكالوريا',
        participants: [req.user!.uid],
        createdBy: req.user!.uid,
        createdAt: new Date().toISOString(),
      };
      db.conversations.push(room);
      db.messages[room.id] = db.messages[room.id] || [];
    } else {
      res.status(404).json({ error: 'غرفة المحادثة غير موجودة.' });
      return;
    }
  }
  const isStaff = isStaffModerator(req.user);
  if (room.type === 'channel' && !isStaff) {
    res.status(403).json({ error: 'النشر في القنوات الرسمية مخصص للمالك والمشرفين فقط.' });
    return;
  }
  if (room.isLocked && !isStaff) {
    res.status(403).json({ error: 'هذه الغرفة مقفلة مؤقتاً من قِبل الإدارة.' });
    return;
  }

  const cleanText = typeof text === 'string' ? text.trim().slice(0, 2000) : '';
  let safeImageUrl = '';
  if (typeof imageUrl === 'string' && imageUrl.trim()) {
    const checked = validateSafeThumbnailUrl(imageUrl.trim());
    if (!checked) {
      res.status(400).json({ error: 'رابط أو صيغة الصورة المرفقة غير صالحة.' });
      return;
    }
    safeImageUrl = checked;
  }

  let resolvedAttachmentId: string | null = null;
  let resolvedAttachmentTitle: string | null = null;
  if (typeof attachmentFileId === 'string' && attachmentFileId.trim()) {
    const fileRecord = db.files.find((f) => f.id === attachmentFileId.trim());
    if (fileRecord && (fileRecord.visibility === 'public' || fileRecord.ownerUid === req.user!.uid || isStaff)) {
      resolvedAttachmentId = fileRecord.id;
      resolvedAttachmentTitle = String(attachmentTitle || fileRecord.title || 'ملف مرفق').slice(0, 140);
    }
  }

  if (!cleanText && !safeImageUrl && !resolvedAttachmentId) {
    res.status(400).json({ error: 'يرجى كتابة رسالة أو إرفاق صورة أو ملف قبل الإرسال.' });
    return;
  }

  const msg = {
    id: `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    senderUid: req.user!.uid,
    senderName: req.user!.displayName,
    senderAiId: req.user!.aiId,
    senderTier: req.user!.tier ?? 0,
    senderRoleName: req.user!.roleName || 'طالب / عضو',
    text: cleanText,
    imageUrl: safeImageUrl || null,
    attachmentFileId: resolvedAttachmentId,
    attachmentTitle: resolvedAttachmentTitle,
    createdAt: new Date().toISOString(),
  };

  if (!Array.isArray(db.messages[roomId])) {
    db.messages[roomId] = [];
  }
  db.messages[roomId].push(msg);
  if (db.messages[roomId].length > 300) {
    db.messages[roomId] = db.messages[roomId].slice(-300);
  }
  saveDB(db);
  res.status(201).json({ message: msg, messages: db.messages[roomId].slice(-100) });
});

router.delete('/community/rooms/:roomId/messages/:msgId', requireAuth, (req: AuthenticatedRequest, res) => {
  const { roomId, msgId } = req.params;
  if (!isSafeRoomId(roomId)) {
    res.status(400).json({ error: 'معرّف الغرفة غير صالح.' });
    return;
  }
  const db = getDB();
  const list = Array.isArray(db.messages[roomId]) ? db.messages[roomId] : [];
  const target = list.find((m: any) => m.id === msgId);
  if (!target) {
    res.status(404).json({ error: 'الرسالة غير موجودة.' });
    return;
  }
  if (target.senderUid !== req.user!.uid && !isStaffModerator(req.user)) {
    res.status(403).json({ error: 'يمكن لصاحب الرسالة أو المشرفين فقط حذفها.' });
    return;
  }
  db.messages[roomId] = list.filter((m: any) => m.id !== msgId);
  saveDB(db);
  res.json({ deleted: true, messages: db.messages[roomId].slice(-100) });
});

router.patch('/community/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const notif = db.notifications.find((n) => n.id === req.params.id && n.recipientUid === req.user!.uid);
  if (notif) {
    notif.isRead = true;
    saveDB(db);
  }
  res.json({ ok: true, notification: notif || null });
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
      const rawDataUrl = typeof a.dataUrl === 'string' && a.dataUrl.length <= 2_000_000 ? a.dataUrl : '';
      const validDataUrl =
        (rawDataUrl && validateSafeThumbnailUrl(rawDataUrl)) ||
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
      const rawDataUrl = typeof a.dataUrl === 'string' && a.dataUrl.length <= 2_000_000 ? a.dataUrl : '';
      const validDataUrl =
        (rawDataUrl && validateSafeThumbnailUrl(rawDataUrl)) ||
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
    db.notifications.unshift({
      id: `notif_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      recipientUid: resolvedUid,
      title: 'رد جديد من الدعم الفني',
      body: (cleanText || 'تم إرسال رد جديد على محادثتك مع فريق الدعم').slice(0, 240),
      category: 'support',
      priority: 'important',
      linkSection: 'support',
      senderName: req.user!.displayName,
      isRead: false,
      createdAt: now,
    });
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
  // Ensure any active student/teacher referenced in support threads, submissions, exam attempts, or posts appears even after cold starts
  const nowIso = new Date().toISOString();
  const ensureRecoveredUser = (uid?: string, name?: string, aiId?: string, bacTrack?: string, tierHint?: number, createdAt?: string) => {
    const cleanUid = String(uid || '').trim();
    if (!cleanUid || cleanUid === 'system' || db.users[cleanUid]) return;
    const cleanAi = String(aiId || generateAiId()).toUpperCase();
    const cleanName = repairArabicMojibake(String(name || 'عضو المنارة'), '').trim().slice(0, 80) || 'عضو المنارة';
    const created: ServerUser = {
      uid: cleanUid,
      email: `${cleanAi.toLowerCase()}@synced.almanara.local`,
      aiId: cleanAi,
      username: generateUniqueUsername(cleanName, db),
      displayName: cleanName,
      bacTrack: bacTrack || 'الثانية باكالوريا',
      avatarUrl: '',
      coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
      bio: 'عضو نشط في منصة المنارة الشاملة',
      tier: typeof tierHint === 'number' && tierHint >= 2 && tierHint <= 10 ? tierHint : 0,
      isTeacher: false,
      roleName: 'طالب / عضو',
      isVerified: false,
      isSuspended: false,
      points: 50,
      level: 1,
      studyMinutes: 0,
      quranHifzCount: 0,
      privacyLevel: 'public',
      badges: ['عضو المنارة'],
      ownedRewards: [],
      storageUsedBytes: 0,
      storageQuotaBytes: 50 * 1024 * 1024,
      wirdReminderTime: '06:00',
      createdAt: createdAt || nowIso,
      updatedAt: nowIso,
    };
    applyPendingRoleAssignment(created, db);
    db.users[cleanUid] = created;
    db.aiIdToUid[cleanAi] = cleanUid;
  };
  for (const t of Object.values(db.supportThreads || {})) {
    ensureRecoveredUser(t.uid, t.userName, t.userAiId, t.bacTrack, 0, t.createdAt);
  }
  for (const p of db.posts || []) {
    ensureRecoveredUser(p.authorUid, p.authorName, p.authorAiId, undefined, p.authorTier, p.createdAt);
  }
  for (const att of db.examAttempts || []) {
    ensureRecoveredUser(att.userId, att.userName, att.userAiId, undefined, 0, att.createdAt);
  }
  for (const sub of db.submissions || []) {
    ensureRecoveredUser(sub.studentUid, sub.studentName, sub.studentAiId, undefined, 0, sub.createdAt);
  }
  const usersList = Object.values(db.users);
  const today = new Date().toISOString().slice(0, 10);
  const todayAiMap = db.aiUsageDaily[today] || {};
  const todayAiCalls = Object.values(todayAiMap).reduce((acc, v) => acc + v, 0);
  const supportThreadsList = Object.values(db.supportThreads || {});
  const openSupportCount = supportThreadsList.filter((t) => t.status === 'open').length;
  const resolvedSupportCount = supportThreadsList.filter((t) => t.status === 'resolved').length;
  const arabicMonths = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const nowDate = new Date();
  const monthlySeries = Array.from({ length: 5 }, (_, idx) => {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - (4 - idx), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const usersCount = usersList.filter((u) => String(u.createdAt || '').startsWith(key)).length;
    const coursesAdded = db.courses.filter((c) => String(c.createdAt || '').startsWith(key)).length;
    const attemptsCount = db.examAttempts.filter((a) => String(a.createdAt || '').startsWith(key)).length;
    return {
      monthKey: key,
      label: arabicMonths[d.getMonth()],
      usersCount,
      coursesAdded,
      attemptsCount,
      activityTotal: usersCount + coursesAdded + attemptsCount,
    };
  });

  const coursePerformance = db.courses.slice(0, 6).map((c) => ({
    id: c.id,
    title: c.title,
    subject: c.subject || c.stage || 'عام',
    enrolledCount: Array.isArray(c.enrolledUids) ? c.enrolledUids.length : 0,
    lessonsCount: (c.units || []).reduce((acc: number, u: any) => acc + (u.lessons?.length || 0), 0),
    ratingAvg: Number(c.ratingAvg || 5),
  }));

  const callerIsOwner = resolveCallerOwner(req);
  const recentUsers = [...usersList]
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 6)
    .map((u) => sanitizeUserForClient(u, callerIsOwner));

  res.json({
    metrics: {
      totalUsers: usersList.length,
      activeUsers: usersList.filter((u) => !u.isSuspended).length,
      teachersCount: usersList.filter((u) => u.isTeacher).length,
      moderatorsCount: usersList.filter((u) => u.tier >= 1 && u.tier <= 10).length,
      coursesCount: db.courses.length,
      assignmentsCount: db.assignments.length,
      certificatesCount: db.certificates.length,
      filesCount: db.files.length,
      totalStorageBytes: usersList.reduce((acc, u) => acc + (u.storageUsedBytes || 0), 0),
      examsCount: db.exams.length,
      gamesMatchesCount: db.gameMatches.length,
      todayAiCalls,
      openSupportCount,
      resolvedSupportCount,
      supportThreadsCount: supportThreadsList.length,
      monthlySeries,
      coursePerformance,
      recentUsers,
    },
    users: usersList.map((u) => sanitizeUserForClient(u, callerIsOwner)),
    roles: Object.values(db.roles).sort((a, b) => a.tier - b.tier),
    pendingRoleAssignments: callerIsOwner ? db.pendingRoleAssignments || {} : {},
    reports: db.reports,
    suggestions: db.suggestions,
    banners: Array.isArray(db.banners) ? db.banners : [],
    auditLogs: req.permissions?.canViewAuditLogs || callerIsOwner ? db.auditLogs.slice(0, 100) : [],
    ownerPinConfigured: isOwnerSecondaryPinConfigured(),
  });
});

// Re-hydrate cold serverless instances from Firestore / authorized client snapshots
router.post('/admin/bootstrap-sync', requireStaff, (req: AuthenticatedRequest, res) => {
  const callerIsOwner = resolveCallerOwner(req);
  const canSyncEdu = callerIsOwner || Boolean(req.permissions?.canManageCourses);
  const canSyncFiles = callerIsOwner || Boolean(req.permissions?.canEditFiles || req.permissions?.canManageCourses);
  const canSyncExams = callerIsOwner || Boolean(req.permissions?.canManageExams || req.permissions?.canManageCourses);
  const {
    subjects,
    courses,
    exams,
    examAttempts,
    files,
    folders,
    assignments,
    submissions,
    posts,
    supportThreads,
    users,
    roles,
    roleGrants,
    platformConfig,
  } = req.body || {};
  const db = getDB();
  let updated = false;

  if (canSyncEdu && Array.isArray(subjects)) {
    db.subjects = Array.isArray(db.subjects) ? db.subjects : [];
    const existingIds = new Set(db.subjects.map((s: any) => s.id));
    const existingNames = new Set(db.subjects.map((s: any) => String(s.name || '').trim().toLowerCase()));
    for (const s of subjects.slice(0, 120)) {
      if (!s || typeof s !== 'object' || !s.name) continue;
      const cleanName = String(s.name).trim().slice(0, 80);
      if (existingIds.has(s.id) || existingNames.has(cleanName.toLowerCase())) continue;
      const safeCover = s.coverImageUrl ? validateSafeThumbnailUrl(s.coverImageUrl) || '' : '';
      const entry = {
        id: String(s.id || `sub_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`).slice(0, 120),
        name: cleanName,
        stage: String(s.stage || 'الثانية باكالوريا').slice(0, 64),
        grade: String(s.grade || 'الثانية باكالوريا').slice(0, 64),
        bacTrack: String(s.bacTrack || 'جميع المسالك').slice(0, 64),
        description: String(s.description || '').slice(0, 400),
        accentColor: String(s.accentColor || '#2563EB').slice(0, 24),
        coverImageUrl: safeCover,
        authorUid: String(s.authorUid || req.user!.uid).slice(0, 128),
        authorName: String(s.authorName || req.user!.displayName).slice(0, 80),
        createdAt: String(s.createdAt || new Date().toISOString()),
      };
      db.subjects.push(entry);
      existingIds.add(entry.id);
      existingNames.add(cleanName.toLowerCase());
      updated = true;
    }
  }

  if (canSyncEdu && Array.isArray(courses)) {
    const mapById = new Map<string, any>(db.courses.map((c: any) => [c.id, c]));
    for (const c of courses.slice(0, 100)) {
      if (!c || typeof c !== 'object' || !c.id || !c.title) continue;
      const existing = mapById.get(c.id);
      const incomingTime = new Date(c.updatedAt || c.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      const countLessonTotal = (courseObj: any) =>
        (Array.isArray(courseObj?.units) ? courseObj.units : []).reduce(
          (acc: number, u: any) =>
            acc +
            (Array.isArray(u?.lessons)
              ? u.lessons.filter((l: any) => !String(l?.id || '').startsWith('lesson_rev_')).length
              : 0),
          0
        );
      if (!existing || incomingTime >= existingTime || countLessonTotal(c) > countLessonTotal(existing)) {
        const incomingThumb = c.thumbnailUrl ? validateSafeThumbnailUrl(c.thumbnailUrl) || '' : '';
        const resolvedCourseThumb = incomingThumb || (existing?.thumbnailUrl ? String(existing.thumbnailUrl) : '');
        const resolvedDescription = String(c.description || '').trim()
          ? String(c.description || '').slice(0, 1200)
          : String(existing?.description || '').slice(0, 1200);
        const existingLessonMap = new Map<string, any>();
        for (const eu of Array.isArray(existing?.units) ? existing.units : []) {
          for (const el of Array.isArray(eu?.lessons) ? eu.lessons : []) {
            if (el?.id) existingLessonMap.set(String(el.id), el);
          }
        }
        const stripLegacyUnits = (rawUnits: any[]): any[] => {
          const arr = Array.isArray(rawUnits) ? rawUnits : [];
          const hasCleanBac2 = arr.some((u: any) => String(u?.id || '').startsWith('unit_bac2_'));
          return arr
            .filter((u: any) => !(hasCleanBac2 && String(u?.id || '').startsWith('unit_reviews_')))
            .map((u: any) => ({
              ...u,
              lessons: (Array.isArray(u?.lessons) ? u.lessons : []).filter(
                (l: any) => !String(l?.id || '').startsWith('lesson_rev_')
              ),
            }))
            .filter((u: any) => !(String(u?.id || '').startsWith('unit_reviews_') && u.lessons.length === 0));
        };
        const existingCleanUnits = stripLegacyUnits(Array.isArray(existing?.units) ? existing.units : []);
        const incomingCleanUnits = stripLegacyUnits(Array.isArray(c.units) ? c.units : []);
        const existingHasBac2 = existingCleanUnits.some((u: any) => String(u?.id || '').startsWith('unit_bac2_'));
        const cleanUnits = incomingCleanUnits.slice(0, 50).map((u: any) => ({
          id: String(u?.id || `unit_${Date.now()}`),
          title: String(u?.title || 'وحدة دراسية').slice(0, 120),
          lessons: (Array.isArray(u?.lessons) ? u.lessons : []).slice(0, 60).map((l: any) => {
            const prevLesson = existingLessonMap.get(String(l?.id || ''));
            const incomingLessonThumb = l?.thumbnailUrl ? validateSafeThumbnailUrl(l.thumbnailUrl) || '' : '';
            const incomingImages = Array.isArray(l?.images)
              ? l.images.map((img: unknown) => validateSafeThumbnailUrl(img)).filter(Boolean)
              : [];
            const incomingAtts = Array.isArray(l?.attachments) ? l.attachments.slice(0, 20) : [];
            const prevAtts = Array.isArray(prevLesson?.attachments) ? prevLesson.attachments : [];
            return {
              ...l,
              id: String(l?.id || `lesson_${Date.now()}`),
              title: String(l?.title || 'درس').slice(0, 140),
              videoUrl: l?.videoUrl ? validateSafeExternalUrl(l.videoUrl, true) || '' : '',
              thumbnailUrl: incomingLessonThumb || (prevLesson?.thumbnailUrl ? String(prevLesson.thumbnailUrl) : ''),
              images: incomingImages.length > 0 ? incomingImages : (Array.isArray(prevLesson?.images) ? prevLesson.images : []),
              attachments: incomingAtts.length > 0 ? incomingAtts : prevAtts,
              isFreePreview: Boolean(l?.isFreePreview ?? prevLesson?.isFreePreview),
              durationMin: Math.max(1, Number(l?.durationMin) || 15),
            };
          }),
        }));
        const mergedUnitMap = new Map<string, any>();
        for (const eu of existingCleanUnits) {
          const uid = String(eu?.id || '');
          if (uid) mergedUnitMap.set(uid, { ...eu, lessons: Array.isArray(eu?.lessons) ? [...eu.lessons] : [] });
        }
        const finalUnits: any[] = [];
        const seenFinalUnits = new Set<string>();
        for (const cu of cleanUnits) {
          const uid = String(cu?.id || '');
          if (existingHasBac2 && uid.startsWith('unit_reviews_')) continue;
          if (uid) seenFinalUnits.add(uid);
          const prevUnit = uid ? mergedUnitMap.get(uid) : null;
          if (!prevUnit) {
            finalUnits.push(cu);
          } else {
            const incomingIds = new Set(cu.lessons.map((l: any) => String(l?.id || '')).filter(Boolean));
            const preservedLessons = prevUnit.lessons.filter((l: any) => {
              const lid = String(l?.id || '');
              return lid && !incomingIds.has(lid) && !lid.startsWith('lesson_rev_');
            });
            finalUnits.push({
              ...cu,
              lessons: [...cu.lessons, ...preservedLessons],
            });
          }
        }
        for (const [uid, prevUnit] of mergedUnitMap.entries()) {
          if (!seenFinalUnits.has(uid)) {
            finalUnits.push(prevUnit);
          }
        }
        const hydratedCourse = {
          id: String(c.id).slice(0, 128),
          title: String(c.title).trim().slice(0, 150),
          subject: String(c.subject || c.stage || 'عام').slice(0, 80),
          stage: String(c.stage || 'الثانية باكالوريا').slice(0, 80),
          grade: String(c.grade || c.bacTrack || 'الثانية باكالوريا').slice(0, 80),
          bacTrack: String(c.bacTrack || 'جميع المسالك').slice(0, 80),
          level: ['مبتدئ', 'متوسط', 'متقدم'].includes(c.level) ? c.level : 'متوسط',
          thumbnailUrl: resolvedCourseThumb,
          description: resolvedDescription,
          authorUid: String(c.authorUid || req.user!.uid).slice(0, 128),
          authorName: String(c.authorName || req.user!.displayName).slice(0, 80),
          visibility: c.visibility === 'private' ? 'private' : 'public',
          isPaid: typeof existing?.isPaid === 'boolean' ? existing.isPaid : Boolean(c.isPaid),
          price: typeof existing?.price === 'number' ? existing.price : Math.max(0, Number(c.price) || 0),
          originalPrice: typeof existing?.originalPrice === 'number' ? existing.originalPrice : Math.max(0, Number(c.originalPrice) || 0),
          accessDurationDays: typeof existing?.accessDurationDays === 'number' ? existing.accessDurationDays : Math.max(0, Math.trunc(Number(c.accessDurationDays) || 0)),
          currency: String(existing?.currency || c.currency || 'ج.م').slice(0, 16),
          paymentHint: String(existing?.paymentHint ?? c.paymentHint ?? '').slice(0, 300),
          enrolledUids: Array.isArray(c.enrolledUids) ? c.enrolledUids.slice(0, 200) : [req.user!.uid],
          ratingAvg: Number(c.ratingAvg || 5),
          ratingCount: Number(c.ratingCount || 0),
          units: finalUnits,
          ...(typeof existing?.orderIndex === 'number' && Number.isFinite(existing.orderIndex)
            ? { orderIndex: existing.orderIndex }
            : typeof c.orderIndex === 'number' && Number.isFinite(c.orderIndex) && c.orderIndex >= 0
              ? { orderIndex: Math.trunc(c.orderIndex) }
              : {}),
          createdAt: String(c.createdAt || existing?.createdAt || new Date().toISOString()),
          updatedAt: String(c.updatedAt || existing?.updatedAt || new Date().toISOString()),
        };
        if (existing) {
          const idx = db.courses.findIndex((item: any) => item.id === existing.id);
          if (idx >= 0) db.courses[idx] = hydratedCourse;
        } else {
          db.courses.unshift(hydratedCourse);
        }
        mapById.set(hydratedCourse.id, hydratedCourse);
        updated = true;
      }
    }
  }

  if (canSyncExams && Array.isArray(exams)) {
    const examMap = new Map<string, any>(db.exams.map((e: any) => [e.id, e]));
    for (const ex of exams.slice(0, 80)) {
      if (!ex || typeof ex !== 'object' || !ex.id || !ex.title) continue;
      const existing = examMap.get(ex.id);
      const incomingTime = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      if (!existing || incomingTime > existingTime) {
        const hydratedExam = {
          id: String(ex.id).slice(0, 128),
          title: String(ex.title).trim().slice(0, 180),
          subject: String(ex.subject || 'عام').slice(0, 80),
          stage: String(ex.stage || 'الثانية باكالوريا').slice(0, 80),
          category: String(ex.category || 'اختبار تدريبي').slice(0, 64),
          durationMinutes: Math.max(1, Math.min(360, Number(ex.durationMinutes) || 20)),
          randomizeQuestions: Boolean(ex.randomizeQuestions),
          randomizeChoices: Boolean(ex.randomizeChoices),
          showCorrectAnswers: ex.showCorrectAnswers !== false,
          visibility: 'public',
          authorUid: String(ex.authorUid || req.user!.uid).slice(0, 128),
          authorName: String(ex.authorName || req.user!.displayName).slice(0, 80),
          sections: sanitizeExamSections(ex.sections || []),
          createdAt: String(ex.createdAt || new Date().toISOString()),
          updatedAt: String(ex.updatedAt || ex.createdAt || new Date().toISOString()),
        };
        if (existing) {
          const idx = db.exams.findIndex((item: any) => item.id === existing.id);
          if (idx >= 0) db.exams[idx] = hydratedExam;
        } else {
          db.exams.unshift(hydratedExam);
        }
        examMap.set(hydratedExam.id, hydratedExam);
        updated = true;
      }
    }
  }

  if (canSyncExams && Array.isArray(examAttempts)) {
    const attMap = new Map<string, any>(db.examAttempts.map((a: any) => [a.id, a]));
    for (const att of examAttempts.slice(0, 120)) {
      if (!att || typeof att !== 'object' || !att.id || !att.examId) continue;
      const existing = attMap.get(att.id);
      const incomingTime = new Date(att.updatedAt || att.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      if (!existing || incomingTime > existingTime) {
        if (existing) {
          const idx = db.examAttempts.findIndex((item: any) => item.id === existing.id);
          if (idx >= 0) db.examAttempts[idx] = att;
        } else {
          db.examAttempts.unshift(att);
        }
        attMap.set(att.id, att);
        updated = true;
      }
    }
  }

  if (canSyncFiles && Array.isArray(folders)) {
    const folderIds = new Set((db.folders || []).map((f: any) => f.id));
    for (const fl of folders.slice(0, 60)) {
      if (!fl || typeof fl !== 'object' || !fl.id || !fl.name || folderIds.has(fl.id)) continue;
      db.folders.push({
        id: String(fl.id).slice(0, 128),
        name: String(fl.name).trim().slice(0, 80),
        ownerUid: String(fl.ownerUid || req.user!.uid).slice(0, 128),
        parentId: fl.parentId ? String(fl.parentId).slice(0, 128) : null,
        createdAt: String(fl.createdAt || new Date().toISOString()),
      });
      folderIds.add(fl.id);
      updated = true;
    }
  }

  if (canSyncFiles && Array.isArray(files)) {
    const fileMap = new Map<string, any>((db.files || []).map((f: any) => [f.id, f]));
    for (const f of files.slice(0, 150)) {
      if (!f || typeof f !== 'object' || !f.id || !f.title) continue;
      const existing = fileMap.get(f.id);
      const incomingTime = new Date(f.updatedAt || f.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      if (!existing || incomingTime > existingTime) {
        const safeThumb = f.thumbnailUrl ? validateSafeThumbnailUrl(f.thumbnailUrl) || '' : '';
        const rawUrl = String(f.downloadUrl || '');
        const safeDownloadUrl =
          rawUrl.startsWith('/api/') || rawUrl.startsWith('idb://')
            ? rawUrl.slice(0, 1500)
            : validateSafeExternalUrl(rawUrl, true) || `/api/files/${String(f.id).slice(0, 120)}/content`;
        const hydratedFile = {
          id: String(f.id).slice(0, 128),
          title: String(f.title).trim().slice(0, 180),
          fileName: String(f.fileName || f.title).slice(0, 200),
          storedName: String(f.storedName || `${f.id}.bin`).slice(0, 200),
          sourceType: f.sourceType === 'url' ? 'url' : 'upload',
          category: String(f.category || 'ملفات تعليمية').slice(0, 64),
          stage: String(f.stage || 'الثانية باكالوريا').slice(0, 64),
          bacTrack: String(f.bacTrack || 'جميع المسالك').slice(0, 64),
          folderId: String(f.folderId || 'folder_root').slice(0, 128),
          mimeType: String(f.mimeType || 'application/octet-stream').slice(0, 120),
          sizeBytes: Math.max(0, Math.min(52428800, Number(f.sizeBytes) || 0)),
          textPreview: String(f.textPreview || '').slice(0, 10000),
          thumbnailUrl: safeThumb,
          ownerUid: String(f.ownerUid || req.user!.uid).slice(0, 128),
          ownerName: String(f.ownerName || f.authorName || req.user!.displayName).slice(0, 80),
          ownerAiId: String(f.ownerAiId || req.user!.aiId).slice(0, 32),
          visibility: f.visibility === 'private' ? 'private' : 'public',
          favoritedBy: Array.isArray(f.favoritedBy) ? f.favoritedBy.slice(0, 500).map(String) : [],
          recentViewedBy: Array.isArray(f.recentViewedBy) ? f.recentViewedBy.slice(0, 100).map(String) : [],
          downloadsCount: Number(f.downloadsCount || 0),
          downloadUrl: safeDownloadUrl,
          createdAt: String(f.createdAt || new Date().toISOString()),
          updatedAt: String(f.updatedAt || f.createdAt || new Date().toISOString()),
        };
        if (existing) {
          const idx = db.files.findIndex((item: any) => item.id === existing.id);
          if (idx >= 0) db.files[idx] = { ...existing, ...hydratedFile };
        } else {
          db.files.unshift(hydratedFile);
        }
        fileMap.set(hydratedFile.id, hydratedFile);
        updated = true;
      }
    }
  }

  if (canSyncEdu && Array.isArray(assignments)) {
    const assignIds = new Set((db.assignments || []).map((a: any) => a.id));
    for (const a of assignments.slice(0, 100)) {
      if (!a || typeof a !== 'object' || !a.id || !a.title || assignIds.has(a.id)) continue;
      db.assignments.unshift({
        id: String(a.id).slice(0, 128),
        courseId: String(a.courseId || 'general').slice(0, 128),
        title: String(a.title).trim().slice(0, 150),
        description: String(a.description || '').slice(0, 2000),
        authorUid: String(a.authorUid || req.user!.uid).slice(0, 128),
        dueAt: String(a.dueAt || new Date(Date.now() + 7 * 86400000).toISOString()).slice(0, 64),
        maxScore: Math.max(1, Math.min(1000, Number(a.maxScore) || 20)),
        createdAt: String(a.createdAt || new Date().toISOString()),
      });
      assignIds.add(a.id);
      updated = true;
    }
  }

  if (canSyncEdu && Array.isArray(submissions)) {
    const subMap = new Map<string, any>((db.submissions || []).map((s: any) => [s.id, s]));
    for (const s of submissions.slice(0, 150)) {
      if (!s || typeof s !== 'object' || !s.id || !s.assignmentId) continue;
      const existing = subMap.get(s.id);
      const incomingTime = new Date(s.updatedAt || s.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      if (!existing || incomingTime > existingTime) {
        const hydratedSub = {
          id: String(s.id).slice(0, 128),
          assignmentId: String(s.assignmentId).slice(0, 128),
          studentUid: String(s.studentUid || '').slice(0, 128),
          studentName: String(s.studentName || 'طالب المنارة').slice(0, 80),
          studentAiId: String(s.studentAiId || 'MNR-USER').slice(0, 32),
          answerText: String(s.answerText || '').slice(0, 5000),
          fileId: s.fileId ? String(s.fileId).slice(0, 128) : null,
          status: s.status === 'graded' ? 'graded' : 'submitted',
          score: typeof s.score === 'number' ? s.score : null,
          feedback: String(s.feedback || '').slice(0, 1000),
          createdAt: String(s.createdAt || new Date().toISOString()),
          updatedAt: String(s.updatedAt || s.createdAt || new Date().toISOString()),
        };
        if (existing) {
          const idx = db.submissions.findIndex((item: any) => item.id === existing.id);
          if (idx >= 0) db.submissions[idx] = hydratedSub;
        } else {
          db.submissions.unshift(hydratedSub);
        }
        subMap.set(hydratedSub.id, hydratedSub);
        updated = true;
      }
    }
  }

  if (isStaffModerator(req.user) && Array.isArray(posts)) {
    const postMap = new Map<string, any>((db.posts || []).map((p: any) => [p.id, p]));
    for (const p of posts.slice(0, 80)) {
      if (!p || typeof p !== 'object' || !p.id || (!p.content && !p.imageUrl)) continue;
      const existing = postMap.get(p.id);
      const incomingTime = new Date(p.updatedAt || p.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      if (!existing || incomingTime > existingTime) {
        const safeImg = p.imageUrl ? validateSafeThumbnailUrl(p.imageUrl) || '' : '';
        const hydratedPost = {
          id: String(p.id).slice(0, 128),
          authorUid: String(p.authorUid || req.user!.uid).slice(0, 128),
          authorName: String(p.authorName || 'عضو المنارة').slice(0, 80),
          authorAiId: String(p.authorAiId || 'MNR-USER').slice(0, 32),
          authorTier: Number(p.authorTier || 0),
          authorRoleName: String(p.authorRoleName || 'طالب / عضو').slice(0, 80),
          category: String(p.category || 'نقاش عام').slice(0, 64),
          imageUrl: safeImg,
          isPinned: Boolean(p.isPinned),
          content: String(p.content || 'مشاركة').slice(0, 2000),
          likes: Array.isArray(p.likes) ? p.likes.slice(0, 500).map(String) : [],
          comments: Array.isArray(p.comments) ? p.comments.slice(0, 100) : [],
          createdAt: String(p.createdAt || new Date().toISOString()),
        };
        if (existing) {
          const idx = db.posts.findIndex((item: any) => item.id === existing.id);
          if (idx >= 0) db.posts[idx] = hydratedPost;
        } else {
          db.posts.unshift(hydratedPost);
        }
        postMap.set(hydratedPost.id, hydratedPost);
        updated = true;
      }
    }
  }

  if (isStaffModerator(req.user) && Array.isArray(supportThreads)) {
    db.supportThreads = db.supportThreads || {};
    for (const t of supportThreads.slice(0, 60)) {
      if (!t || typeof t !== 'object' || !t.uid) continue;
      const existing = db.supportThreads[t.uid];
      const incomingTime = new Date(t.updatedAt || t.createdAt || 0).getTime();
      const existingTime = existing ? new Date(existing.updatedAt || existing.createdAt || 0).getTime() : -1;
      if (!existing || incomingTime > existingTime) {
        const mergedMsgsMap = new Map<string, any>();
        for (const m of existing?.messages || []) {
          if (m?.id) mergedMsgsMap.set(m.id, m);
        }
        for (const m of Array.isArray(t.messages) ? t.messages : []) {
          if (m?.id) mergedMsgsMap.set(m.id, m);
        }
        const mergedMsgs = Array.from(mergedMsgsMap.values())
          .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
          .slice(-200);
        db.supportThreads[t.uid] = {
          uid: String(t.uid).slice(0, 128),
          userName: String(t.userName || 'طالب المنارة').slice(0, 80),
          userAiId: String(t.userAiId || 'MNR-USER').slice(0, 32),
          bacTrack: String(t.bacTrack || 'الثانية باكالوريا').slice(0, 80),
          topic: String(t.topic || 'استفسار ودعم مباشر').slice(0, 120),
          status: t.status === 'resolved' ? 'resolved' : 'open',
          unreadForStaff: Math.max(0, Number(t.unreadForStaff) || 0),
          unreadForUser: Math.max(0, Number(t.unreadForUser) || 0),
          createdAt: String(t.createdAt || new Date().toISOString()),
          updatedAt: String(t.updatedAt || new Date().toISOString()),
          messages: mergedMsgs,
        };
        updated = true;
      }
    }
  }

  if (callerIsOwner) {
    if (Array.isArray(roles)) {
      for (const r of roles.slice(0, 50)) {
        if (!r || typeof r !== 'object' || !r.id || !r.name) continue;
        if (r.id === 'tier_1_owner' || Number(r.tier) === 1) continue;
        if (!db.roles[r.id]) {
          db.roles[r.id] = {
            id: String(r.id).slice(0, 120),
            tier: Math.min(10, Math.max(2, Math.trunc(Number(r.tier) || 5))),
            name: String(r.name).slice(0, 80),
            description: String(r.description || '').slice(0, 200),
            isCustom: Boolean(r.isCustom),
            permissions: sanitizeRolePermissions(r.permissions),
            createdBy: String(r.createdBy || req.user!.uid),
            createdAt: String(r.createdAt || new Date().toISOString()),
          };
          updated = true;
        }
      }
    }

    if (Array.isArray(roleGrants)) {
      db.pendingRoleAssignments = db.pendingRoleAssignments || {};
      for (const g of roleGrants.slice(0, 200)) {
        if (!g || typeof g !== 'object') continue;
        const entry = {
          tier: Number(g.tier || 0) === 0 ? 0 : Math.min(10, Math.max(2, Math.trunc(Number(g.tier) || 4))),
          customRoleId: g.customRoleId ? String(g.customRoleId) : undefined,
          roleName: String(g.roleName || 'مشرف منصة').slice(0, 80),
          isTeacher: Boolean(g.isTeacher),
          isVerified: Boolean(g.isVerified ?? true),
          assignedBy: String(g.assignedBy || 'OWNER'),
          updatedAt: String(g.updatedAt || new Date().toISOString()),
        };
        if (g.email) db.pendingRoleAssignments[String(g.email).toLowerCase()] = entry;
        if (g.aiId) db.pendingRoleAssignments[String(g.aiId).toUpperCase()] = entry;
        updated = true;
      }
    }

    if (Array.isArray(users)) {
      for (const u of users.slice(0, 250)) {
        if (!u || typeof u !== 'object' || !u.uid) continue;
        const emailLower = String(u.email || '').trim().toLowerCase();
        const isPrimary = emailLower === 'alherbawy550@gmail.com';
        if (db.users[u.uid]) {
          const cur = db.users[u.uid];
          if (!isPrimary && Number(u.tier) >= 2 && Number(u.tier) <= 10 && cur.tier === 0) {
            cur.tier = Number(u.tier);
            cur.roleName = String(u.roleName || cur.roleName);
            cur.customRoleId = u.customRoleId || cur.customRoleId;
            cur.isTeacher = Boolean(u.isTeacher);
            cur.isVerified = Boolean(u.isVerified);
            updated = true;
          }
          if (emailLower && (!cur.email || cur.email.endsWith('@session.almanara.local'))) {
            cur.email = emailLower;
            updated = true;
          }
          continue;
        }
        const aiId = String(u.aiId || generateAiId()).toUpperCase();
        const created: ServerUser = {
          uid: String(u.uid).slice(0, 128),
          email: emailLower || `${aiId.toLowerCase()}@synced.almanara.local`,
          aiId,
          username: normalizeUsername(String(u.username || u.displayName || aiId)) || generateUniqueUsername(aiId, db),
          displayName: String(u.displayName || 'عضو المنارة').slice(0, 80),
          bacTrack: u.bacTrack ? String(u.bacTrack).slice(0, 64) : 'الثانية باكالوريا',
          avatarUrl: u.avatarUrl ? validateSafeThumbnailUrl(u.avatarUrl) || '' : '',
          coverUrl: u.coverUrl ? validateSafeThumbnailUrl(u.coverUrl) || '' : '',
          bio: String(u.bio || '').slice(0, 500),
          tier: isPrimary ? 1 : Math.min(10, Math.max(0, Math.trunc(Number(u.tier) || 0))),
          isTeacher: Boolean(u.isTeacher),
          roleName: isPrimary ? DEFAULT_ROLES.tier_1_owner.name : String(u.roleName || 'طالب / عضو').slice(0, 80),
          customRoleId: !isPrimary && u.customRoleId ? String(u.customRoleId) : undefined,
          isVerified: isPrimary || Boolean(u.isVerified),
          isSuspended: !isPrimary && Boolean(u.isSuspended),
          points: Number(u.points || 50),
          level: Number(u.level || 1),
          studyMinutes: Number(u.studyMinutes || 0),
          quranHifzCount: Number(u.quranHifzCount || 0),
          privacyLevel: u.privacyLevel === 'private' || u.privacyLevel === 'friends' ? u.privacyLevel : 'public',
          badges: Array.isArray(u.badges) ? u.badges : [],
          ownedRewards: [],
          storageUsedBytes: Number(u.storageUsedBytes || 0),
          storageQuotaBytes: Number(u.storageQuotaBytes || 50 * 1024 * 1024),
          wirdReminderTime: '06:00',
          createdAt: String(u.createdAt || new Date().toISOString()),
          updatedAt: String(u.updatedAt || new Date().toISOString()),
        };
        applyPendingRoleAssignment(created, db);
        db.users[created.uid] = created;
        db.aiIdToUid[aiId] = created.uid;
        updated = true;
      }
    }

    if (platformConfig && typeof platformConfig === 'object' && !Array.isArray(platformConfig)) {
      db.platformConfig = sanitizePlatformConfigPatch(db.platformConfig, platformConfig);
      updated = true;
    }
  }

  if (updated) {
    saveDB(db);
  }
  res.json({
    ok: true,
    coursesCount: db.courses.length,
    subjectsCount: (db.subjects || []).length,
    filesCount: (db.files || []).length,
    assignmentsCount: (db.assignments || []).length,
    postsCount: (db.posts || []).length,
    supportThreadsCount: Object.keys(db.supportThreads || {}).length,
    usersCount: Object.keys(db.users).length,
    rolesCount: Object.keys(db.roles).length,
  });
});

// OWNER First-Run / Secondary PIN Setup
router.post('/admin/owner-pin/setup', requireOwner, ownerPinRateLimiter, (req: AuthenticatedRequest, res) => {
  const { pin, currentPin } = req.body || {};
  const cleanPin = String(pin || '').trim();
  if (cleanPin.length < 6 || cleanPin.length > 64) {
    res.status(400).json({ error: 'رمز حماية المالك يجب أن يكون بين 6 و 64 خانة.' });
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
    permissions: sanitizeRolePermissions(permissions),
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

function resolveCallerOwner(req: AuthenticatedRequest): boolean {
  return Boolean(
    req.user && (req.user.tier === 1 || String(req.user.email || '').toLowerCase() === 'alherbawy550@gmail.com')
  );
}

function applyModeratorRoleToUser(params: {
  db: ReturnType<typeof getDB>;
  target: ServerUser;
  caller: ServerUser;
  callerIsOwner: boolean;
  tier?: number;
  customRoleId?: string;
  action?: string;
  isTeacher?: boolean;
  isVerified?: boolean;
}): { ok: true } | { ok: false; status: number; error: string } {
  const { db, target, caller, callerIsOwner, tier, customRoleId, action, isTeacher, isVerified } = params;

  const isRoleMutation = typeof tier === 'number' || customRoleId !== undefined || action === 'revoke_mod';
  if (isRoleMutation) {
    if (action === 'revoke_mod' || tier === 0) {
      if (target.tier === 1 || String(target.email || '').toLowerCase() === 'alherbawy550@gmail.com') {
        return { ok: false, status: 403, error: 'حماية إدارية: لا يمكن سحب صلاحيات المالك الرئيسي.' };
      }
      if (!callerIsOwner && target.tier > 0 && target.tier <= caller.tier) {
        return { ok: false, status: 403, error: 'حماية إدارية: لا يمكنك سحب صلاحية مشرف في نفس درجتك أو أعلى.' };
      }
      target.tier = 0;
      target.customRoleId = undefined;
      target.roleName = 'طالب / عضو';
    } else if (customRoleId && db.roles[customRoleId]) {
      const role = db.roles[customRoleId];
      if (!callerIsOwner && role.tier <= caller.tier) {
        return { ok: false, status: 403, error: 'يمكنك ترقية المشرفين لدرجات أقل من درجتك الإدارية فقط.' };
      }
      target.customRoleId = customRoleId;
      target.tier = Math.min(10, Math.max(2, role.tier));
      target.roleName = role.name;
    } else if (typeof tier === 'number') {
      if (tier === 1 && target.tier !== 1) {
        return { ok: false, status: 403, error: 'حماية إدارية: لا يمكن إنشاء حساب مالك رئيسي ثانٍ.' };
      }
      const nextTier = Math.min(10, Math.max(2, Math.trunc(tier)));
      if (!callerIsOwner && nextTier <= caller.tier) {
        return { ok: false, status: 403, error: 'يمكنك تعيين مشرفين في درجات أقل من درجتك الإدارية فقط.' };
      }
      target.customRoleId = undefined;
      target.tier = nextTier;
      const matched = Object.values(db.roles).find((r) => !r.isCustom && r.tier === nextTier);
      target.roleName = matched ? matched.name : `مشرف درجة ${nextTier}`;
    }

    db.pendingRoleAssignments = db.pendingRoleAssignments || {};
    const pendingEntry = {
      tier: target.tier,
      customRoleId: target.customRoleId,
      roleName: target.roleName,
      isTeacher: typeof isTeacher === 'boolean' ? isTeacher : target.isTeacher,
      isVerified: typeof isVerified === 'boolean' ? isVerified : target.isVerified,
      assignedBy: caller.aiId || caller.uid,
      updatedAt: new Date().toISOString(),
    };
    if (target.email && !target.email.endsWith('@pending.almanara.local')) {
      db.pendingRoleAssignments[target.email.toLowerCase()] = pendingEntry;
    }
    if (target.aiId) {
      db.pendingRoleAssignments[target.aiId.toUpperCase()] = pendingEntry;
    }
  }

  if (typeof isTeacher === 'boolean') target.isTeacher = isTeacher;
  if (typeof isVerified === 'boolean') target.isVerified = isVerified;
  return { ok: true };
}

// Promote existing or pre-provisioned platform user to Moderator by Email / AI ID / Username
router.post('/admin/users/promote', requireAuth, (req: AuthenticatedRequest, res) => {
  const callerIsOwner = resolveCallerOwner(req);
  const canPromote = callerIsOwner || Boolean(isStaffModerator(req.user) && req.permissions?.canAddModerators);
  if (!canPromote) {
    res.status(403).json({ error: 'حماية إدارية: ترقية المشرفين مخصصة للمالك أو من لديه صلاحية تعيين المشرفين.' });
    return;
  }

  const { identifier, displayName, tier, customRoleId, isTeacher, isVerified, ownerPin } = req.body || {};
  const rawIdent = String(identifier || '').trim();
  if (!rawIdent || rawIdent.length < 2) {
    res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني أو معرّف AI ID للمستخدم المراد ترقيته.' });
    return;
  }

  if (isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(ownerPin || ''))) {
    res.status(403).json({ error: 'يرجى إدخال رمز المصادقة الإضافية للمالك لتأكيد ترقية المشرف.' });
    return;
  }

  const db = getDB();
  const normLower = rawIdent.toLowerCase();
  const normUpper = rawIdent.toUpperCase();
  let target =
    db.users[rawIdent] ||
    (db.aiIdToUid[normUpper] ? db.users[db.aiIdToUid[normUpper]] : undefined) ||
    Object.values(db.users).find(
      (u) =>
        (u.email || '').toLowerCase() === normLower ||
        u.aiId.toUpperCase() === normUpper ||
        u.username.toLowerCase() === normLower
    );

  if (target && (target.tier === 1 || String(target.email || '').toLowerCase() === 'alherbawy550@gmail.com')) {
    res.status(403).json({ error: 'حماية إدارية: لا يمكن تعديل صلاحيات المالك الرئيسي.' });
    return;
  }

  const desiredTier = customRoleId && db.roles[customRoleId] ? db.roles[customRoleId].tier : Math.min(10, Math.max(2, Number(tier) || 4));
  let createdPreProvisioned = false;

  if (!target) {
    const looksLikeEmail = normLower.includes('@') && normLower.includes('.');
    const looksLikeAiId = /^MNR-\d{4,10}$/i.test(rawIdent);
    if (!looksLikeEmail && !looksLikeAiId) {
      res.status(404).json({ error: 'لم يتم العثور على هذا المستخدم. أدخل بريداً إلكترونياً صحيحاً أو معرّف AI ID (مثال: MNR-123456).' });
      return;
    }

    const now = new Date().toISOString();
    const cleanName = repairArabicMojibake(String(displayName || ''), '')
      .trim()
      .replace(/\s+/g, ' ')
      .normalize('NFC')
      .slice(0, 80);
    const email = looksLikeEmail ? normLower : `${normLower}@aiid.almanara.local`;
    const aiId = looksLikeAiId ? normUpper : generateAiId();
    const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const fallbackName = cleanName || (looksLikeEmail ? email.split('@')[0] : aiId);

    target = {
      uid,
      email,
      aiId,
      username: generateUniqueUsername(fallbackName, db),
      displayName: fallbackName,
      bacTrack: 'جميع المسالك',
      avatarUrl: '',
      coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
      bio: 'مشرف في منصة المنارة الشاملة',
      tier: 0,
      isTeacher: false,
      roleName: 'طالب / عضو',
      isVerified: Boolean(isVerified ?? true),
      isSuspended: false,
      points: 100,
      level: 2,
      studyMinutes: 0,
      quranHifzCount: 0,
      privacyLevel: 'public',
      badges: ['كادر الإشراف'],
      ownedRewards: [],
      storageUsedBytes: 0,
      storageQuotaBytes: 500 * 1024 * 1024,
      wirdReminderTime: '06:00',
      createdAt: now,
      updatedAt: now,
    };
    db.users[uid] = target;
    db.aiIdToUid[aiId] = uid;
    createdPreProvisioned = true;
  }

  const applied = applyModeratorRoleToUser({
    db,
    target,
    caller: req.user!,
    callerIsOwner,
    tier: desiredTier,
    customRoleId: customRoleId || undefined,
    isTeacher: typeof isTeacher === 'boolean' ? isTeacher : target.isTeacher,
    isVerified: typeof isVerified === 'boolean' ? isVerified : true,
  });

  if (!applied.ok) {
    if (createdPreProvisioned) {
      delete db.users[target.uid];
      delete db.aiIdToUid[target.aiId];
    }
    res.status(applied.status).json({ error: applied.error });
    return;
  }

  target.updatedAt = new Date().toISOString();
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'ترقية / تعيين مشرف منصة',
    targetType: 'user',
    targetId: target.uid,
    details: `${target.displayName} (${target.email || target.aiId}) -> ${target.roleName} (الدرجة ${target.tier})`,
  });
  saveDB(db);
  res.json({
    user: sanitizeUserForClient(target, callerIsOwner),
    createdPreProvisioned,
  });
});

// Manage user role, teacher flag, verification, or suspension (with strict OWNER protections)
router.post('/admin/users/:uid/manage', requireAuth, (req: AuthenticatedRequest, res) => {
  const callerIsOwner = resolveCallerOwner(req);
  const canManage =
    callerIsOwner ||
    Boolean(isStaffModerator(req.user) && (req.permissions?.canManageUsers || req.permissions?.canAddModerators));
  if (!canManage) {
    res.status(403).json({ error: 'ليس لديك الصلاحية الكافية لإدارة المستخدمين أو ترقية المشرفين.' });
    return;
  }

  const db = getDB();
  const target = db.users[req.params.uid];
  if (!target) {
    res.status(404).json({ error: 'المستخدم غير موجود.' });
    return;
  }

  // Protection #1: Nobody can modify/suspend/demote Tier 1 OWNER
  if ((target.tier === 1 || String(target.email || '').toLowerCase() === 'alherbawy550@gmail.com') && req.user!.uid !== target.uid) {
    res.status(403).json({ error: 'حماية إدارية: لا يمكن لأي مشرف المساس بحساب المالك الرئيسي.' });
    return;
  }

  const { action, tier, customRoleId, isTeacher, isVerified, isSuspended, ownerPin } = req.body || {};

  // Protection #2: Role changes require OWNER or explicit canAddModerators permission
  const isRoleMutation = typeof tier === 'number' || customRoleId !== undefined || action === 'revoke_mod';
  if (isRoleMutation) {
    if (!callerIsOwner && !req.permissions?.canAddModerators) {
      res.status(403).json({ error: 'حماية إدارية: ترقية أو تعديل درجات المشرفين يتطلب صلاحية المالك أو تعيين المشرفين.' });
      return;
    }
    if (isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(ownerPin || ''))) {
      res.status(403).json({ error: 'يرجى إدخال رمز المصادقة الإضافية للمالك لتأكيد تعديل الصلاحيات.' });
      return;
    }
    const applied = applyModeratorRoleToUser({
      db,
      target,
      caller: req.user!,
      callerIsOwner,
      tier,
      customRoleId,
      action,
      isTeacher,
      isVerified,
    });
    if (!applied.ok) {
      res.status(applied.status).json({ error: applied.error });
      return;
    }
  } else {
    if (!callerIsOwner && !req.permissions?.canManageUsers) {
      res.status(403).json({ error: 'ليس لديك صلاحية إدارة بيانات المستخدم.' });
      return;
    }
    if (typeof isTeacher === 'boolean') target.isTeacher = isTeacher;
    if (typeof isVerified === 'boolean') target.isVerified = isVerified;
  }

  if (typeof isSuspended === 'boolean') {
    if (target.tier === 1 || String(target.email || '').toLowerCase() === 'alherbawy550@gmail.com') {
      res.status(403).json({ error: 'لا يمكن إيقاف حساب المالك الرئيسي.' });
      return;
    }
    if (target.uid === req.user!.uid) {
      res.status(400).json({ error: 'لا يمكنك إيقاف حسابك الشخصي.' });
      return;
    }
    if (!callerIsOwner && target.tier > 0 && target.tier <= req.user!.tier) {
      res.status(403).json({ error: 'حماية إدارية: لا يمكنك إيقاف مشرف في نفس درجتك أو أعلى.' });
      return;
    }
    target.isSuspended = isSuspended;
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
  res.json({ user: sanitizeUserForClient(target, callerIsOwner) });
});

// OWNER: Update Platform Config (Sections, Pages, Theme, AI limits, External Links, Announcements)
router.post('/admin/config', requireOwner, (req: AuthenticatedRequest, res) => {
  const { platformConfig, ownerPin, dangerousOperation } = req.body || {};
  if (dangerousOperation && isOwnerSecondaryPinConfigured() && !verifyOwnerSecondaryPin(String(ownerPin || ''))) {
    res.status(403).json({ error: 'تتطلب هذه العملية الحساسة رمز المصادقة الإضافية للمالك.' });
    return;
  }
  if (!platformConfig || typeof platformConfig !== 'object' || Array.isArray(platformConfig)) {
    res.status(400).json({ error: 'بيانات الإعدادات غير صالحة.' });
    return;
  }
  const db = getDB();
  db.platformConfig = sanitizePlatformConfigPatch(db.platformConfig, platformConfig);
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
    const rawBase = String(payload.surahServerBase || '').trim();
    const safeBase = rawBase ? validateSafeExternalUrl(rawBase, false) : '';
    if (rawBase && !safeBase) {
      res.status(400).json({ error: 'رابط خادم التلاوة غير صالح أو غير آمن.' });
      return;
    }
    db.quranCustomContent.customReciters.push({
      id: `custom_rec_${Date.now()}`,
      name: String(payload.name).trim().slice(0, 100),
      riwayah: String(payload.riwayah || 'حفص عن عاصم').trim().slice(0, 80),
      style: String(payload.style || 'مرتل').trim().slice(0, 40),
      surahServerBase: safeBase || '',
    });
  } else if (kind === 'surah_note' && payload?.surah && payload?.note) {
    const surahNum = Math.trunc(Number(payload.surah));
    if (!Number.isFinite(surahNum) || surahNum < 1 || surahNum > 114) {
      res.status(400).json({ error: 'رقم السورة يجب أن يكون بين 1 و 114.' });
      return;
    }
    db.quranCustomContent.customSurahNotes.push({
      id: `snote_${Date.now()}`,
      surah: surahNum,
      note: String(payload.note).trim().slice(0, 1000),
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
    details: String(kind || 'update').slice(0, 40),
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
  const restorableKeys = [
    'subjects',
    'courses',
    'assignments',
    'submissions',
    'questionBank',
    'exams',
    'examAttempts',
    'examAppeals',
    'files',
    'folders',
    'tournaments',
    'gameMatches',
    'rewardShop',
    'posts',
    'conversations',
    'messages',
    'supportThreads',
    'friendships',
    'notifications',
    'banners',
    'reports',
    'suggestions',
    'calendarEvents',
    'liveClasses',
    'attendance',
    'lessonRatings',
    'lessonQuestions',
    'studySessions',
    'dailyChallenges',
    'certificates',
    'courseCodes',
    'paymentSettings',
    'paymentRequests',
    'quranCustomContent',
  ];
  const restored: any = {
    ...current,
    platformConfig: sanitizePlatformConfigPatch(current.platformConfig, backup.platformConfig),
    sessionSecret: current.sessionSecret,
    ownerPinHash: current.ownerPinHash,
    ownerPinSalt: current.ownerPinSalt,
  };
  for (const k of restorableKeys) {
    if (backup[k] !== undefined) {
      restored[k] = backup[k];
    }
  }
  const safeRoles: Record<string, any> = { ...DEFAULT_ROLES };
  if (backup.roles && typeof backup.roles === 'object' && !Array.isArray(backup.roles)) {
    for (const [roleId, roleObj] of Object.entries<any>(backup.roles)) {
      if (!roleObj || typeof roleObj !== 'object' || roleId === 'tier_1_owner' || Number(roleObj.tier) === 1) continue;
      if (roleId === '__proto__' || roleId === 'constructor' || roleId === 'prototype') continue;
      safeRoles[roleId] = {
        ...roleObj,
        id: roleId,
        tier: Math.min(10, Math.max(2, Math.trunc(Number(roleObj.tier) || 5))),
        permissions: sanitizeRolePermissions(roleObj.permissions),
      };
    }
  }
  restored.roles = safeRoles;
  if (backup.users && typeof backup.users === 'object' && !Array.isArray(backup.users)) {
    const nextUsers: Record<string, any> = { ...current.users };
    for (const [uid, u] of Object.entries<any>(backup.users)) {
      if (!u || typeof u !== 'object' || uid === '__proto__' || uid === 'constructor' || uid === 'prototype') continue;
      const isPrimary = String(u.email || '').toLowerCase() === 'alherbawy550@gmail.com' || current.users[uid]?.tier === 1;
      if (isPrimary && current.users[uid]) {
        nextUsers[uid] = current.users[uid];
      } else if (!isPrimary) {
        nextUsers[uid] = {
          ...u,
          uid,
          tier: Math.min(10, Math.max(0, Math.trunc(Number(u.tier) || 0) === 1 ? 0 : Math.trunc(Number(u.tier) || 0))),
        };
      }
    }
    restored.users = nextUsers;
  }
  saveDB(restored);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'استعادة نسخة احتياطية كاملة',
    targetType: 'backup',
    details: 'تمت استعادة البيانات بنجاح مع الحفاظ على مفاتيح الأمان وحساب المالك',
  });
  res.json({ ok: true });
});

// ==================== LIVE BANNERS & GLOBAL NOTIFICATIONS ====================

router.get('/banners', requireAuth, (_req: AuthenticatedRequest, res) => {
  const db = getDB();
  const nowMs = Date.now();
  const active = (Array.isArray(db.banners) ? db.banners : [])
    .filter((b: any) => {
      if (b.isActive === false) return false;
      if (b.expiresAt) {
        const exp = new Date(b.expiresAt).getTime();
        if (Number.isFinite(exp) && exp < nowMs) return false;
      }
      return true;
    })
    .sort((a: any, b: any) => {
      if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
      return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
    });
  res.json({ banners: active });
});

router.get('/admin/banners', requireStaff, (_req: AuthenticatedRequest, res) => {
  const db = getDB();
  res.json({ banners: Array.isArray(db.banners) ? db.banners : [] });
});

router.post('/admin/banners', requirePermission('canSendGlobalNotifications'), (req: AuthenticatedRequest, res) => {
  const { id, title, body, variant, targetSection, audience, ctaLabel, ctaUrl, linkSection, isPinned, isActive, dismissible, expiresAt } = req.body || {};
  const cleanTitle = String(title || '').trim().slice(0, 160);
  const cleanBody = String(body || '').trim().slice(0, 600);
  if (!cleanTitle || !cleanBody) {
    res.status(400).json({ error: 'عنوان البانر ونصه مطلوبان.' });
    return;
  }
  let safeCtaUrl = '';
  if (ctaUrl && String(ctaUrl).trim()) {
    const validated = validateSafeExternalUrl(String(ctaUrl).trim(), false);
    if (!validated) {
      res.status(400).json({ error: 'رابط الزر يجب أن يبدأ بـ https:// أو http://.' });
      return;
    }
    safeCtaUrl = validated;
  }
  const db = getDB();
  db.banners = Array.isArray(db.banners) ? db.banners : [];
  const now = new Date().toISOString();
  const safeVariant = ['info', 'success', 'warning', 'urgent'].includes(variant) ? variant : 'info';
  const safeSection = ['all', 'quran', 'education', 'games', 'files'].includes(targetSection) ? targetSection : 'all';
  const safeAudience = ['all', 'students', 'teachers', 'moderators'].includes(audience) ? audience : 'all';
  const safeLinkSection = ['', 'quran', 'education', 'games', 'files', 'support', 'community'].includes(linkSection) ? linkSection : '';

  const existing = id ? db.banners.find((b: any) => b.id === id) : null;
  if (existing) {
    existing.title = cleanTitle;
    existing.body = cleanBody;
    existing.variant = safeVariant;
    existing.targetSection = safeSection;
    existing.audience = safeAudience;
    existing.ctaLabel = String(ctaLabel || '').trim().slice(0, 60);
    existing.ctaUrl = safeCtaUrl;
    existing.linkSection = safeLinkSection;
    existing.isPinned = Boolean(isPinned);
    existing.isActive = isActive !== false;
    existing.dismissible = dismissible !== false;
    existing.expiresAt = expiresAt ? String(expiresAt).slice(0, 64) : '';
    existing.updatedAt = now;
    appendAuditLog({
      actorUid: req.user!.uid,
      actorAiId: req.user!.aiId,
      actorName: req.user!.displayName,
      action: 'تحديث بانر إداري',
      targetType: 'banner',
      targetId: existing.id,
      details: existing.title,
    });
    saveDB(db);
    res.json({ banner: existing });
    return;
  }

  const created = {
    id: id && /^[a-zA-Z0-9_-]{3,80}$/.test(String(id)) ? String(id) : `ban_${Date.now()}`,
    title: cleanTitle,
    body: cleanBody,
    variant: safeVariant,
    targetSection: safeSection,
    audience: safeAudience,
    ctaLabel: String(ctaLabel || '').trim().slice(0, 60),
    ctaUrl: safeCtaUrl,
    linkSection: safeLinkSection,
    isPinned: Boolean(isPinned),
    isActive: isActive !== false,
    dismissible: dismissible !== false,
    expiresAt: expiresAt ? String(expiresAt).slice(0, 64) : '',
    authorUid: req.user!.uid,
    authorName: req.user!.displayName,
    createdAt: now,
    updatedAt: now,
  };
  db.banners.unshift(created);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'إنشاء بانر تفاعلي',
    targetType: 'banner',
    targetId: created.id,
    details: created.title,
  });
  saveDB(db);
  res.status(201).json({ banner: created });
});

router.delete('/admin/banners/:id', requirePermission('canSendGlobalNotifications'), (req: AuthenticatedRequest, res) => {
  const db = getDB();
  db.banners = Array.isArray(db.banners) ? db.banners : [];
  const idx = db.banners.findIndex((b: any) => b.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'البانر غير موجود.' });
    return;
  }
  const [removed] = db.banners.splice(idx, 1);
  appendAuditLog({
    actorUid: req.user!.uid,
    actorAiId: req.user!.aiId,
    actorName: req.user!.displayName,
    action: 'حذف بانر إداري',
    targetType: 'banner',
    targetId: String(req.params.id),
    details: removed?.title || '',
  });
  saveDB(db);
  res.json({ deleted: true });
});

// ADMIN / OWNER: Global Notification Broadcast
router.post('/admin/notifications/broadcast', requirePermission('canSendGlobalNotifications'), (req: AuthenticatedRequest, res) => {
  const { title, body, targetTier, audience, category, priority, linkSection, linkTargetId } = req.body || {};
  const filterMode = targetTier || audience || 'all';
  if (!title || !body) {
    res.status(400).json({ error: 'عنوان الإشعار ومحتواه مطلوبان.' });
    return;
  }
  const db = getDB();
  const usersList = Object.values(db.users);
  let sentCount = 0;
  const now = new Date().toISOString();
  const safePriority = priority === 'urgent' || priority === 'important' ? priority : 'normal';
  const safeLinkSection = ['all', 'quran', 'education', 'games', 'files', 'support', 'community'].includes(linkSection)
    ? linkSection
    : undefined;
  for (const u of usersList) {
    if ((filterMode === 'mods' || filterMode === 'moderators') && u.tier < 1) continue;
    if (filterMode === 'teachers' && !u.isTeacher) continue;
    if (filterMode === 'students' && (u.tier >= 1 || u.isTeacher)) continue;
    db.notifications.unshift({
      id: `notif_${Date.now()}_${sentCount}`,
      recipientUid: u.uid,
      title: String(title).slice(0, 160),
      body: String(body).slice(0, 600),
      category: String(category || 'broadcast').slice(0, 40),
      priority: safePriority,
      linkSection: safeLinkSection,
      linkTargetId: linkTargetId ? String(linkTargetId).slice(0, 128) : undefined,
      senderName: req.user!.displayName,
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
  res.json({ sentCount, deliveredCount: sentCount });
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
  } else if (kind === 'file') {
    const idx = db.files.findIndex((f) => f.id === id);
    if (idx >= 0) { db.files.splice(idx, 1); removed = true; }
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
