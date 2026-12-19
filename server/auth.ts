import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_ROLES,
  EMPTY_PERMISSIONS,
  FULL_PERMISSIONS,
  getDB,
  getOrCreateSessionSecret,
  saveDB,
  type RolePermissions,
  type ServerUser,
} from './store.ts';
import { isLikelyMojibake, repairArabicMojibake } from './textSanitize.ts';

const OWNER_EMAIL = 'alherbawy550@gmail.com';
function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16) {
    return process.env.SESSION_SECRET.trim();
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const envSeed = process.env.MANARA_AI_API_KEY || process.env.GEMINI_API_KEY;
    if (envSeed && envSeed.trim()) {
      return crypto.createHmac('sha256', envSeed.trim()).update('manara-serverless-session-key-v1').digest('hex');
    }
  }
  return getOrCreateSessionSecret();
}

let firebaseApiKey = '';
let firebaseOAuthClientId = '';
let firebaseProjectId = '';
let firestoreDatabaseId = '(default)';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    firebaseApiKey = cfg.apiKey || '';
    firebaseOAuthClientId = cfg.oAuthClientId || '';
    firebaseProjectId = cfg.projectId || '';
    firestoreDatabaseId = cfg.firestoreDatabaseId || '(default)';
  }
} catch {
  firebaseApiKey = '';
  firebaseOAuthClientId = '';
  firebaseProjectId = '';
  firestoreDatabaseId = '(default)';
}

const ALLOWED_GOOGLE_CLIENT_IDS = new Set<string>(
  [
    firebaseOAuthClientId,
    process.env.GOOGLE_OAUTH_CLIENT_ID || '',
    process.env.VITE_GOOGLE_CLIENT_ID || '',
  ]
    .map((s) => s.trim())
    .filter(Boolean)
);

export interface AuthenticatedRequest extends Request {
  user?: ServerUser;
  permissions?: RolePermissions;
}

export function hashSecret(secret: string, existingSalt?: string): { hash: string; salt: string } {
  const safeSecret = String(secret || '').slice(0, 256);
  if (!safeSecret) {
    throw new Error('Empty secret is not allowed');
  }
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(safeSecret, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifySecret(secret: string, expectedHash: string, salt: string): boolean {
  if (typeof secret !== 'string' || secret.length === 0 || secret.length > 256) return false;
  if (!expectedHash || !salt) return false;
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface SessionClaims {
  uid: string;
  email?: string;
  displayName?: string;
  username?: string;
  aiId?: string;
  bacTrack?: string;
  tier?: number;
  isTeacher?: boolean;
  roleName?: string;
  customRoleId?: string;
  isVerified?: boolean;
}

export function signSessionToken(subject: string | ServerUser): string {
  const claims: SessionClaims =
    typeof subject === 'string'
      ? { uid: subject }
      : {
          uid: subject.uid,
          email: subject.email,
          displayName: subject.displayName,
          username: subject.username,
          aiId: subject.aiId,
          bacTrack: subject.bacTrack,
          tier: subject.tier,
          isTeacher: subject.isTeacher,
          roleName: subject.roleName,
          customRoleId: subject.customRoleId,
          isVerified: subject.isVerified,
        };
  const payload = Buffer.from(
    JSON.stringify({ ...claims, iat: Date.now(), exp: Date.now() + 30 * 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    const uid = typeof parsed?.uid === 'string' ? parsed.uid.trim() : '';
    if (
      !uid ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(uid) ||
      uid === '__proto__' ||
      uid === 'constructor' ||
      uid === 'prototype' ||
      typeof parsed?.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      uid,
      email: parsed.email ? String(parsed.email) : undefined,
      displayName: parsed.displayName ? repairArabicMojibake(String(parsed.displayName)) : undefined,
      username: parsed.username ? repairArabicMojibake(String(parsed.username)) : undefined,
      aiId: parsed.aiId ? String(parsed.aiId) : undefined,
      bacTrack: parsed.bacTrack ? String(parsed.bacTrack) : undefined,
      tier: typeof parsed.tier === 'number' ? parsed.tier : undefined,
      isTeacher: typeof parsed.isTeacher === 'boolean' ? parsed.isTeacher : undefined,
      roleName: parsed.roleName ? String(parsed.roleName) : undefined,
      customRoleId: parsed.customRoleId ? String(parsed.customRoleId) : undefined,
      isVerified: typeof parsed.isVerified === 'boolean' ? parsed.isVerified : undefined,
    };
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, req: Request, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `manara_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${30 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    'manara_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(bucketPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${bucketPrefix}:${ip}`;
    const now = Date.now();
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
      if (rateBuckets.size > 5000) {
        const firstKey = rateBuckets.keys().next().value;
        if (firstKey) rateBuckets.delete(firstKey);
      }
    }
    const cur = rateBuckets.get(key);
    if (!cur || cur.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (cur.count >= maxRequests) {
      const waitSec = Math.max(1, Math.ceil((cur.resetAt - now) / 1000));
      res.status(429).json({
        error: `تم تجاوز الحد المسموح من المحاولات لحماية الحساب. يرجى الانتظار ${waitSec} ثانية ثم المحاولة مجدداً.`,
      });
      return;
    }
    cur.count += 1;
    next();
  };
}

function readSessionCookie(req: Request): string {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      if (k === 'manara_session') {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return '';
        }
      }
    }
  }
  return '';
}

export async function verifyGoogleIdentityToken(token: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  photoUrl?: string;
} | null> {
  if (!token || ALLOWED_GOOGLE_CLIENT_IDS.size === 0) return null;
  try {
    // JWT credential (Google One Tap / Sign In With Google button)
    if (token.split('.').length === 3) {
      const resp = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!resp.ok) return null;
      const payload: any = await resp.json();
      const audOk =
        ALLOWED_GOOGLE_CLIENT_IDS.has(String(payload?.aud || '')) ||
        ALLOWED_GOOGLE_CLIENT_IDS.has(String(payload?.azp || ''));
      const issOk = payload?.iss === 'https://accounts.google.com' || payload?.iss === 'accounts.google.com';
      const verifiedOk = payload?.email_verified === true || payload?.email_verified === 'true';
      const expOk = Number(payload?.exp || 0) * 1000 > Date.now();
      if (!audOk || !issOk || !verifiedOk || !expOk || !payload?.email || !payload?.sub) {
        return null;
      }
      return {
        uid: `google_${String(payload.sub)}`,
        email: String(payload.email),
        emailVerified: true,
        displayName: payload.name ? String(payload.name) : undefined,
        photoUrl: payload.picture ? String(payload.picture) : undefined,
      };
    }

    // OAuth 2.0 Access Token (GIS initTokenClient)
    const infoResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!infoResp.ok) return null;
    const tokenInfo: any = await infoResp.json();
    if (
      !ALLOWED_GOOGLE_CLIENT_IDS.has(String(tokenInfo?.aud || '')) &&
      !ALLOWED_GOOGLE_CLIENT_IDS.has(String(tokenInfo?.azp || ''))
    ) {
      return null;
    }
    const verifiedOk = tokenInfo?.email_verified === true || tokenInfo?.email_verified === 'true';
    if (!verifiedOk) return null;

    const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!userResp.ok) return null;
    const profile: any = await userResp.json();
    if (!profile?.sub || !profile?.email || profile?.email_verified !== true) return null;
    return {
      uid: `google_${String(profile.sub)}`,
      email: String(profile.email),
      emailVerified: true,
      displayName: profile.name ? String(profile.name) : undefined,
      photoUrl: profile.picture ? String(profile.picture) : undefined,
    };
  } catch {
    return null;
  }
}

export async function verifyFirebaseOrGoogleToken(token: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  photoUrl?: string;
} | null> {
  const fb = await verifyFirebaseIdToken(token);
  if (fb) return fb;
  return await verifyGoogleIdentityToken(token);
}

export async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  photoUrl?: string;
} | null> {
  if (!firebaseApiKey || !idToken) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!resp.ok) return null;
    const json: any = await resp.json();
    const u = json?.users?.[0];
    if (!u || !u.localId) return null;
    return {
      uid: String(u.localId),
      email: String(u.email || ''),
      emailVerified: Boolean(u.emailVerified),
      displayName: u.displayName ? String(u.displayName) : undefined,
      photoUrl: u.photoUrl ? String(u.photoUrl) : undefined,
    };
  } catch {
    return null;
  }
}

function parseFsString(v: any): string | undefined {
  return typeof v?.stringValue === 'string' ? v.stringValue : undefined;
}

function parseFsInt(v: any): number | undefined {
  if (typeof v?.integerValue === 'string' || typeof v?.integerValue === 'number') {
    const n = Number(v.integerValue);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function parseFsBool(v: any): boolean | undefined {
  return typeof v?.booleanValue === 'boolean' ? v.booleanValue : undefined;
}

export async function hydrateUserRoleFromFirestoreRest(
  idToken: string,
  user: ServerUser
): Promise<boolean> {
  if (!idToken || !firebaseProjectId || idToken.split('.').length !== 3) return false;
  if (user.tier === 1 || (user.email || '').toLowerCase() === OWNER_EMAIL) return false;

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
  const headers = { Authorization: `Bearer ${idToken}` };
  const db = getDB();
  let changed = false;

  const applyDocFields = (fields: any) => {
    if (!fields || typeof fields !== 'object') return;
    const tier = parseFsInt(fields.tier);
    const roleName = parseFsString(fields.roleName);
    const customRoleId = parseFsString(fields.customRoleId);
    const isTeacher = parseFsBool(fields.isTeacher);
    const isVerified = parseFsBool(fields.isVerified);
    const isSuspended = parseFsBool(fields.isSuspended);
    const aiId = parseFsString(fields.aiId);
    const bacTrack = parseFsString(fields.bacTrack);

    if (typeof tier === 'number' && tier >= 0 && tier <= 10 && tier !== 1 && user.tier !== tier) {
      user.tier = tier;
      changed = true;
    }
    if (roleName && user.roleName !== roleName) {
      user.roleName = roleName;
      changed = true;
    }
    if (customRoleId !== undefined && user.customRoleId !== customRoleId) {
      user.customRoleId = customRoleId || undefined;
      changed = true;
    }
    if (typeof isTeacher === 'boolean' && user.isTeacher !== isTeacher) {
      user.isTeacher = isTeacher;
      changed = true;
    }
    if (typeof isVerified === 'boolean' && user.isVerified !== isVerified) {
      user.isVerified = isVerified;
      changed = true;
    }
    if (typeof isSuspended === 'boolean' && user.isSuspended !== isSuspended) {
      user.isSuspended = isSuspended;
      changed = true;
    }
    if (aiId && !user.aiId) {
      user.aiId = aiId;
      changed = true;
    }
    if (bacTrack && !user.bacTrack) {
      user.bacTrack = bacTrack;
      changed = true;
    }
  };

  try {
    const cleanEmailGrantId = user.email
      ? `grant_${user.email.trim().toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '')}`
      : '';
    const [userResp, grantResp] = await Promise.all([
      fetch(`${base}/users/${encodeURIComponent(user.uid)}`, {
        headers,
        signal: AbortSignal.timeout(2200),
      }).catch(() => null),
      cleanEmailGrantId
        ? fetch(`${base}/role_grants/${encodeURIComponent(cleanEmailGrantId)}`, {
            headers,
            signal: AbortSignal.timeout(2200),
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (userResp?.ok) {
      const json: any = await userResp.json();
      applyDocFields(json?.fields);
    }
    if (grantResp?.ok) {
      const gJson: any = await grantResp.json();
      applyDocFields(gJson?.fields);
    }

    if (user.customRoleId && !db.roles[user.customRoleId]) {
      const roleResp = await fetch(`${base}/roles/${encodeURIComponent(user.customRoleId)}`, {
        headers,
        signal: AbortSignal.timeout(2000),
      }).catch(() => null);
      if (roleResp?.ok) {
        const rJson: any = await roleResp.json();
        const rf = rJson?.fields;
        const permFields = rf?.permissions?.mapValue?.fields;
        if (rf && permFields) {
          const parsedPerms: RolePermissions = { ...EMPTY_PERMISSIONS };
          for (const k of Object.keys(EMPTY_PERMISSIONS) as Array<keyof RolePermissions>) {
            if (typeof permFields[k]?.booleanValue === 'boolean') {
              parsedPerms[k] = permFields[k].booleanValue;
            }
          }
          db.roles[user.customRoleId] = {
            id: user.customRoleId,
            tier: parseFsInt(rf.tier) || user.tier || 5,
            name: parseFsString(rf.name) || user.roleName || 'مشرف مخصص',
            description: parseFsString(rf.description) || 'درجة إشراف مخصصة',
            isCustom: true,
            permissions: parsedPerms,
            createdBy: parseFsString(rf.createdBy) || 'OWNER',
            createdAt: new Date().toISOString(),
          };
          changed = true;
        }
      }
    }

    if (changed) {
      user.updatedAt = new Date().toISOString();
      saveDB(db);
    }
  } catch {
    // Non-blocking best-effort authoritative cloud lookup
  }
  return changed;
}

export function generateAiId(): string {
  const db = getDB();
  for (let i = 0; i < 20; i++) {
    const num = crypto.randomInt(100000, 999999);
    const candidate = `MNR-${num}`;
    if (!db.aiIdToUid[candidate]) return candidate;
  }
  return `MNR-${Date.now().toString().slice(-6)}`;
}

export function isStaffModerator(user?: ServerUser | null): boolean {
  if (!user || user.isSuspended) return false;
  if (user.email && user.email.toLowerCase() === OWNER_EMAIL) return true;
  return typeof user.tier === 'number' && user.tier >= 1 && user.tier <= 10;
}

export function resolveUserPermissions(user: ServerUser): RolePermissions {
  if (user.isSuspended) return { ...EMPTY_PERMISSIONS };
  if (user.tier === 1 || user.email.toLowerCase() === OWNER_EMAIL) {
    return { ...FULL_PERMISSIONS };
  }
  if (user.tier < 2 || user.tier > 10) {
    return { ...EMPTY_PERMISSIONS };
  }
  const db = getDB();
  if (user.customRoleId && db.roles[user.customRoleId]) {
    return { ...EMPTY_PERMISSIONS, ...db.roles[user.customRoleId].permissions };
  }
  const tierRole = Object.values(db.roles).find((r) => !r.isCustom && r.tier === user.tier);
  if (tierRole) {
    return { ...EMPTY_PERMISSIONS, ...tierRole.permissions };
  }
  return { ...EMPTY_PERMISSIONS };
}

export function sanitizeUserForClient(user: ServerUser, includePrivate = false): any {
  const { pinHash, pinSalt, passwordHash, passwordSalt, ...rest } = user;
  const emailHandle = (user.email || '').split('@')[0] || 'عضو المنارة';
  const cleanDisplay = repairArabicMojibake(rest.displayName || '', emailHandle);
  const cleanUser = normalizeUsername(rest.username || cleanDisplay) || 'عضو_المنارة';
  const patched = { ...rest, displayName: cleanDisplay, username: cleanUser };
  if (!includePrivate) {
    const { email, storageQuotaBytes, storageUsedBytes, wirdReminderTime, ...pub } = patched;
    return { ...pub, hasPinConfigured: Boolean(pinHash) };
  }
  return { ...patched, hasPinConfigured: Boolean(pinHash) };
}

export function normalizeUsername(raw: string): string {
  const repaired = repairArabicMojibake(String(raw || ''), '');
  return repaired
    .trim()
    .normalize('NFC')
    .replace(/\s+/g, '_')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9_.-]/g, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/_{2,}/g, '_')
    .slice(0, 32);
}

export function generateUniqueUsername(preferredRaw: string, db: ReturnType<typeof getDB>): string {
  const base = normalizeUsername(preferredRaw) || 'عضو_المنارة';
  const taken = (cand: string) =>
    Object.values(db.users).some((u) => (u.username || '').toLowerCase() === cand.toLowerCase());
  if (!taken(base)) return base;
  for (let i = 2; i <= 999; i++) {
    const candidate = `${base.slice(0, 26)}_${i}`;
    if (!taken(candidate)) return candidate;
  }
  return `${base.slice(0, 22)}_${crypto.randomInt(1000, 9999)}`;
}

export function applyPendingRoleAssignment(user: ServerUser, db = getDB()): boolean {
  if (!user || user.tier === 1 || (user.email || '').toLowerCase() === OWNER_EMAIL) return false;
  const map = db.pendingRoleAssignments || {};
  const emailKey = user.email ? user.email.trim().toLowerCase() : '';
  const aiKey = user.aiId ? user.aiId.trim().toUpperCase() : '';
  const pending = (emailKey && map[emailKey]) || (aiKey && map[aiKey]);
  if (!pending) return false;

  let changed = false;
  if (pending.tier >= 2 && pending.tier <= 10 && user.tier !== pending.tier) {
    user.tier = pending.tier;
    user.roleName = pending.roleName;
    user.customRoleId = pending.customRoleId;
    changed = true;
  }
  if (typeof pending.isTeacher === 'boolean' && user.isTeacher !== pending.isTeacher) {
    user.isTeacher = pending.isTeacher;
    changed = true;
  }
  if (typeof pending.isVerified === 'boolean' && user.isVerified !== pending.isVerified) {
    user.isVerified = pending.isVerified;
    changed = true;
  }
  if (changed) {
    user.updatedAt = new Date().toISOString();
  }
  return changed;
}

export function ensureFirebaseUserInDB(info: {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName?: string;
  photoUrl?: string;
}): ServerUser {
  const db = getDB();
  const normalizedEmail = String(info.email || '').trim().toLowerCase();
  const existing =
    db.users[info.uid] ||
    (normalizedEmail && info.emailVerified
      ? Object.values(db.users).find((u) => (u.email || '').toLowerCase() === normalizedEmail)
      : undefined);
  const isOwnerEmail = normalizedEmail === OWNER_EMAIL && info.emailVerified;
  const now = new Date().toISOString();

  const emailHandle = (info.email.split('@')[0] || '').trim();
  const cleanDisplayName = info.displayName
    ? repairArabicMojibake(String(info.displayName), emailHandle)
        .trim()
        .replace(/\s+/g, ' ')
        .normalize('NFC')
        .slice(0, 80)
    : '';

  if (existing) {
    let changed = false;
    if (isOwnerEmail && existing.tier !== 1) {
      existing.tier = 1;
      existing.roleName = DEFAULT_ROLES.tier_1_owner.name;
      existing.isVerified = true;
      existing.isSuspended = false;
      changed = true;
    }
    if (
      cleanDisplayName &&
      (!existing.displayName || isLikelyMojibake(existing.displayName) || existing.displayName === existing.username.split('_')[0])
    ) {
      existing.displayName = cleanDisplayName;
      changed = true;
    }
    if (isLikelyMojibake(existing.username || '')) {
      existing.username = generateUniqueUsername(cleanDisplayName || existing.displayName || emailHandle, db);
      changed = true;
    }
    if (applyPendingRoleAssignment(existing, db)) {
      changed = true;
    }
    if (changed) {
      existing.updatedAt = now;
      saveDB(db);
    }
    return existing;
  }

  const aiId = generateAiId();
  const displayOrHandle = cleanDisplayName || emailHandle || 'عضو المنارة';
  const username = generateUniqueUsername(displayOrHandle, db);

  const created: ServerUser = {
    uid: info.uid,
    email: info.email,
    aiId,
    username,
    displayName: cleanDisplayName || emailHandle || 'عضو المنارة',
    avatarUrl: info.photoUrl || '',
    coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
    bio: isOwnerEmail ? 'المالك المؤسس لمنصة المنارة الشاملة' : 'عضو في منصة المنارة الشاملة',
    tier: isOwnerEmail ? 1 : 0,
    isTeacher: false,
    roleName: isOwnerEmail ? DEFAULT_ROLES.tier_1_owner.name : 'طالب / عضو',
    isVerified: isOwnerEmail,
    isSuspended: false,
    points: isOwnerEmail ? 1000 : 50,
    level: isOwnerEmail ? 10 : 1,
    studyMinutes: 0,
    quranHifzCount: 0,
    privacyLevel: 'public',
    badges: isOwnerEmail ? ['تاج المالك', 'مؤسس المنارة'] : ['عضو جديد'],
    ownedRewards: [],
    storageUsedBytes: 0,
    storageQuotaBytes: 10 * 1024 * 1024 * 1024,
    wirdReminderTime: '06:00',
    createdAt: now,
    updatedAt: now,
  };

  applyPendingRoleAssignment(created, db);
  db.users[info.uid] = created;
  db.aiIdToUid[aiId] = info.uid;
  saveDB(db);
  return created;
}

export async function authenticateRequest(req: AuthenticatedRequest): Promise<ServerUser | null> {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  // Allow query access_token strictly on GET file/media content endpoints to avoid leaking tokens in logs/referers on API mutations
  const isFileContentGet =
    req.method === 'GET' && /^\/api\/files\/[a-zA-Z0-9_-]+\/content$/.test(req.originalUrl.split('?')[0] || '');
  const queryToken = isFileContentGet && typeof req.query?.access_token === 'string' ? req.query.access_token.trim() : '';
  const token = bearer || readSessionCookie(req) || queryToken;
  if (!token || token.length > 4096) return null;

  // 1. Try custom signed session token (from AI ID / Email / synced session)
  const session = verifySessionToken(token);
  if (session) {
    const db = getDB();
    if (db.users[session.uid]) {
      const existing = db.users[session.uid];
      let dirty = false;
      if ((existing.email || '').toLowerCase() === OWNER_EMAIL && existing.tier !== 1) {
        existing.tier = 1;
        existing.roleName = DEFAULT_ROLES.tier_1_owner.name;
        existing.isVerified = true;
        existing.isSuspended = false;
        dirty = true;
      }
      if (applyPendingRoleAssignment(existing, db) || dirty) {
        saveDB(db);
      }
      return existing;
    }
    if (session.displayName || session.email || session.aiId) {
      const email = String(session.email || `${session.uid}@session.almanara.local`);
      const isOwner = email.toLowerCase() === OWNER_EMAIL;
      const now = new Date().toISOString();
      const aiId = session.aiId || generateAiId();
      const restored: ServerUser = {
        uid: session.uid,
        email,
        aiId,
        username: session.username || generateUniqueUsername(session.displayName || 'عضو_المنارة', db),
        displayName: session.displayName || 'عضو المنارة',
        bacTrack: session.bacTrack || 'العلوم الفيزيائية',
        avatarUrl: '',
        coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
        bio: isOwner ? 'المالك المؤسس لمنصة المنارة الشاملة' : 'طالب الثانية باكالوريا في منصة المنارة الشاملة',
        tier: isOwner ? 1 : (typeof session.tier === 'number' ? session.tier : 0),
        isTeacher: Boolean(session.isTeacher),
        roleName: isOwner ? DEFAULT_ROLES.tier_1_owner.name : (session.roleName || 'طالب / عضو'),
        customRoleId: session.customRoleId || undefined,
        isVerified: isOwner || Boolean(session.isVerified),
        isSuspended: false,
        points: isOwner ? 1000 : 50,
        level: isOwner ? 10 : 1,
        studyMinutes: 0,
        quranHifzCount: 0,
        privacyLevel: 'public',
        badges: isOwner ? ['تاج المالك', 'مؤسس المنارة'] : ['عضو المنارة'],
        ownedRewards: [],
        storageUsedBytes: 0,
        storageQuotaBytes: isOwner ? 500 * 1024 * 1024 : 50 * 1024 * 1024,
        wirdReminderTime: '06:00',
        createdAt: now,
        updatedAt: now,
      };
      applyPendingRoleAssignment(restored, db);
      db.users[session.uid] = restored;
      db.aiIdToUid[aiId] = session.uid;
      saveDB(db);
      return restored;
    }
    return null;
  }

  // 2. Try Firebase ID token or Google GIS token
  const fbUser = await verifyFirebaseOrGoogleToken(token);
  if (fbUser) {
    const synced = ensureFirebaseUserInDB(fbUser);
    await hydrateUserRoleFromFirestoreRest(token, synced);
    return synced;
  }
  return null;
}

export async function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await authenticateRequest(req);
    if (user && !user.isSuspended) {
      req.user = user;
      req.permissions = resolveUserPermissions(user);
    }
  } catch {
    // ignore optional auth failure
  }
  next();
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const user = await authenticateRequest(req);
  if (!user) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة.' });
    return;
  }
  if (user.isSuspended) {
    res.status(403).json({ error: 'تم إيقاف هذا الحساب من قِبل الإدارة.' });
    return;
  }
  req.user = user;
  req.permissions = resolveUserPermissions(user);
  next();
}

export async function requireStaff(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    if (!req.user) return;
    if (!isStaffModerator(req.user)) {
      res.status(403).json({ error: 'عذراً، إضافة أو إنشاء أو تعديل المحتوى مخصص للمالك والمشرفين فقط.' });
      return;
    }
    next();
  });
}

export function requirePermission(perm: keyof RolePermissions) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    await requireAuth(req, res, () => {
      if (!req.user || !req.permissions) return;
      if (req.user.tier === 1 || (isStaffModerator(req.user) && req.permissions[perm])) {
        next();
        return;
      }
      res.status(403).json({ error: 'ليس لديك الصلاحية الكافية لتنفيذ هذا الإجراء.' });
    });
  };
}

export async function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    if (!req.user) return;
    if (req.user.tier !== 1 && req.user.email.toLowerCase() !== OWNER_EMAIL) {
      res.status(403).json({ error: 'هذه العملية محصورة بالمالك الرئيسي (OWNER) فقط.' });
      return;
    }
    next();
  });
}

export function verifyOwnerSecondaryPin(pin: string): boolean {
  const envPin = process.env.OWNER_SECURITY_PIN;
  if (envPin && envPin.trim().length > 0) {
    const a = Buffer.from(pin);
    const b = Buffer.from(envPin.trim());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const db = getDB();
  if (db.ownerPinHash && db.ownerPinSalt) {
    return verifySecret(pin, db.ownerPinHash, db.ownerPinSalt);
  }
  return false;
}

export function isOwnerSecondaryPinConfigured(): boolean {
  if (process.env.OWNER_SECURITY_PIN && process.env.OWNER_SECURITY_PIN.trim().length > 0) return true;
  const db = getDB();
  return Boolean(db.ownerPinHash && db.ownerPinSalt);
}
