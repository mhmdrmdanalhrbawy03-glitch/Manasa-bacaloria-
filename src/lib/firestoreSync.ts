import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { readJsonSnapshotIdb, saveJsonSnapshotIdb } from './mediaStorage';
import type { NotificationItem, PlatformBanner, PlatformConfig, RolePermissions, UserProfile } from '../types';

export interface RoleDefinition {
  id: string;
  tier: number;
  name: string;
  description?: string;
  isCustom?: boolean;
  permissions: RolePermissions | Record<string, boolean>;
  createdBy?: string;
  createdAt?: string;
}

export interface Course {
  id: string;
  title: string;
  subject?: string;
  stage?: string;
  grade?: string;
  bacTrack?: string;
  level?: string;
  thumbnailUrl?: string;
  description?: string;
  authorUid?: string;
  authorName?: string;
  visibility?: 'public' | 'private' | string;
  enrolledUids?: string[];
  ratingAvg?: number;
  ratingCount?: number;
  units?: any[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FileAsset {
  id: string;
  title: string;
  fileName?: string;
  category?: string;
  stage?: string;
  bacTrack?: string;
  sourceType?: 'upload' | 'url' | string;
  thumbnailUrl?: string;
  inlineDataUrl?: string;
  folderId?: string;
  mimeType?: string;
  sizeBytes?: number;
  downloadUrl?: string;
  textPreview?: string;
  ownerUid?: string;
  ownerName?: string;
  ownerAiId?: string;
  authorName?: string;
  favoritedBy?: string[];
  visibility?: 'public' | 'private' | string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExamSummary {
  id: string;
  title: string;
  subject?: string;
  stage?: string;
  category?: string;
  durationMinutes?: number;
}

export const PRIMARY_OWNER_EMAIL = 'alherbawy550@gmail.com';
const EDU_SNAPSHOT_KEY = 'manara_edu_snapshot_v1';
const EXAMS_SNAPSHOT_KEY = 'manara_exams_snapshot_v1';
const FILES_SNAPSHOT_KEY = 'manara_files_snapshot_v1';
const ASSIGNMENTS_SNAPSHOT_KEY = 'manara_assignments_snapshot_v1';
const COMMUNITY_SNAPSHOT_KEY = 'manara_community_snapshot_v1';
const SUPPORT_SNAPSHOT_KEY = 'manara_support_snapshot_v1';
const ADMIN_SNAPSHOT_KEY = 'manara_admin_snapshot_v1';
const CONFIG_SNAPSHOT_KEY = 'manara_platform_config_v1';

export function hasVerifiedFirebaseAuth(): boolean {
  return Boolean(auth.currentUser);
}

export function isFirebasePrimaryOwner(): boolean {
  return Boolean(
    auth.currentUser &&
      auth.currentUser.emailVerified &&
      String(auth.currentUser.email || '').toLowerCase() === PRIMARY_OWNER_EMAIL
  );
}

export function toValidDocId(raw: string, fallback = 'item'): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
  return clean || fallback;
}

export function toFirestoreUsername(username?: string, aiId?: string): string {
  const cleaned = String(username || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 36);
  if (cleaned.length >= 2) return cleaned;
  const fromAi = String(aiId || 'MNR-USER')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return (`user_${fromAi}`).slice(0, 36);
}

export function toFirestoreAiId(aiId?: string): string {
  const cleaned = String(aiId || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length >= 4 && cleaned.length <= 32) return cleaned;
  return `MNR-${String(Date.now()).slice(-6)}`;
}

function safeThumbString(raw?: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  return val.length <= 245000 ? val : '';
}

function fromTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as any)?.toDate === 'function') {
    try {
      return (val as any).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export interface RoleGrantRecord {
  id: string;
  uid?: string;
  email?: string;
  aiId?: string;
  tier: number;
  roleName: string;
  customRoleId?: string;
  isTeacher?: boolean;
  isVerified?: boolean;
  assignedBy: string;
  createdAt?: string;
  updatedAt?: string;
}

function grantDocId(identifier: string): string {
  return toValidDocId(`grant_${identifier.trim().toLowerCase()}`, `grant_${Date.now()}`);
}

export async function syncUserProfileToFirestore(
  user: UserProfile,
  emailOverride?: string,
  grantOverride?: RoleGrantRecord | null
): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !user?.uid) return;
  const isOwner = isFirebasePrimaryOwner();
  const isSelf = auth.currentUser?.uid === user.uid;
  if (!isOwner && !isSelf) return;

  const uid = toValidDocId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const isCallerOwnerEmail =
    isSelf && String(auth.currentUser?.email || '').toLowerCase() === PRIMARY_OWNER_EMAIL;
  const resolvedTier = isCallerOwnerEmail ? 1 : Math.min(10, Math.max(0, Math.trunc(Number(user.tier) || 0)));
  const validGrant =
    grantOverride &&
    typeof grantOverride.tier === 'number' &&
    grantOverride.tier >= 2 &&
    grantOverride.tier <= 10
      ? grantOverride
      : null;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const initialTier = isOwner ? resolvedTier : validGrant ? validGrant.tier : 0;
      const createPayload: Record<string, unknown> = {
        uid,
        aiId: toFirestoreAiId(user.aiId),
        username: toFirestoreUsername(user.username, user.aiId),
        displayName: String(user.displayName || 'عضو المنارة').trim().slice(0, 80) || 'عضو المنارة',
        bacTrack: String(user.bacTrack || 'العلوم الفيزيائية').slice(0, 80),
        avatarUrl: safeThumbString(user.avatarUrl),
        coverUrl: safeThumbString(user.coverUrl),
        bio: String(user.bio || '').slice(0, 500),
        tier: initialTier,
        isTeacher: isOwner ? Boolean(user.isTeacher) : validGrant ? Boolean(validGrant.isTeacher) : false,
        roleName: String(
          isOwner
            ? user.roleName || (resolvedTier === 1 ? 'المالك الرئيسي (OWNER)' : 'طالب / عضو')
            : validGrant?.roleName || 'طالب / عضو'
        ).slice(0, 80),
        isVerified: isOwner
          ? Boolean(user.isVerified || resolvedTier === 1)
          : validGrant
            ? Boolean(validGrant.isVerified ?? true)
            : false,
        isSuspended: isOwner ? Boolean(user.isSuspended) : false,
        points: isOwner
          ? Math.max(0, Math.trunc(Number(user.points) || 0))
          : Math.min(100, Math.max(0, Math.trunc(Number(user.points) || 50))),
        level: isOwner ? Math.max(1, Math.trunc(Number(user.level) || 1)) : 1,
        studyMinutes: Math.max(0, Math.trunc(Number(user.studyMinutes) || 0)),
        quranHifzCount: Math.max(0, Math.trunc(Number(user.quranHifzCount) || 0)),
        privacyLevel:
          user.privacyLevel === 'private' || user.privacyLevel === 'friends' ? user.privacyLevel : 'public',
        badges: Array.isArray(user.badges) ? user.badges.slice(0, 50) : [],
        ownedRewards: Array.isArray((user as any).ownedRewards) ? (user as any).ownedRewards.slice(0, 50) : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const roleIdToSave = isOwner ? user.customRoleId : validGrant?.customRoleId;
      if (roleIdToSave) {
        createPayload.customRoleId = toValidDocId(roleIdToSave);
      }
      await setDoc(ref, createPayload);
    } else if (isOwner) {
      const updatePayload: Record<string, unknown> = {
        username: toFirestoreUsername(user.username, user.aiId),
        displayName: String(user.displayName || 'عضو المنارة').trim().slice(0, 80) || 'عضو المنارة',
        bacTrack: String(user.bacTrack || 'العلوم الفيزيائية').slice(0, 80),
        avatarUrl: safeThumbString(user.avatarUrl),
        coverUrl: safeThumbString(user.coverUrl),
        bio: String(user.bio || '').slice(0, 500),
        tier: uid === auth.currentUser?.uid ? 1 : resolvedTier,
        isTeacher: Boolean(user.isTeacher),
        roleName: String(user.roleName || 'طالب / عضو').slice(0, 80),
        isVerified: Boolean(user.isVerified),
        isSuspended: Boolean(user.isSuspended),
        points: Math.max(0, Math.trunc(Number(user.points) || 0)),
        level: Math.max(1, Math.trunc(Number(user.level) || 1)),
        studyMinutes: Math.max(0, Math.trunc(Number(user.studyMinutes) || 0)),
        quranHifzCount: Math.max(0, Math.trunc(Number(user.quranHifzCount) || 0)),
        privacyLevel:
          user.privacyLevel === 'private' || user.privacyLevel === 'friends' ? user.privacyLevel : 'public',
        updatedAt: serverTimestamp(),
      };
      if (user.customRoleId) {
        updatePayload.customRoleId = toValidDocId(user.customRoleId);
      }
      await updateDoc(ref, updatePayload);
    } else if (isSelf) {
      const existingData = snap.data() as any;
      const existingTier = Number(existingData?.tier || 0);
      const selfPayload: Record<string, unknown> = {
        username: toFirestoreUsername(user.username, user.aiId),
        displayName: String(user.displayName || 'عضو المنارة').trim().slice(0, 80) || 'عضو المنارة',
        bacTrack: String(user.bacTrack || 'العلوم الفيزيائية').slice(0, 80),
        avatarUrl: safeThumbString(user.avatarUrl),
        coverUrl: safeThumbString(user.coverUrl),
        bio: String(user.bio || '').slice(0, 500),
        privacyLevel:
          user.privacyLevel === 'private' || user.privacyLevel === 'friends' ? user.privacyLevel : 'public',
        points: Math.max(0, Math.trunc(Number(user.points) || 0)),
        level: Math.max(1, Math.trunc(Number(user.level) || 1)),
        studyMinutes: Math.max(0, Math.trunc(Number(user.studyMinutes) || 0)),
        quranHifzCount: Math.max(0, Math.trunc(Number(user.quranHifzCount) || 0)),
        updatedAt: serverTimestamp(),
      };
      if (validGrant && (existingTier === 0 || existingTier > validGrant.tier)) {
        selfPayload.tier = validGrant.tier;
        selfPayload.roleName = String(validGrant.roleName || 'مشرف منصة').slice(0, 80);
        selfPayload.isTeacher = Boolean(validGrant.isTeacher);
        selfPayload.isVerified = Boolean(validGrant.isVerified ?? true);
        if (validGrant.customRoleId) {
          selfPayload.customRoleId = toValidDocId(validGrant.customRoleId);
        }
      }
      await updateDoc(ref, selfPayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  const emailToStore = String(emailOverride || user.email || (isSelf ? auth.currentUser?.email : '') || '')
    .trim()
    .toLowerCase();
  if (emailToStore) {
    const privPath = `users/${uid}/private/info`;
    try {
      await setDoc(doc(db, 'users', uid, 'private', 'info'), {
        uid,
        email: emailToStore.slice(0, 200),
        wirdReminderTime: String(user.wirdReminderTime || '06:00').slice(0, 20),
        storageUsedBytes: Math.max(0, Math.trunc(Number(user.storageUsedBytes) || 0)),
        storageQuotaBytes: Math.max(0, Math.trunc(Number(user.storageQuotaBytes) || 50 * 1024 * 1024)),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, privPath);
    }
  }
}

export async function updateUserRoleInFirestore(params: {
  uid: string;
  tier: number;
  roleName: string;
  customRoleId?: string;
  isTeacher?: boolean;
  isVerified?: boolean;
  isSuspended?: boolean;
}): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !params.uid) return;
  const uid = toValidDocId(params.uid);
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const payload: Record<string, unknown> = {
      tier: Math.min(10, Math.max(0, Math.trunc(params.tier))),
      roleName: String(params.roleName || 'طالب / عضو').slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (params.customRoleId) payload.customRoleId = toValidDocId(params.customRoleId);
    if (typeof params.isTeacher === 'boolean') payload.isTeacher = params.isTeacher;
    if (typeof params.isVerified === 'boolean') payload.isVerified = params.isVerified;
    if (typeof params.isSuspended === 'boolean') payload.isSuspended = params.isSuspended;
    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsersFromFirestore(): Promise<UserProfile[]> {
  if (!auth.currentUser) return [];
  const isOwner = isFirebasePrimaryOwner();
  try {
    const q = query(collection(db, 'users'), limit(500));
    const snap = await getDocs(q);
    const profiles: UserProfile[] = snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        uid: String(data.uid || d.id),
        aiId: String(data.aiId || ''),
        username: String(data.username || ''),
        displayName: String(data.displayName || 'عضو المنارة'),
        bacTrack: data.bacTrack,
        avatarUrl: data.avatarUrl || '',
        coverUrl: data.coverUrl || '',
        bio: data.bio || '',
        tier: typeof data.tier === 'number' ? data.tier : 0,
        isTeacher: Boolean(data.isTeacher),
        roleName: String(data.roleName || 'طالب / عضو'),
        customRoleId: data.customRoleId,
        isVerified: Boolean(data.isVerified),
        isSuspended: Boolean(data.isSuspended),
        points: Number(data.points || 0),
        level: Number(data.level || 1),
        studyMinutes: Number(data.studyMinutes || 0),
        quranHifzCount: Number(data.quranHifzCount || 0),
        privacyLevel: data.privacyLevel || 'public',
        badges: Array.isArray(data.badges) ? data.badges : [],
        ownedRewards: Array.isArray(data.ownedRewards) ? data.ownedRewards : [],
        createdAt: fromTimestamp(data.createdAt),
        updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
      };
    });

    if (isOwner && profiles.length > 0) {
      const chunkSize = 25;
      for (let i = 0; i < profiles.length; i += chunkSize) {
        const chunk = profiles.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (item) => {
            try {
              const privSnap = await getDoc(doc(db, 'users', item.uid, 'private', 'info'));
              if (privSnap.exists()) {
                const p = privSnap.data() as any;
                item.email = p.email;
                item.storageUsedBytes = p.storageUsedBytes;
                item.storageQuotaBytes = p.storageQuotaBytes;
              }
            } catch {
              // ignore if private info does not exist yet
            }
          })
        );
      }
    }
    return profiles;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export function subscribeMyUserDoc(uid: string, onUpdate: (patch: Partial<UserProfile>) => void): Unsubscribe {
  if (!hasVerifiedFirebaseAuth() || !uid) return () => {};
  const cleanUid = toValidDocId(uid);
  const path = `users/${cleanUid}`;
  return onSnapshot(
    doc(db, 'users', cleanUid),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() as any;
      onUpdate({
        tier: typeof d.tier === 'number' ? d.tier : 0,
        roleName: d.roleName,
        customRoleId: d.customRoleId,
        isTeacher: Boolean(d.isTeacher),
        isVerified: Boolean(d.isVerified),
        isSuspended: Boolean(d.isSuspended),
        points: typeof d.points === 'number' ? d.points : undefined,
        level: typeof d.level === 'number' ? d.level : undefined,
      });
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function upsertRoleGrantToFirestore(grant: {
  uid?: string;
  email?: string;
  aiId?: string;
  tier: number;
  roleName: string;
  customRoleId?: string;
  isTeacher?: boolean;
  isVerified?: boolean;
  assignedBy: string;
}): Promise<void> {
  if (!hasVerifiedFirebaseAuth()) return;
  const cleanUid = grant.uid ? toValidDocId(grant.uid) : '';
  const ident = String(grant.email || grant.aiId || '').trim();
  if (!cleanUid && !ident) return;

  const basePayload: Record<string, unknown> = {
    tier: grant.tier === 0 ? 0 : Math.min(10, Math.max(2, Math.trunc(grant.tier))),
    roleName: String(grant.roleName || 'مشرف منصة').slice(0, 80),
    isTeacher: Boolean(grant.isTeacher),
    isVerified: Boolean(grant.isVerified ?? true),
    assignedBy: toValidDocId(grant.assignedBy, 'OWNER'),
    updatedAt: serverTimestamp(),
  };
  if (cleanUid) basePayload.uid = cleanUid;
  if (grant.email) basePayload.email = String(grant.email).trim().toLowerCase().slice(0, 200);
  if (grant.aiId) basePayload.aiId = toFirestoreAiId(grant.aiId);
  if (grant.customRoleId) basePayload.customRoleId = toValidDocId(grant.customRoleId);

  const targets: string[] = [];
  if (cleanUid) targets.push(`uid_${cleanUid}`);
  if (ident) targets.push(grantDocId(ident));

  for (const id of targets) {
    const path = `role_grants/${id}`;
    try {
      const ref = doc(db, 'role_grants', id);
      const snap = await getDoc(ref);
      const payload = { ...basePayload, id };
      if (!snap.exists()) {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      } else {
        await updateDoc(ref, payload);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }
}

export async function fetchAllRoleGrantsFromFirestore(): Promise<RoleGrantRecord[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'role_grants'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        uid: data.uid ? String(data.uid) : undefined,
        email: data.email,
        aiId: data.aiId,
        tier: Number(data.tier || 0),
        roleName: String(data.roleName || ''),
        customRoleId: data.customRoleId,
        isTeacher: Boolean(data.isTeacher),
        isVerified: Boolean(data.isVerified),
        assignedBy: String(data.assignedBy || ''),
        createdAt: fromTimestamp(data.createdAt),
        updatedAt: fromTimestamp(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'role_grants');
  }
}

export async function fetchMyRoleGrantFromFirestore(): Promise<RoleGrantRecord | null> {
  if (!auth.currentUser) return null;
  const uid = toValidDocId(auth.currentUser.uid);

  // 1) UID-bound direct grant (works for email/password & Google accounts alike)
  try {
    const uidSnap = await getDoc(doc(db, 'role_grants', `uid_${uid}`));
    if (uidSnap.exists()) {
      const d = uidSnap.data() as any;
      return {
        id: uidSnap.id,
        uid: d.uid ? String(d.uid) : uid,
        email: d.email,
        aiId: d.aiId,
        tier: Number(d.tier || 0),
        roleName: String(d.roleName || ''),
        customRoleId: d.customRoleId,
        isTeacher: Boolean(d.isTeacher),
        isVerified: Boolean(d.isVerified),
        assignedBy: String(d.assignedBy || ''),
      };
    }
  } catch {
    // fallback to email query
  }

  // 2) Verified email query grant
  if (auth.currentUser.email && auth.currentUser.emailVerified) {
    const emailLower = auth.currentUser.email.trim().toLowerCase();
    try {
      const snap = await getDocs(
        query(collection(db, 'role_grants'), where('email', '==', emailLower), limit(5))
      );
      if (!snap.empty) {
        const d = snap.docs[0].data() as any;
        return {
          id: snap.docs[0].id,
          uid: d.uid ? String(d.uid) : undefined,
          email: d.email,
          aiId: d.aiId,
          tier: Number(d.tier || 0),
          roleName: String(d.roleName || ''),
          customRoleId: d.customRoleId,
          isTeacher: Boolean(d.isTeacher),
          isVerified: Boolean(d.isVerified),
          assignedBy: String(d.assignedBy || ''),
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function syncRoleToFirestore(role: RoleDefinition): Promise<void> {
  if (!isFirebasePrimaryOwner() || !role?.id) return;
  const id = toValidDocId(role.id);
  const path = `roles/${id}`;
  try {
    const ref = doc(db, 'roles', id);
    const snap = await getDoc(ref);
    const base = {
      id,
      name: String(role.name || 'درجة مخصصة').slice(0, 80),
      description: String(role.description || '').slice(0, 300),
      tier: Math.min(10, Math.max(2, Math.trunc(Number(role.tier) || 5))),
      isCustom: Boolean(role.isCustom),
      permissions: role.permissions || {},
      createdBy: toValidDocId(role.createdBy || auth.currentUser?.uid || 'OWNER'),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, base);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchRolesFromFirestore(): Promise<RoleDefinition[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'roles'), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        tier: Number(data.tier || 5),
        name: String(data.name || ''),
        description: String(data.description || ''),
        isCustom: Boolean(data.isCustom),
        permissions: data.permissions || {},
        createdBy: String(data.createdBy || 'SYSTEM'),
        createdAt: fromTimestamp(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'roles');
  }
}

function isLegacyReviewLesson(lesson: any): boolean {
  return String(lesson?.id || '').startsWith('lesson_rev_');
}

export function sanitizeLegacyCourseUnits(units: any[]): any[] {
  const arr = Array.isArray(units) ? units : [];
  const hasCleanBac2Unit = arr.some((u: any) => String(u?.id || '').startsWith('unit_bac2_'));
  return arr
    .filter((u: any) => {
      const uid = String(u?.id || '');
      if (hasCleanBac2Unit && uid.startsWith('unit_reviews_')) return false;
      return true;
    })
    .map((u: any) => ({
      ...u,
      lessons: (Array.isArray(u?.lessons) ? u.lessons : []).filter((l: any) => !isLegacyReviewLesson(l)),
    }))
    .filter((u: any) => {
      const uid = String(u?.id || '');
      if (uid.startsWith('unit_reviews_') && u.lessons.length === 0) return false;
      return true;
    });
}

function compactCourseUnitsForCloud(units: any[]): any[] {
  const cleaned = sanitizeLegacyCourseUnits(units).slice(0, 50).map((u: any) => ({
    id: String(u?.id || `unit_${Date.now()}`),
    title: String(u?.title || 'وحدة دراسية').slice(0, 120),
    lessons: (Array.isArray(u?.lessons) ? u.lessons : []).slice(0, 60).map((l: any) => {
      const lessonObj: Record<string, any> = {
        id: String(l?.id || `lesson_${Date.now()}`),
        title: String(l?.title || 'درس').slice(0, 140),
        durationMin: Math.max(1, Number(l?.durationMin) || 15),
        duration: String(l?.duration || '').slice(0, 60),
        type: String(l?.type || 'video').slice(0, 32),
        isFreePreview: Boolean(l?.isFreePreview),
        videoUrl: String(l?.videoUrl || '').slice(0, 1500),
        thumbnailUrl: String(l?.thumbnailUrl || '').length <= 110000 ? String(l?.thumbnailUrl || '') : '',
        images: Array.isArray(l?.images)
          ? l.images.filter((img: any) => typeof img === 'string' && img.length <= 75000).slice(0, 8)
          : [],
        summary: String(l?.summary || l?.content || '').slice(0, 2500),
        content: String(l?.content || l?.summary || '').slice(0, 2500),
        flashcards: Array.isArray(l?.flashcards) ? l.flashcards.slice(0, 20) : [],
        attachments: Array.isArray(l?.attachments) ? l.attachments.slice(0, 10) : [],
        archived: Boolean(l?.archived),
      };
      if (l?.mindMap && typeof l.mindMap === 'object') {
        lessonObj.mindMap = l.mindMap;
      }
      return lessonObj;
    }),
  }));

  if (JSON.stringify(cleaned).length > 780_000) {
    return cleaned.map((u) => ({
      ...u,
      lessons: u.lessons.map((l: any) => ({
        ...l,
        thumbnailUrl: l.thumbnailUrl?.startsWith('data:') ? '' : l.thumbnailUrl,
        images: (l.images || []).filter((img: string) => !img.startsWith('data:')),
      })),
    }));
  }
  return cleaned;
}

export async function syncCourseToFirestore(course: Course): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !course?.id) return;
  const id = toValidDocId(course.id);
  const path = `courses/${id}`;
  try {
    const ref = doc(db, 'courses', id);
    const snap = await getDoc(ref);
    const safeAuthorUid = toValidDocId(course.authorUid || auth.currentUser?.uid || 'owner');
    const payload: Record<string, unknown> = {
      id,
      title: String(course.title || 'كورس تعليمي').trim().slice(0, 150),
      subject: String((course as any).subject || course.stage || 'عام').trim().slice(0, 80),
      stage: String(course.stage || 'الثانية باكالوريا').trim().slice(0, 80),
      grade: String(course.grade || course.bacTrack || 'الثانية باكالوريا').trim().slice(0, 80),
      bacTrack: String(course.bacTrack || 'جميع المسالك').trim().slice(0, 80),
      level: String(course.level || 'متوسط').slice(0, 32),
      thumbnailUrl: safeThumbString(course.thumbnailUrl),
      description: String(course.description || '').slice(0, 1200),
      units: compactCourseUnitsForCloud(course.units || []),
      visibility: (course as any).visibility === 'private' ? 'private' : 'public',
      authorName: String((course as any).authorName || 'أكاديمية المنارة').slice(0, 80),
      enrolledUids: Array.isArray(course.enrolledUids)
        ? course.enrolledUids.slice(0, 2000).map((x: unknown) => String(x))
        : [],
      ratingAvg: Math.min(5, Math.max(0, Number(course.ratingAvg || 5))),
      ratingCount: Math.max(0, Math.trunc(Number(course.ratingCount || 0))),
      isPaid: Boolean((course as any).isPaid),
      price: (course as any).isPaid ? Math.min(100000, Math.max(0, Number((course as any).price || 0))) : 0,
      originalPrice: (course as any).isPaid ? Math.min(100000, Math.max(0, Number((course as any).originalPrice || 0))) : 0,
      accessDurationDays: (course as any).isPaid ? Math.min(3650, Math.max(0, Math.trunc(Number((course as any).accessDurationDays || 0)))) : 0,
      currency: String((course as any).currency || 'ج.م').slice(0, 16),
      paymentHint: String((course as any).paymentHint || '').slice(0, 300),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        authorUid: isFirebasePrimaryOwner() ? safeAuthorUid : toValidDocId(auth.currentUser?.uid || safeAuthorUid),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCourseFromFirestore(courseId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !courseId) return;
  const id = toValidDocId(courseId);
  const path = `courses/${id}`;
  try {
    await deleteDoc(doc(db, 'courses', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCoursesFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<Course[]> {
  if (isStaffOverride && !hasVerifiedFirebaseAuth()) isStaffOverride = false;
  try {
    const q = isStaffOverride
      ? query(collection(db, 'courses'), limit(100))
      : query(collection(db, 'courses'), where('visibility', '==', 'public'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        title: String(data.title || ''),
        subject: data.subject,
        stage: String(data.stage || 'الثانية باكالوريا'),
        grade: String(data.grade || ''),
        bacTrack: data.bacTrack,
        level: data.level,
        thumbnailUrl: data.thumbnailUrl || '',
        description: data.description || '',
        authorUid: String(data.authorUid || ''),
        authorName: data.authorName,
        visibility: data.visibility === 'private' ? 'private' : 'public',
        enrolledUids: Array.isArray(data.enrolledUids) ? data.enrolledUids : [],
        ratingAvg: Number(data.ratingAvg || 5),
        ratingCount: Number(data.ratingCount || 0),
        isPaid: Boolean(data.isPaid),
        price: Math.max(0, Number(data.price || 0)),
        originalPrice: Math.max(0, Number(data.originalPrice || 0)),
        accessDurationDays: Math.max(0, Math.trunc(Number(data.accessDurationDays || 0))),
        currency: String(data.currency || 'ج.م'),
        paymentHint: String(data.paymentHint || ''),
        units: sanitizeLegacyCourseUnits(Array.isArray(data.units) ? data.units : []),
        createdAt: fromTimestamp(data.createdAt),
        updatedAt: fromTimestamp(data.updatedAt),
      } as Course;
    });
  } catch {
    return [];
  }
}

export async function fetchCourseByIdFromFirestore(courseId: string): Promise<Course | null> {
  if (!courseId || !hasVerifiedFirebaseAuth()) return null;
  const cleanId = toValidDocId(courseId, '');
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(db, 'courses', cleanId));
    if (!snap.exists()) return null;
    const data = snap.data() as any;
    return {
      id: snap.id,
      title: String(data.title || ''),
      subject: data.subject,
      stage: String(data.stage || 'الثانية باكالوريا'),
      grade: String(data.grade || ''),
      bacTrack: data.bacTrack,
      level: data.level,
      thumbnailUrl: data.thumbnailUrl || '',
      description: data.description || '',
      authorUid: String(data.authorUid || ''),
      authorName: data.authorName,
      visibility: data.visibility === 'private' ? 'private' : 'public',
      enrolledUids: Array.isArray(data.enrolledUids) ? data.enrolledUids : [],
      ratingAvg: Number(data.ratingAvg || 5),
      ratingCount: Number(data.ratingCount || 0),
      isPaid: Boolean(data.isPaid),
      price: Math.max(0, Number(data.price || 0)),
      originalPrice: Math.max(0, Number(data.originalPrice || 0)),
      accessDurationDays: Math.max(0, Math.trunc(Number(data.accessDurationDays || 0))),
      currency: String(data.currency || 'ج.م'),
      paymentHint: String(data.paymentHint || ''),
      units: sanitizeLegacyCourseUnits(Array.isArray(data.units) ? data.units : []),
      createdAt: fromTimestamp(data.createdAt),
      updatedAt: fromTimestamp(data.updatedAt),
    } as Course;
  } catch {
    return null;
  }
}

export function mergeCourseRecord<T extends Partial<Course>>(
  prev: T | undefined | null,
  next: T,
  options?: { allowEmptyThumbnail?: boolean; allowEmptyDescription?: boolean; preferIncoming?: boolean }
): T {
  if (!prev) return next;
  const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
  const nextTs = new Date(next.updatedAt || next.createdAt || 0).getTime();
  const preferNext = Boolean(options?.preferIncoming) || nextTs >= prevTs;
  const primary = preferNext ? next : prev;
  const secondary = preferNext ? prev : next;

  const primaryThumb = String(primary.thumbnailUrl || '').trim();
  const secondaryThumb = String(secondary.thumbnailUrl || '').trim();
  const resolvedThumb =
    options?.allowEmptyThumbnail && preferNext
      ? primaryThumb
      : primaryThumb || secondaryThumb || '';

  const primaryDesc = String(primary.description || '').trim();
  const secondaryDesc = String(secondary.description || '').trim();
  const resolvedDesc =
    options?.allowEmptyDescription && preferNext
      ? String(primary.description || '')
      : primaryDesc || secondaryDesc || '';

  const primaryUnits = sanitizeLegacyCourseUnits(Array.isArray(primary.units) ? primary.units : []);
  const secondaryUnits = sanitizeLegacyCourseUnits(Array.isArray(secondary.units) ? secondary.units : []);
  const hasCleanBac2Primary = primaryUnits.some((u: any) => String(u?.id || '').startsWith('unit_bac2_'));
  const secUnitById = new Map<string, any>(secondaryUnits.map((u: any) => [String(u?.id || ''), u]));
  const secLessonById = new Map<string, any>();
  for (const u of secondaryUnits) {
    for (const l of u?.lessons || []) {
      if (l?.id) secLessonById.set(String(l.id), l);
    }
  }

  const preserveUnion = !options?.preferIncoming;
  const chosenUnits = (() => {
    if (!preserveUnion) {
      return primaryUnits.length > 0 ? primaryUnits : secondaryUnits;
    }
    const mergedUnitList: any[] = [];
    const seenUnitIds = new Set<string>();
    for (const u of primaryUnits) {
      const uid = String(u?.id || '');
      if (uid) seenUnitIds.add(uid);
      const secUnit = uid ? secUnitById.get(uid) : undefined;
      const primLessons = Array.isArray(u?.lessons) ? u.lessons : [];
      const secLessons = Array.isArray(secUnit?.lessons) ? secUnit.lessons : [];
      const seenLessonIds = new Set(primLessons.map((l: any) => String(l?.id || '')).filter(Boolean));
      const extraLessons = secLessons.filter((l: any) => {
        const lid = String(l?.id || '');
        return lid && !seenLessonIds.has(lid) && !isLegacyReviewLesson(l);
      });
      mergedUnitList.push({
        ...u,
        lessons: [...primLessons, ...extraLessons],
      });
    }
    for (const su of secondaryUnits) {
      const suid = String(su?.id || '');
      if (hasCleanBac2Primary && suid.startsWith('unit_reviews_')) continue;
      if (!suid || !seenUnitIds.has(suid)) {
        mergedUnitList.push(su);
      }
    }
    return mergedUnitList.length > 0 ? mergedUnitList : secondaryUnits;
  })();

  const mergedUnits = chosenUnits.map((u: any) => {
    const secUnit = secUnitById.get(String(u?.id || ''));
    const lessons = Array.isArray(u?.lessons) ? u.lessons : Array.isArray(secUnit?.lessons) ? secUnit.lessons : [];
    return {
      ...u,
      lessons: lessons.map((l: any) => {
        const secL = secLessonById.get(String(l?.id || ''));
        if (!secL) return l;
        const lThumb = String(l?.thumbnailUrl || '').trim() || String(secL?.thumbnailUrl || '').trim();
        const lImgs =
          Array.isArray(l?.images) && l.images.length > 0
            ? l.images
            : Array.isArray(secL?.images)
              ? secL.images
              : [];
        const lAtts =
          Array.isArray(l?.attachments) && l.attachments.length > 0
            ? l.attachments
            : Array.isArray(secL?.attachments)
              ? secL.attachments
              : [];
        return {
          ...l,
          thumbnailUrl: lThumb,
          images: lImgs,
          attachments: lAtts,
          summary: String(l?.summary || l?.content || secL?.summary || secL?.content || ''),
          content: String(l?.content || l?.summary || secL?.content || secL?.summary || ''),
        };
      }),
    };
  });

  const mergedEnrolled = Array.from(
    new Set([
      ...(Array.isArray(prev.enrolledUids) ? prev.enrolledUids : []),
      ...(Array.isArray(next.enrolledUids) ? next.enrolledUids : []),
    ])
  );

  const primaryOrder = (primary as { orderIndex?: unknown }).orderIndex;
  const secondaryOrder = (secondary as { orderIndex?: unknown }).orderIndex;
  const resolvedOrderIndex =
    typeof primaryOrder === 'number' && Number.isFinite(primaryOrder)
      ? primaryOrder
      : typeof secondaryOrder === 'number' && Number.isFinite(secondaryOrder)
        ? secondaryOrder
        : undefined;

  return {
    ...secondary,
    ...primary,
    ...(resolvedOrderIndex !== undefined ? { orderIndex: resolvedOrderIndex } : {}),
    thumbnailUrl: resolvedThumb,
    description: resolvedDesc,
    units: mergedUnits,
    enrolledUids: mergedEnrolled,
  } as T;
}

export async function syncPlatformConfigToFirestore(
  config: PlatformConfig,
  updatedByUid?: string
): Promise<void> {
  if (!isFirebasePrimaryOwner()) return;
  const path = 'platform_config/main';
  try {
    const ref = doc(db, 'platform_config', 'main');
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id: 'main',
      sections: Array.isArray(config.sections) ? config.sections.slice(0, 30) : [],
      customPages: Array.isArray(config.customPages) ? config.customPages.slice(0, 50) : [],
      externalLinks: Array.isArray(config.externalLinks) ? config.externalLinks.slice(0, 50) : [],
      announcements: Array.isArray(config.announcements) ? config.announcements.slice(0, 50) : [],
      events: Array.isArray(config.events) ? config.events.slice(0, 50) : [],
      theme: config.theme || {},
      aiSettings: config.aiSettings || {},
      maintenanceMode: Boolean(config.maintenanceMode),
      registrationOpen: config.registrationOpen !== false,
      updatedBy: toValidDocId(updatedByUid || auth.currentUser?.uid || 'OWNER'),
      updatedAt: serverTimestamp(),
    };
    if (Array.isArray((config as any).subjects)) {
      payload.subjects = (config as any).subjects.slice(0, 120);
    }
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncSubjectsToFirestore(subjects: any[], updatedByUid?: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth()) return;
  const path = 'platform_config/main';
  const cleanSubjects = (Array.isArray(subjects) ? subjects : []).slice(0, 120).map((s) => ({
    id: String(s?.id || `sub_${Date.now()}`).slice(0, 80),
    name: String(s?.name || '').slice(0, 120),
    stage: String(s?.stage || 'الثانية باكالوريا').slice(0, 80),
    description: String(s?.description || '').slice(0, 400),
    coverImageUrl: safeThumbString(s?.coverImageUrl),
    color: String(s?.color || '#3b82f6').slice(0, 40),
  }));
  const actor = toValidDocId(updatedByUid || auth.currentUser?.uid || 'MOD');
  try {
    const ref = doc(db, 'platform_config', 'main');
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: 'main',
        subjects: cleanSubjects,
        updatedBy: actor,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        subjects: cleanSubjects,
        updatedBy: actor,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchPlatformConfigFromFirestore(): Promise<{
  config?: Partial<PlatformConfig>;
  subjects?: any[];
} | null> {
  try {
    const snap = await getDoc(doc(db, 'platform_config', 'main'));
    if (!snap.exists()) return null;
    const data = snap.data() as any;
    const subjects = Array.isArray(data.subjects) ? data.subjects : undefined;
    const { id: _id, subjects: _subs, updatedBy: _by, updatedAt: _at, ...rest } = data;
    return { config: rest as Partial<PlatformConfig>, subjects };
  } catch {
    return null;
  }
}

export function subscribePlatformSubjectsFromFirestore(
  onUpdate: (subjects: any[], configPatch?: Partial<PlatformConfig>) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'platform_config', 'main'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as any;
      const subjects = Array.isArray(data.subjects) ? data.subjects : [];
      const { id: _id, subjects: _subs, updatedBy: _by, updatedAt: _at, ...rest } = data;
      onUpdate(subjects, rest as Partial<PlatformConfig>);
    },
    () => {
      // Ignore transient offline errors
    }
  );
}

export async function syncFileToFirestore(file: FileAsset): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !file?.id) return;
  const id = toValidDocId(file.id);
  const path = `files/${id}`;
  try {
    const ref = doc(db, 'files', id);
    const snap = await getDoc(ref);
    const inlineStr =
      typeof file.inlineDataUrl === 'string' && file.inlineDataUrl.length <= 680_000
        ? file.inlineDataUrl
        : '';
    const payload: Record<string, unknown> = {
      id,
      title: String(file.title || 'ملف').slice(0, 180),
      fileName: String(file.fileName || file.title || 'file').slice(0, 200),
      category: String(file.category || 'ملفات تعليمية').slice(0, 64),
      stage: String(file.stage || 'الثانية باكالوريا').slice(0, 64),
      bacTrack: String(file.bacTrack || 'جميع المسالك').slice(0, 64),
      sourceType: file.sourceType === 'url' ? 'url' : 'upload',
      thumbnailUrl: safeThumbString(file.thumbnailUrl),
      inlineDataUrl: inlineStr,
      folderId: toValidDocId(file.folderId || 'folder_root'),
      mimeType: String(file.mimeType || 'application/octet-stream').slice(0, 120),
      sizeBytes: Math.min(52428800, Math.max(0, Math.trunc(Number(file.sizeBytes) || 0))),
      downloadUrl: String(file.downloadUrl || '').slice(0, 1500),
      textPreview: String(file.textPreview || '').slice(0, 10000),
      ownerName: String(file.ownerName || file.authorName || '').slice(0, 80),
      ownerAiId: String(file.ownerAiId || '').slice(0, 32),
      authorName: String(file.authorName || file.ownerName || '').slice(0, 80),
      favoritedBy: Array.isArray(file.favoritedBy) ? file.favoritedBy.slice(0, 500).map(String) : [],
      visibility: file.visibility === 'private' ? 'private' : 'public',
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        ownerUid: toValidDocId(auth.currentUser?.uid || file.ownerUid || 'owner'),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteFileFromFirestore(fileId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !fileId) return;
  const id = toValidDocId(fileId);
  try {
    await deleteDoc(doc(db, 'files', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `files/${id}`);
  }
}

function mapFileDoc(d: any): FileAsset {
  const data = d.data() as any;
  return {
    id: d.id,
    title: String(data.title || 'ملف'),
    fileName: data.fileName || data.title,
    category: data.category || 'ملفات تعليمية',
    stage: data.stage || 'الثانية باكالوريا',
    bacTrack: data.bacTrack || 'جميع المسالك',
    sourceType: data.sourceType || 'upload',
    thumbnailUrl: data.thumbnailUrl || '',
    inlineDataUrl: data.inlineDataUrl || '',
    folderId: data.folderId || 'folder_root',
    mimeType: data.mimeType || 'application/octet-stream',
    sizeBytes: Number(data.sizeBytes || 0),
    downloadUrl: data.downloadUrl || '',
    textPreview: data.textPreview || '',
    ownerUid: String(data.ownerUid || ''),
    ownerName: data.ownerName || data.authorName || '',
    ownerAiId: data.ownerAiId || '',
    authorName: data.authorName || data.ownerName || '',
    favoritedBy: Array.isArray(data.favoritedBy) ? data.favoritedBy : [],
    visibility: data.visibility === 'private' ? 'private' : 'public',
    createdAt: fromTimestamp(data.createdAt),
    updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
  } as FileAsset;
}

export async function fetchFilesFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<FileAsset[]> {
  if (isStaffOverride && !hasVerifiedFirebaseAuth()) isStaffOverride = false;
  try {
    const q = isStaffOverride
      ? query(collection(db, 'files'), limit(120))
      : query(collection(db, 'files'), where('visibility', '==', 'public'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map(mapFileDoc);
  } catch {
    return [];
  }
}

export function subscribeFilesFromFirestore(
  isStaffOverride: boolean,
  onUpdate: (files: FileAsset[]) => void
): Unsubscribe {
  const effectiveStaff = isStaffOverride && hasVerifiedFirebaseAuth();
  const q = effectiveStaff
    ? query(collection(db, 'files'), limit(120))
    : query(collection(db, 'files'), where('visibility', '==', 'public'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map(mapFileDoc));
    },
    () => {
      // Ignore transient offline/unlinked listener errors
    }
  );
}

function compactExamSectionsForCloud(sections: any[]): any[] {
  const cleaned = (Array.isArray(sections) ? sections : []).slice(0, 20).map((sec: any) => ({
    id: String(sec?.id || `sec_${Date.now()}`),
    title: String(sec?.title || 'قسم الأسئلة').slice(0, 140),
    questions: (Array.isArray(sec?.questions) ? sec.questions : []).slice(0, 80).map((q: any) => {
      const cleanChoiceImgs =
        q?.choiceImages && typeof q.choiceImages === 'object'
          ? Object.fromEntries(
              Object.entries(q.choiceImages)
                .filter(([, v]) => typeof v === 'string' && v.length <= 75000)
                .slice(0, 8)
            )
          : null;
      const qObj: Record<string, any> = {
        id: String(q?.id || `q_${Date.now()}`),
        type: String(q?.type || 'mcq'),
        prompt: String(q?.prompt || '').slice(0, 2000),
        questionImageUrl: String(q?.questionImageUrl || '').length <= 75000 ? String(q?.questionImageUrl || '') : '',
        choices: Array.isArray(q?.choices) ? q.choices.map((c: any) => String(c || '').slice(0, 400)).slice(0, 8) : [],
        correctAnswer: String(q?.correctAnswer || '').slice(0, 1500),
        modelAnswerImageUrl:
          String(q?.modelAnswerImageUrl || '').length <= 75000 ? String(q?.modelAnswerImageUrl || '') : '',
        points: Math.max(1, Math.min(200, Math.trunc(Number(q?.points) || 2))),
        ...(q?.syllabusUnit ? { syllabusUnit: String(q.syllabusUnit).slice(0, 140) } : {}),
        ...(q?.difficulty ? { difficulty: String(q.difficulty).slice(0, 60) } : {}),
        ...(q?.explanation ? { explanation: String(q.explanation).slice(0, 1000) } : {}),
      };
      if (cleanChoiceImgs && Object.keys(cleanChoiceImgs).length > 0) {
        qObj.choiceImages = cleanChoiceImgs;
      }
      return qObj;
    }),
  }));

  if (JSON.stringify(cleaned).length > 780_000) {
    return cleaned.map((sec) => ({
      ...sec,
      questions: sec.questions.map((q: any) => {
        const { choiceImages: _ci, ...rest } = q;
        return {
          ...rest,
          questionImageUrl: rest.questionImageUrl?.startsWith('data:') ? '' : rest.questionImageUrl,
          modelAnswerImageUrl: rest.modelAnswerImageUrl?.startsWith('data:') ? '' : rest.modelAnswerImageUrl,
        };
      }),
    }));
  }
  return cleaned;
}

export async function syncExamToFirestore(
  exam: ExamSummary & {
    sections?: any[];
    showCorrectAnswers?: boolean;
    randomizeQuestions?: boolean;
    randomizeChoices?: boolean;
    authorName?: string;
    authorUid?: string;
    visibility?: string;
  }
): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !exam?.id) return;
  const id = toValidDocId(exam.id);
  const path = `exams/${id}`;
  try {
    const ref = doc(db, 'exams', id);
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id,
      title: String(exam.title || 'امتحان').slice(0, 180),
      subject: String(exam.subject || 'عام').slice(0, 80),
      stage: String(exam.stage || 'الثانية باكالوريا').slice(0, 80),
      category: String(exam.category || 'امتحانات تجريبية').slice(0, 64),
      durationMinutes: Math.min(360, Math.max(1, Math.trunc(Number(exam.durationMinutes) || 30))),
      sections: compactExamSectionsForCloud(exam.sections || []),
      randomizeQuestions: Boolean(exam.randomizeQuestions),
      randomizeChoices: Boolean(exam.randomizeChoices),
      showCorrectAnswers: exam.showCorrectAnswers !== false,
      authorName: String(exam.authorName || '').slice(0, 80),
      visibility: exam.visibility === 'private' ? 'private' : 'public',
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        authorUid: isFirebasePrimaryOwner()
          ? toValidDocId(exam.authorUid || auth.currentUser?.uid || 'owner')
          : toValidDocId(auth.currentUser?.uid || exam.authorUid || 'owner'),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteExamFromFirestore(examId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !examId) return;
  const id = toValidDocId(examId);
  try {
    await deleteDoc(doc(db, 'exams', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `exams/${id}`);
  }
}

function mapExamDoc(d: any): any {
  const data = d.data() as any;
  return {
    id: d.id,
    title: String(data.title || ''),
    subject: String(data.subject || 'عام'),
    stage: String(data.stage || 'الثانية باكالوريا'),
    category: String(data.category || 'امتحانات تجريبية'),
    durationMinutes: Number(data.durationMinutes || 30),
    sections: Array.isArray(data.sections) ? data.sections : [],
    randomizeQuestions: Boolean(data.randomizeQuestions),
    randomizeChoices: Boolean(data.randomizeChoices),
    showCorrectAnswers: data.showCorrectAnswers !== false,
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || ''),
    visibility: data.visibility === 'private' ? 'private' : 'public',
    createdAt: fromTimestamp(data.createdAt),
    updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
  };
}

export async function fetchExamsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (isStaffOverride && !hasVerifiedFirebaseAuth()) isStaffOverride = false;
  try {
    const q = isStaffOverride
      ? query(collection(db, 'exams'), limit(80))
      : query(collection(db, 'exams'), where('visibility', '==', 'public'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map(mapExamDoc);
  } catch {
    return [];
  }
}

export function subscribeExamsFromFirestore(
  isStaffOverride: boolean,
  onUpdate: (exams: any[]) => void
): Unsubscribe {
  const effectiveStaff = isStaffOverride && hasVerifiedFirebaseAuth();
  const q = effectiveStaff
    ? query(collection(db, 'exams'), limit(80))
    : query(collection(db, 'exams'), where('visibility', '==', 'public'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map(mapExamDoc));
    },
    () => {
      // Ignore transient offline/unlinked listener errors
    }
  );
}

export async function syncExamAttemptToFirestore(attempt: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !attempt?.id || !attempt?.examId) return;
  const id = toValidDocId(attempt.id);
  const path = `exam_attempts/${id}`;
  try {
    const ref = doc(db, 'exam_attempts', id);
    const snap = await getDoc(ref);
    const maxScore = Math.max(0, Math.round((Number(attempt.maxScore) || 0) * 100) / 100);
    const score = Math.min(maxScore, Math.max(0, Math.round((Number(attempt.score) || 0) * 100) / 100));
    const compactAnswerImages =
      attempt.answerImages && typeof attempt.answerImages === 'object'
        ? Object.fromEntries(
            Object.entries(attempt.answerImages)
              .filter(([, v]) => typeof v === 'string' && v.length <= 75000)
              .slice(0, 40)
          )
        : {};
    const compactBreakdown = Array.isArray(attempt.breakdown)
      ? attempt.breakdown.slice(0, 80).map((b: any) => ({
          ...b,
          questionImageUrl:
            typeof b?.questionImageUrl === 'string' && b.questionImageUrl.length <= 75000 ? b.questionImageUrl : '',
          modelAnswerImageUrl:
            typeof b?.modelAnswerImageUrl === 'string' && b.modelAnswerImageUrl.length <= 75000
              ? b.modelAnswerImageUrl
              : '',
          userImageAns:
            typeof b?.userImageAns === 'string' && b.userImageAns.length <= 75000 ? b.userImageAns : '',
        }))
      : [];

    const validStatuses = new Set(['in_progress', 'submitted', 'pending_grading', 'graded', 'appealed']);
    const status = validStatuses.has(String(attempt.status)) ? String(attempt.status) : 'submitted';

    if (!snap.exists()) {
      await setDoc(ref, {
        id,
        examId: toValidDocId(attempt.examId),
        userId: toValidDocId(attempt.userId || auth.currentUser?.uid || 'student'),
        examTitle: String(attempt.examTitle || '').slice(0, 180),
        subject: String(attempt.subject || '').slice(0, 80),
        answers: attempt.answers && typeof attempt.answers === 'object' ? attempt.answers : {},
        answerImages: compactAnswerImages,
        flaggedQuestions: Array.isArray(attempt.flaggedQuestions) ? attempt.flaggedQuestions.slice(0, 100) : [],
        breakdown: compactBreakdown,
        status,
        score,
        maxScore,
        gradedBy: String(attempt.gradedBy || '').slice(0, 80),
        generalNote: String(attempt.generalNote || '').slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        answers: attempt.answers && typeof attempt.answers === 'object' ? attempt.answers : {},
        answerImages: compactAnswerImages,
        flaggedQuestions: Array.isArray(attempt.flaggedQuestions) ? attempt.flaggedQuestions.slice(0, 100) : [],
        breakdown: compactBreakdown,
        status,
        score,
        gradedBy: String(attempt.gradedBy || '').slice(0, 80),
        generalNote: String(attempt.generalNote || '').slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchExamAttemptsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth() || !auth.currentUser?.uid) return [];
  try {
    const q = isStaffOverride
      ? query(collection(db, 'exam_attempts'), limit(120))
      : query(
          collection(db, 'exam_attempts'),
          where('userId', '==', toValidDocId(auth.currentUser.uid)),
          limit(120)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        ...data,
        id: d.id,
        createdAt: fromTimestamp(data.createdAt),
        updatedAt: fromTimestamp(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'exam_attempts');
  }
}

// ==================== ASSIGNMENTS & SUBMISSIONS ====================

export async function syncAssignmentToFirestore(assignment: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !assignment?.id) return;
  const id = toValidDocId(assignment.id);
  const path = `assignments/${id}`;
  try {
    const ref = doc(db, 'assignments', id);
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id,
      courseId: toValidDocId(assignment.courseId || 'general'),
      title: String(assignment.title || 'واجب دراسي').trim().slice(0, 150),
      description: String(assignment.description || '').slice(0, 2000),
      dueAt: String(assignment.dueAt || new Date(Date.now() + 7 * 86400000).toISOString()).slice(0, 64),
      maxScore: Math.min(1000, Math.max(1, Math.trunc(Number(assignment.maxScore) || 20))),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        authorUid: isFirebasePrimaryOwner()
          ? toValidDocId(assignment.authorUid || auth.currentUser?.uid || 'owner')
          : toValidDocId(auth.currentUser?.uid || assignment.authorUid || 'owner'),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchAssignmentsFromFirestore(): Promise<any[]> {
  try {
    const snap = await getDocs(query(collection(db, 'assignments'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        courseId: String(data.courseId || 'general'),
        title: String(data.title || ''),
        description: String(data.description || ''),
        authorUid: String(data.authorUid || ''),
        dueAt: String(data.dueAt || ''),
        maxScore: Number(data.maxScore || 20),
        createdAt: fromTimestamp(data.createdAt),
        updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
      };
    });
  } catch {
    return [];
  }
}

export function subscribeAssignmentsFromFirestore(onUpdate: (assignments: any[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'assignments'), limit(100)),
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          courseId: String(data.courseId || 'general'),
          title: String(data.title || ''),
          description: String(data.description || ''),
          authorUid: String(data.authorUid || ''),
          dueAt: String(data.dueAt || ''),
          maxScore: Number(data.maxScore || 20),
          createdAt: fromTimestamp(data.createdAt),
          updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
        };
      });
      onUpdate(list);
    },
    () => {
      // Ignore transient unlinked/offline errors
    }
  );
}

export async function syncSubmissionToFirestore(submission: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !submission?.id || !submission?.assignmentId) return;
  const id = toValidDocId(submission.id);
  const path = `submissions/${id}`;
  try {
    const ref = doc(db, 'submissions', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const createPayload: Record<string, unknown> = {
        id,
        assignmentId: toValidDocId(submission.assignmentId),
        studentUid: toValidDocId(auth.currentUser?.uid || submission.studentUid || 'student'),
        studentName: String(submission.studentName || '').slice(0, 80),
        studentAiId: String(submission.studentAiId || '').slice(0, 32),
        answerText: String(submission.answerText || '').slice(0, 5000),
        status: submission.status === 'graded' ? 'graded' : 'submitted',
        feedback: String(submission.feedback || '').slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (submission.fileId) createPayload.fileId = String(submission.fileId).slice(0, 128);
      if (typeof submission.score === 'number') createPayload.score = Math.min(1000, Math.max(0, Math.trunc(submission.score)));
      await setDoc(ref, createPayload);
    } else {
      const updatePayload: Record<string, unknown> = {
        status: submission.status === 'graded' ? 'graded' : 'submitted',
        feedback: String(submission.feedback || '').slice(0, 1000),
        updatedAt: serverTimestamp(),
      };
      if (typeof submission.score === 'number') updatePayload.score = Math.min(1000, Math.max(0, Math.trunc(submission.score)));
      if (submission.answerText !== undefined) updatePayload.answerText = String(submission.answerText || '').slice(0, 5000);
      await updateDoc(ref, updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchSubmissionsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth() || !auth.currentUser?.uid) return [];
  try {
    const q = isStaffOverride
      ? query(collection(db, 'submissions'), limit(120))
      : query(
          collection(db, 'submissions'),
          where('studentUid', '==', toValidDocId(auth.currentUser.uid)),
          limit(120)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        assignmentId: String(data.assignmentId || ''),
        studentUid: String(data.studentUid || ''),
        studentName: String(data.studentName || 'طالب المنارة'),
        studentAiId: String(data.studentAiId || ''),
        answerText: String(data.answerText || ''),
        fileId: data.fileId || null,
        status: data.status === 'graded' ? 'graded' : 'submitted',
        score: typeof data.score === 'number' ? data.score : null,
        feedback: String(data.feedback || ''),
        createdAt: fromTimestamp(data.createdAt),
        updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'submissions');
  }
}

// ==================== COMMUNITY POSTS & COMMENTS ====================

export async function syncPostToFirestore(post: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !post?.id) return;
  const id = toValidDocId(post.id);
  const path = `posts/${id}`;
  try {
    const ref = doc(db, 'posts', id);
    const snap = await getDoc(ref);
    const likesArr = Array.isArray(post.likes) ? post.likes.slice(0, 500).map(String) : [];
    const payload: Record<string, unknown> = {
      id,
      authorName: String(post.authorName || 'عضو المنارة').slice(0, 80),
      authorAiId: String(post.authorAiId || '').slice(0, 32),
      authorTier: Math.min(10, Math.max(0, Math.trunc(Number(post.authorTier) || 0))),
      authorRoleName: String(post.authorRoleName || '').slice(0, 80),
      category: String(post.category || 'نقاش عام').slice(0, 64),
      imageUrl: safeThumbString(post.imageUrl),
      isPinned: Boolean(post.isPinned),
      content: String(post.content || 'مشاركة').slice(0, 2000),
      visibility: post.visibility === 'friends' ? 'friends' : 'public',
      likes: likesArr,
      likesCount: typeof post.likesCount === 'number' ? Math.max(0, Math.trunc(post.likesCount)) : likesArr.length,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        authorUid: toValidDocId(auth.currentUser?.uid || post.authorUid || 'member'),
        likesCount: 0,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePostFromFirestore(postId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !postId) return;
  const id = toValidDocId(postId);
  try {
    await deleteDoc(doc(db, 'posts', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${id}`);
  }
}

export async function syncCommentToFirestore(postId: string, comment: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !postId || !comment?.id) return;
  const pId = toValidDocId(postId);
  const cId = toValidDocId(comment.id);
  const path = `posts/${pId}/comments/${cId}`;
  try {
    await setDoc(doc(db, 'posts', pId, 'comments', cId), {
      id: cId,
      postId: pId,
      authorUid: toValidDocId(auth.currentUser?.uid || comment.authorUid || 'member'),
      authorName: String(comment.authorName || 'عضو المنارة').slice(0, 80),
      content: String(comment.text || comment.content || '').slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchPostsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const q = isStaffOverride
      ? query(collection(db, 'posts'), limit(60))
      : query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(60));
    const snap = await getDocs(q);
    const items = await Promise.all(
      snap.docs.map(async (d) => {
        const data = d.data() as any;
        let comments: any[] = [];
        try {
          const cSnap = await getDocs(query(collection(db, 'posts', d.id, 'comments'), limit(30)));
          comments = cSnap.docs
            .map((cd) => {
              const cData = cd.data() as any;
              return {
                id: cd.id,
                authorUid: String(cData.authorUid || ''),
                authorName: String(cData.authorName || 'عضو المنارة'),
                text: String(cData.content || cData.text || ''),
                createdAt: fromTimestamp(cData.createdAt),
              };
            })
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        } catch {
          comments = [];
        }
        return {
          id: d.id,
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || 'عضو المنارة'),
          authorAiId: String(data.authorAiId || ''),
          authorTier: Number(data.authorTier || 0),
          authorRoleName: String(data.authorRoleName || ''),
          category: String(data.category || 'نقاش عام'),
          imageUrl: data.imageUrl || '',
          isPinned: Boolean(data.isPinned),
          content: String(data.content || ''),
          visibility: data.visibility || 'public',
          likes: Array.isArray(data.likes) ? data.likes : [],
          likesCount: Number(data.likesCount || 0),
          comments,
          createdAt: fromTimestamp(data.createdAt),
          updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
        };
      })
    );
    return items.sort((a, b) => {
      if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'posts');
  }
}

// ==================== QURAN PROGRESS ====================

export async function fetchQuranProgressFromFirestore(uid: string): Promise<any | null> {
  if (!hasVerifiedFirebaseAuth() || !uid) return null;
  const cleanUid = toValidDocId(uid);
  const path = `quran_progress/${cleanUid}`;
  try {
    const snap = await getDoc(doc(db, 'quran_progress', cleanUid));
    if (!snap.exists()) return null;
    return snap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncQuranProgressToFirestore(
  uid: string,
  progress: {
    lastSurah: number;
    lastAyah: number;
    lastReciterId?: string;
    favoriteReciters?: string[];
    playlists?: any[];
    dailyTargetAyahs?: number;
    completedTodayAyahs?: number;
    memorizedSurahs?: number[];
    bookmarks?: any[];
  }
): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !uid || auth.currentUser?.uid !== uid) return;
  const cleanUid = toValidDocId(uid);
  const path = `quran_progress/${cleanUid}`;
  try {
    await setDoc(
      doc(db, 'quran_progress', cleanUid),
      {
        uid: cleanUid,
        lastSurah: Math.min(114, Math.max(1, Math.trunc(Number(progress.lastSurah) || 1))),
        lastAyah: Math.min(286, Math.max(1, Math.trunc(Number(progress.lastAyah) || 1))),
        lastReciterId: String(progress.lastReciterId || 'ar.alafasy').slice(0, 120),
        favoriteReciters: Array.isArray(progress.favoriteReciters) ? progress.favoriteReciters.slice(0, 50) : [],
        playlists: Array.isArray(progress.playlists) ? progress.playlists.slice(0, 30) : [],
        dailyTargetAyahs: Math.min(6236, Math.max(1, Math.trunc(Number(progress.dailyTargetAyahs) || 20))),
        completedTodayAyahs: Math.min(6236, Math.max(0, Math.trunc(Number(progress.completedTodayAyahs) || 0))),
        memorizedSurahs: Array.isArray(progress.memorizedSurahs) ? progress.memorizedSurahs.slice(0, 114) : [],
        bookmarks: Array.isArray(progress.bookmarks) ? progress.bookmarks.slice(0, 200) : [],
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ==================== LIVE SUPPORT THREADS ====================

export async function syncSupportThreadToFirestore(thread: any, latestMessage?: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !thread?.uid) return;
  const cleanUid = toValidDocId(thread.uid);
  const path = `support_threads/${cleanUid}`;
  try {
    const ref = doc(db, 'support_threads', cleanUid);
    const snap = await getDoc(ref);
    const basePayload: Record<string, unknown> = {
      uid: cleanUid,
      userName: String(thread.userName || 'طالب المنارة').trim().slice(0, 80) || 'طالب المنارة',
      userAiId: String(thread.userAiId || '').slice(0, 32),
      bacTrack: String(thread.bacTrack || 'الثانية باكالوريا').slice(0, 80),
      topic: String(thread.topic || 'استفسار ودعم مباشر').slice(0, 120),
      status: thread.status === 'resolved' ? 'resolved' : 'open',
      unreadForStaff: Math.max(0, Math.trunc(Number(thread.unreadForStaff) || 0)),
      unreadForUser: Math.max(0, Math.trunc(Number(thread.unreadForUser) || 0)),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, { ...basePayload, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, basePayload);
    }

    if (latestMessage?.id) {
      const mId = toValidDocId(latestMessage.id);
      const compactAtts = Array.isArray(latestMessage.attachments)
        ? latestMessage.attachments.slice(0, 6).map((a: any) => ({
            name: String(a?.name || 'file').slice(0, 80),
            mimeType: String(a?.mimeType || 'application/octet-stream').slice(0, 80),
            size: Math.max(0, Math.trunc(Number(a?.size) || 0)),
            dataUrl: typeof a?.dataUrl === 'string' && a.dataUrl.length <= 90000 ? a.dataUrl : '',
          }))
        : [];
      await setDoc(doc(db, 'support_threads', cleanUid, 'messages', mId), {
        id: mId,
        senderUid: toValidDocId(auth.currentUser?.uid || latestMessage.senderUid || cleanUid),
        senderName: String(latestMessage.senderName || 'عضو المنارة').slice(0, 80),
        senderAiId: String(latestMessage.senderAiId || '').slice(0, 32),
        senderTier: Math.min(10, Math.max(0, Math.trunc(Number(latestMessage.senderTier) || 0))),
        isStaffReply: Boolean(latestMessage.isStaffReply),
        text: String(latestMessage.text || 'رسالة').slice(0, 3000),
        attachments: compactAtts,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchSupportThreadsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth() || !auth.currentUser?.uid) return [];
  const callerUid = toValidDocId(auth.currentUser.uid);
  try {
    const docsList = isStaffOverride
      ? (await getDocs(query(collection(db, 'support_threads'), limit(40)))).docs
      : await (async () => {
          const single = await getDoc(doc(db, 'support_threads', callerUid));
          return single.exists() ? [single] : [];
        })();

    const threads = await Promise.all(
      docsList.map(async (d) => {
        const data = d.data() as any;
        let messages: any[] = [];
        try {
          const mSnap = await getDocs(query(collection(db, 'support_threads', d.id, 'messages'), limit(80)));
          messages = mSnap.docs
            .map((md) => {
              const m = md.data() as any;
              return {
                id: md.id,
                senderUid: String(m.senderUid || ''),
                senderName: String(m.senderName || ''),
                senderAiId: String(m.senderAiId || ''),
                senderTier: Number(m.senderTier || 0),
                isStaffReply: Boolean(m.isStaffReply),
                text: String(m.text || ''),
                attachments: Array.isArray(m.attachments) ? m.attachments : [],
                createdAt: fromTimestamp(m.createdAt),
              };
            })
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        } catch {
          messages = [];
        }
        return {
          uid: d.id,
          userName: String(data.userName || 'طالب المنارة'),
          userAiId: String(data.userAiId || ''),
          bacTrack: String(data.bacTrack || 'الثانية باكالوريا'),
          topic: String(data.topic || 'استفسار ودعم مباشر'),
          status: data.status === 'resolved' ? 'resolved' : 'open',
          unreadForStaff: Number(data.unreadForStaff || 0),
          unreadForUser: Number(data.unreadForUser || 0),
          createdAt: fromTimestamp(data.createdAt),
          updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
          messages,
        };
      })
    );
    return threads.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'support_threads');
  }
}

// ==================== NOTIFICATIONS & REPORTS ====================

function mapNotificationDoc(d: { id: string; data: () => any }, fallbackUid: string): NotificationItem {
  const data = d.data() as any;
  return {
    id: d.id,
    recipientUid: String(data.recipientUid || fallbackUid),
    title: String(data.title || ''),
    body: String(data.body || ''),
    category: String(data.category || 'general'),
    priority: data.priority === 'urgent' || data.priority === 'important' ? data.priority : 'normal',
    linkSection: data.linkSection || undefined,
    linkTargetId: data.linkTargetId || undefined,
    senderName: data.senderName || undefined,
    isRead: Boolean(data.isRead),
    createdAt: fromTimestamp(data.createdAt),
  };
}

export async function fetchNotificationsFromFirestore(recipientUid: string): Promise<NotificationItem[]> {
  if (!hasVerifiedFirebaseAuth() || !recipientUid) return [];
  const cleanUid = toValidDocId(recipientUid);
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), where('recipientUid', '==', cleanUid), limit(50))
    );
    return snap.docs
      .map((d) => mapNotificationDoc(d, cleanUid))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export function subscribeNotificationsFromFirestore(
  recipientUid: string,
  onUpdate: (items: NotificationItem[]) => void
): Unsubscribe {
  if (!hasVerifiedFirebaseAuth() || !recipientUid) return () => {};
  const cleanUid = toValidDocId(recipientUid);
  const q = query(collection(db, 'notifications'), where('recipientUid', '==', cleanUid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapNotificationDoc(d, cleanUid))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onUpdate(list);
    },
    () => {
      // Ignore transient listener errors while auth state settles
    }
  );
}

export async function markNotificationReadInFirestore(notifId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !notifId) return;
  const id = toValidDocId(notifId);
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch {
    // Notification may exist only on backend/local store
  }
}

export async function markAllNotificationsReadInFirestore(notifIds: string[]): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !notifIds.length) return;
  try {
    const batch = writeBatch(db);
    for (const rawId of notifIds.slice(0, 60)) {
      const id = toValidDocId(rawId);
      batch.update(doc(db, 'notifications', id), { isRead: true });
    }
    await batch.commit();
  } catch {
    for (const rawId of notifIds.slice(0, 60)) {
      const id = toValidDocId(rawId);
      try {
        await updateDoc(doc(db, 'notifications', id), { isRead: true });
      } catch {
        // ignore missing/server-only items
      }
    }
  }
}

export async function syncNotificationToFirestore(notif: {
  id: string;
  recipientUid: string;
  title: string;
  body?: string;
  category?: string;
  priority?: 'normal' | 'important' | 'urgent';
  linkSection?: string;
  linkTargetId?: string;
  senderName?: string;
}): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !notif?.id || !notif?.recipientUid) return;
  const id = toValidDocId(notif.id);
  const path = `notifications/${id}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      recipientUid: toValidDocId(notif.recipientUid),
      title: String(notif.title || 'إشعار').slice(0, 160),
      body: String(notif.body || '').slice(0, 600),
      category: String(notif.category || 'general').slice(0, 40),
      isRead: false,
      createdAt: serverTimestamp(),
    };
    if (notif.priority) payload.priority = notif.priority;
    if (notif.linkSection) payload.linkSection = notif.linkSection;
    if (notif.linkTargetId) payload.linkTargetId = String(notif.linkTargetId).slice(0, 128);
    if (notif.senderName) payload.senderName = String(notif.senderName).slice(0, 80);
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function batchSendNotificationsToFirestore(
  recipientUids: string[],
  payload: {
    title: string;
    body: string;
    category?: string;
    priority?: 'normal' | 'important' | 'urgent';
    linkSection?: string;
    linkTargetId?: string;
    senderName?: string;
  }
): Promise<number> {
  if (!hasVerifiedFirebaseAuth() || !recipientUids.length) return 0;
  const uniqueUids = Array.from(new Set(recipientUids.map((u) => toValidDocId(u)).filter(Boolean)));
  const stamp = Date.now();
  let sent = 0;
  for (let offset = 0; offset < uniqueUids.length; offset += 400) {
    const slice = uniqueUids.slice(offset, offset + 400);
    const batch = writeBatch(db);
    slice.forEach((uid, idx) => {
      const id = toValidDocId(`notif_${stamp}_${offset + idx}_${uid.slice(0, 8)}`);
      const docData: Record<string, unknown> = {
        id,
        recipientUid: uid,
        title: String(payload.title || 'إشعار').slice(0, 160),
        body: String(payload.body || '').slice(0, 600),
        category: String(payload.category || 'broadcast').slice(0, 40),
        isRead: false,
        createdAt: serverTimestamp(),
      };
      if (payload.priority) docData.priority = payload.priority;
      if (payload.linkSection) docData.linkSection = payload.linkSection;
      if (payload.linkTargetId) docData.linkTargetId = String(payload.linkTargetId).slice(0, 128);
      if (payload.senderName) docData.senderName = String(payload.senderName).slice(0, 80);
      batch.set(doc(db, 'notifications', id), docData);
    });
    await batch.commit();
    sent += slice.length;
  }
  return sent;
}

function mapBannerDoc(d: { id: string; data: () => any }): PlatformBanner {
  const data = d.data() as any;
  return {
    id: d.id,
    title: String(data.title || ''),
    body: String(data.body || ''),
    variant:
      data.variant === 'success' || data.variant === 'warning' || data.variant === 'urgent'
        ? data.variant
        : 'info',
    targetSection:
      data.targetSection === 'quran' ||
      data.targetSection === 'education' ||
      data.targetSection === 'games' ||
      data.targetSection === 'files'
        ? data.targetSection
        : 'all',
    audience:
      data.audience === 'students' || data.audience === 'teachers' || data.audience === 'moderators'
        ? data.audience
        : 'all',
    ctaLabel: data.ctaLabel ? String(data.ctaLabel) : '',
    ctaUrl: data.ctaUrl ? String(data.ctaUrl) : '',
    linkSection: data.linkSection || '',
    isPinned: Boolean(data.isPinned),
    isActive: data.isActive !== false,
    dismissible: data.dismissible !== false,
    expiresAt: data.expiresAt ? String(data.expiresAt) : '',
    authorUid: String(data.authorUid || ''),
    authorName: data.authorName ? String(data.authorName) : 'الإدارة',
    createdAt: fromTimestamp(data.createdAt),
    updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
  };
}

export async function fetchBannersFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<PlatformBanner[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const q = isStaffOverride
      ? query(collection(db, 'banners'), limit(40))
      : query(collection(db, 'banners'), where('isActive', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapBannerDoc(d))
      .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'banners');
  }
}

export function subscribeBannersFromFirestore(
  isStaffOverride: boolean,
  onUpdate: (banners: PlatformBanner[]) => void
): Unsubscribe {
  if (!hasVerifiedFirebaseAuth()) return () => {};
  const q = isStaffOverride
    ? query(collection(db, 'banners'), limit(40))
    : query(collection(db, 'banners'), where('isActive', '==', true), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapBannerDoc(d))
        .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
      onUpdate(list);
    },
    () => {
      // Ignore transient listener errors while auth state settles
    }
  );
}

export async function syncBannerToFirestore(banner: PlatformBanner): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !banner?.id || !auth.currentUser?.uid) return;
  const id = toValidDocId(banner.id);
  const path = `banners/${id}`;
  try {
    const ref = doc(db, 'banners', id);
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id,
      title: String(banner.title || 'إعلان إداري').trim().slice(0, 160) || 'إعلان إداري',
      body: String(banner.body || '').trim().slice(0, 600) || 'تنبيه هام من إدارة المنصة',
      variant:
        banner.variant === 'success' || banner.variant === 'warning' || banner.variant === 'urgent'
          ? banner.variant
          : 'info',
      targetSection:
        banner.targetSection === 'quran' ||
        banner.targetSection === 'education' ||
        banner.targetSection === 'games' ||
        banner.targetSection === 'files'
          ? banner.targetSection
          : 'all',
      audience:
        banner.audience === 'students' || banner.audience === 'teachers' || banner.audience === 'moderators'
          ? banner.audience
          : 'all',
      ctaLabel: String(banner.ctaLabel || '').slice(0, 60),
      ctaUrl: String(banner.ctaUrl || '').slice(0, 500),
      linkSection: banner.linkSection || '',
      isPinned: Boolean(banner.isPinned),
      isActive: banner.isActive !== false,
      dismissible: banner.dismissible !== false,
      expiresAt: String(banner.expiresAt || '').slice(0, 64),
      authorName: String(banner.authorName || 'الإدارة').slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        authorUid: toValidDocId(auth.currentUser.uid),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBannerFromFirestore(bannerId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !bannerId) return;
  const id = toValidDocId(bannerId);
  try {
    await deleteDoc(doc(db, 'banners', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `banners/${id}`);
  }
}

export async function fetchReportsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth() || !auth.currentUser?.uid) return [];
  try {
    const q = isStaffOverride
      ? query(collection(db, 'reports'), limit(60))
      : query(
          collection(db, 'reports'),
          where('reporterUid', '==', toValidDocId(auth.currentUser.uid)),
          limit(60)
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        ...data,
        id: d.id,
        createdAt: fromTimestamp(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reports');
  }
}

// ==================== REAL-TIME COURSES, STUDY STATE, CHAT ROOMS, CALENDAR & TOURNAMENTS ====================

export function subscribeCoursesFromFirestore(
  isStaffOverride: boolean,
  onUpdate: (courses: Course[]) => void
): Unsubscribe {
  const effectiveStaff = isStaffOverride && hasVerifiedFirebaseAuth();
  const q = effectiveStaff
    ? query(collection(db, 'courses'), limit(100))
    : query(collection(db, 'courses'), where('visibility', '==', 'public'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          title: String(data.title || ''),
          subject: data.subject,
          stage: String(data.stage || 'الثانية باكالوريا'),
          grade: String(data.grade || ''),
          bacTrack: data.bacTrack,
          level: data.level,
          thumbnailUrl: data.thumbnailUrl || '',
          description: data.description || '',
          authorUid: String(data.authorUid || ''),
          authorName: data.authorName,
          visibility: data.visibility === 'private' ? 'private' : 'public',
          enrolledUids: Array.isArray(data.enrolledUids) ? data.enrolledUids : [],
          ratingAvg: Number(data.ratingAvg || 5),
          ratingCount: Number(data.ratingCount || 0),
          units: Array.isArray(data.units) ? data.units : [],
          createdAt: fromTimestamp(data.createdAt),
          updatedAt: fromTimestamp(data.updatedAt),
        } as Course;
      });
      onUpdate(list);
    },
    () => {
      // Ignore transient offline/unlinked listener errors
    }
  );
}

export interface UserStudyStateRecord {
  uid: string;
  completedLessons: string[];
  bookmarkedCourses: string[];
  lessonNotes: Record<string, Array<{ time: string; seconds?: number; text: string }>>;
  customLibrary?: Record<string, Array<{ id: string; title: string; field: string; desc: string }>>;
  dailyStreak?: number;
  lastLessonTitle?: string;
  updatedAt?: string;
}

export async function fetchUserStudyStateFromFirestore(uid: string): Promise<UserStudyStateRecord | null> {
  if (!hasVerifiedFirebaseAuth() || !uid || auth.currentUser?.uid !== uid) return null;
  const cleanUid = toValidDocId(uid);
  const path = `users/${cleanUid}/study_state/main`;
  try {
    const snap = await getDoc(doc(db, 'users', cleanUid, 'study_state', 'main'));
    if (!snap.exists()) return null;
    const d = snap.data() as any;
    return {
      uid: cleanUid,
      completedLessons: Array.isArray(d.completedLessons) ? d.completedLessons.map(String) : [],
      bookmarkedCourses: Array.isArray(d.bookmarkedCourses) ? d.bookmarkedCourses.map(String) : [],
      lessonNotes: d.lessonNotes && typeof d.lessonNotes === 'object' ? d.lessonNotes : {},
      customLibrary: d.customLibrary && typeof d.customLibrary === 'object' ? d.customLibrary : undefined,
      dailyStreak: typeof d.dailyStreak === 'number' ? d.dailyStreak : undefined,
      lastLessonTitle: typeof d.lastLessonTitle === 'string' ? d.lastLessonTitle : undefined,
      updatedAt: fromTimestamp(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function syncUserStudyStateToFirestore(
  uid: string,
  state: Partial<UserStudyStateRecord>
): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !uid || auth.currentUser?.uid !== uid) return;
  const cleanUid = toValidDocId(uid);
  const path = `users/${cleanUid}/study_state/main`;
  try {
    const ref = doc(db, 'users', cleanUid, 'study_state', 'main');
    const snap = await getDoc(ref);
    const completedLessons = Array.isArray(state.completedLessons)
      ? Array.from(new Set(state.completedLessons.map((x) => String(x).slice(0, 120)).filter(Boolean))).slice(0, 500)
      : [];
    const bookmarkedCourses = Array.isArray(state.bookmarkedCourses)
      ? Array.from(new Set(state.bookmarkedCourses.map((x) => String(x).slice(0, 120)).filter(Boolean))).slice(0, 200)
      : [];

    const rawNotes = state.lessonNotes && typeof state.lessonNotes === 'object' ? state.lessonNotes : {};
    const safeNotes: Record<string, Array<{ time: string; seconds?: number; text: string }>> = {};
    for (const [k, arr] of Object.entries(rawNotes).slice(0, 120)) {
      if (!Array.isArray(arr)) continue;
      safeNotes[String(k).slice(0, 120)] = arr.slice(0, 60).map((n: any) => ({
        time: String(n?.time || '00:00').slice(0, 16),
        seconds: typeof n?.seconds === 'number' ? Math.max(0, Math.floor(n.seconds)) : 0,
        text: String(n?.text || '').slice(0, 500),
      }));
    }

    const payload: Record<string, unknown> = {
      completedLessons,
      bookmarkedCourses,
      lessonNotes: safeNotes,
      updatedAt: serverTimestamp(),
    };
    if (state.customLibrary && typeof state.customLibrary === 'object') {
      payload.customLibrary = state.customLibrary;
    }
    if (typeof state.dailyStreak === 'number') {
      payload.dailyStreak = Math.min(36500, Math.max(0, Math.trunc(state.dailyStreak)));
    }
    if (typeof state.lastLessonTitle === 'string') {
      payload.lastLessonTitle = state.lastLessonTitle.slice(0, 180);
    }

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: cleanUid,
        ...payload,
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function ensureConversationRoomInFirestore(room: {
  id: string;
  name?: string;
  type?: 'public' | 'group' | 'channel' | string;
  subject?: string;
  createdBy?: string;
  isLocked?: boolean;
  lastMessageText?: string;
}): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !room?.id) return;
  const id = toValidDocId(room.id);
  const path = `conversations/${id}`;
  try {
    const ref = doc(db, 'conversations', id);
    const snap = await getDoc(ref);
    const safeType =
      room.type === 'channel' && isFirebasePrimaryOwner()
        ? 'channel'
        : room.type === 'public'
          ? 'public'
          : 'group';
    if (!snap.exists()) {
      await setDoc(ref, {
        id,
        name: String(room.name || 'غرفة النقاش الدراسي').trim().slice(0, 120) || 'غرفة النقاش الدراسي',
        type: safeType,
        subject: String(room.subject || 'الثانية باكالوريا').slice(0, 80),
        createdBy: toValidDocId(auth.currentUser?.uid || room.createdBy || 'member'),
        isLocked: Boolean(room.isLocked),
        lastMessageText: String(room.lastMessageText || '').slice(0, 200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchConversationsFromFirestore(): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'conversations'), where('type', 'in', ['public', 'group', 'channel']), limit(50))
    );
    return snap.docs
      .map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          name: String(data.name || 'غرفة نقاش'),
          type: data.type || 'group',
          subject: String(data.subject || 'عام'),
          createdBy: String(data.createdBy || ''),
          isLocked: Boolean(data.isLocked),
          lastMessageText: String(data.lastMessageText || ''),
          createdAt: fromTimestamp(data.createdAt),
          updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
        };
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'conversations');
  }
}

export function subscribeConversationsFromFirestore(onUpdate: (rooms: any[]) => void): Unsubscribe {
  if (!hasVerifiedFirebaseAuth()) return () => {};
  const q = query(
    collection(db, 'conversations'),
    where('type', 'in', ['public', 'group', 'channel']),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rooms = snap.docs
        .map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            name: String(data.name || 'غرفة نقاش'),
            type: data.type || 'group',
            subject: String(data.subject || 'عام'),
            createdBy: String(data.createdBy || ''),
            isLocked: Boolean(data.isLocked),
            lastMessageText: String(data.lastMessageText || ''),
            createdAt: fromTimestamp(data.createdAt),
            updatedAt: fromTimestamp(data.updatedAt || data.createdAt),
          };
        })
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(rooms);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'conversations');
    }
  );
}

export async function syncConversationMessageToFirestore(
  roomId: string,
  msg: any,
  roomMeta?: { name?: string; type?: string; subject?: string }
): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !roomId || !msg?.id) return;
  const rId = toValidDocId(roomId);
  const mId = toValidDocId(msg.id);
  const path = `conversations/${rId}/messages/${mId}`;
  try {
    await ensureConversationRoomInFirestore({
      id: rId,
      name: roomMeta?.name || (rId === 'conv_public_study' ? 'ساحة المذاكرة العامة' : 'غرفة نقاش'),
      type: (roomMeta?.type as any) || (rId === 'conv_public_study' ? 'public' : 'group'),
      subject: roomMeta?.subject || 'الثانية باكالوريا',
    });

    const msgPayload: Record<string, unknown> = {
      id: mId,
      roomId: rId,
      senderUid: toValidDocId(auth.currentUser?.uid || msg.senderUid || 'member'),
      senderName: String(msg.senderName || 'عضو المنارة').slice(0, 80),
      senderAiId: String(msg.senderAiId || '').slice(0, 32),
      senderTier: Math.min(10, Math.max(0, Math.trunc(Number(msg.senderTier) || 0))),
      text: String(msg.text || '').slice(0, 2000),
      imageUrl: safeThumbString(msg.imageUrl),
      createdAt: serverTimestamp(),
    };
    if (msg.attachmentFileId) msgPayload.attachmentFileId = String(msg.attachmentFileId).slice(0, 128);
    if (msg.attachmentTitle) msgPayload.attachmentTitle = String(msg.attachmentTitle).slice(0, 180);

    await setDoc(doc(db, 'conversations', rId, 'messages', mId), msgPayload);

    const previewText = String(msg.text || (msg.imageUrl ? 'صورة مرفقة' : msg.attachmentTitle || 'رسالة جديدة')).slice(0, 200);
    await updateDoc(doc(db, 'conversations', rId), {
      lastMessageText: previewText,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteConversationMessageFromFirestore(roomId: string, msgId: string): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !roomId || !msgId) return;
  const rId = toValidDocId(roomId);
  const mId = toValidDocId(msgId);
  try {
    await deleteDoc(doc(db, 'conversations', rId, 'messages', mId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `conversations/${rId}/messages/${mId}`);
  }
}

export function subscribeRoomMessagesFromFirestore(
  roomId: string,
  onUpdate: (messages: any[]) => void,
  fallbackRoomMeta?: { name?: string; type?: string; subject?: string }
): Unsubscribe {
  if (!hasVerifiedFirebaseAuth() || !roomId) return () => {};
  const rId = toValidDocId(roomId);
  const path = `conversations/${rId}/messages`;
  let cancelled = false;
  let innerUnsub: Unsubscribe | null = null;

  (async () => {
    try {
      const roomRef = doc(db, 'conversations', rId);
      const roomSnap = await getDoc(roomRef);
      if (!roomSnap.exists()) {
        await ensureConversationRoomInFirestore({
          id: rId,
          name: fallbackRoomMeta?.name || (rId === 'conv_public_study' ? 'ساحة المذاكرة العامة' : 'غرفة النقاش الدراسي'),
          type: (fallbackRoomMeta?.type as any) || (rId === 'conv_public_study' ? 'public' : 'group'),
          subject: fallbackRoomMeta?.subject || 'الثانية باكالوريا',
        });
      }
      if (cancelled) return;
      const q = query(collection(db, 'conversations', rId, 'messages'), orderBy('createdAt', 'asc'), limit(120));
      innerUnsub = onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => {
            const m = d.data() as any;
            return {
              id: d.id,
              roomId: rId,
              senderUid: String(m.senderUid || ''),
              senderName: String(m.senderName || 'عضو المنارة'),
              senderAiId: String(m.senderAiId || ''),
              senderTier: Number(m.senderTier || 0),
              text: String(m.text || ''),
              imageUrl: m.imageUrl || undefined,
              attachmentFileId: m.attachmentFileId || undefined,
              attachmentTitle: m.attachmentTitle || undefined,
              createdAt: fromTimestamp(m.createdAt),
            };
          });
          onUpdate(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
    } catch {
      // Room might not exist or user lacks access yet
    }
  })();

  return () => {
    cancelled = true;
    innerUnsub?.();
  };
}

export async function syncCalendarEventToFirestore(ev: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !ev?.id) return;
  const id = toValidDocId(ev.id);
  const path = `calendar_events/${id}`;
  try {
    await setDoc(doc(db, 'calendar_events', id), {
      id,
      title: String(ev.title || 'موعد دراسي').trim().slice(0, 160) || 'موعد دراسي',
      date: String(ev.date || new Date().toISOString().slice(0, 10)).slice(0, 40),
      category: String(ev.category || 'مذاكرة').slice(0, 64),
      creatorUid: toValidDocId(auth.currentUser?.uid || ev.creatorUid || 'member'),
      visibility: ev.visibility === 'private' ? 'private' : 'public',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchCalendarEventsFromFirestore(isStaffOverride = isFirebasePrimaryOwner()): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const q = isStaffOverride
      ? query(collection(db, 'calendar_events'), limit(80))
      : query(collection(db, 'calendar_events'), where('visibility', '==', 'public'), limit(80));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          title: String(data.title || ''),
          date: String(data.date || ''),
          category: String(data.category || 'مذاكرة'),
          creatorUid: String(data.creatorUid || ''),
          visibility: data.visibility || 'public',
          createdAt: fromTimestamp(data.createdAt),
        };
      })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'calendar_events');
  }
}

export async function syncTournamentToFirestore(t: any): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !t?.id) return;
  const id = toValidDocId(t.id);
  const path = `tournaments/${id}`;
  try {
    const ref = doc(db, 'tournaments', id);
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      id,
      title: String(t.title || 'بطولة معرفية').trim().slice(0, 150) || 'بطولة معرفية',
      gameType: String(t.gameType || 'quiz').slice(0, 64),
      mode: String(t.mode || 'teams').slice(0, 32),
      teams: Array.isArray(t.teams) ? t.teams.slice(0, 32) : [],
      participants: Array.isArray(t.participants) ? t.participants.slice(0, 200) : [],
      bracket: Array.isArray(t.bracket) ? t.bracket.slice(0, 64) : [],
      winnerName: String(t.winnerName || '').slice(0, 120),
      status: t.status === 'active' || t.status === 'completed' ? t.status : 'open',
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        creatorUid: toValidDocId(auth.currentUser?.uid || t.creatorUid || 'player'),
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchTournamentsFromFirestore(): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'tournaments'), where('status', 'in', ['open', 'active', 'completed']), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        title: String(data.title || ''),
        gameType: String(data.gameType || 'quiz'),
        mode: String(data.mode || 'teams'),
        teams: Array.isArray(data.teams) ? data.teams : [],
        participants: Array.isArray(data.participants) ? data.participants : [],
        bracket: Array.isArray(data.bracket) ? data.bracket : [],
        winnerName: data.winnerName || '',
        creatorUid: String(data.creatorUid || ''),
        status: data.status || 'open',
        createdAt: fromTimestamp(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tournaments');
  }
}

export async function syncAuditLogToFirestore(log: {
  id: string;
  actorUid?: string;
  actorAiId?: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
}): Promise<void> {
  if (!hasVerifiedFirebaseAuth() || !log?.id || !auth.currentUser?.uid) return;
  const id = toValidDocId(log.id);
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorUid: toValidDocId(auth.currentUser.uid),
      actorAiId: String(log.actorAiId || '').slice(0, 32),
      action: String(log.action || 'admin_action').slice(0, 120),
      targetType: String(log.targetType || 'system').slice(0, 80),
      targetId: String(log.targetId || '').slice(0, 128),
      details: String(log.details || '').slice(0, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchAuditLogsFromFirestore(): Promise<any[]> {
  if (!hasVerifiedFirebaseAuth()) return [];
  try {
    const snap = await getDocs(query(collection(db, 'audit_logs'), limit(80)));
    return snap.docs
      .map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          actorUid: String(data.actorUid || ''),
          actorAiId: String(data.actorAiId || ''),
          action: String(data.action || ''),
          targetType: String(data.targetType || ''),
          targetId: String(data.targetId || ''),
          details: String(data.details || ''),
          createdAt: fromTimestamp(data.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audit_logs');
  }
}

// ==================== CLIENT RESILIENCE SNAPSHOT CACHES ====================

function stripHeavyLessonGalleriesOnly(course: Course): Course {
  return {
    ...course,
    units: Array.isArray(course.units)
      ? course.units.map((u: any) => ({
          ...u,
          lessons: Array.isArray(u?.lessons)
            ? u.lessons.map((l: any) => ({
                ...l,
                thumbnailUrl:
                  l?.thumbnailUrl && String(l.thumbnailUrl).length <= 90000 ? l.thumbnailUrl : '',
                images: Array.isArray(l?.images)
                  ? l.images.filter((img: string) => typeof img === 'string' && !img.startsWith('data:'))
                  : [],
              }))
            : [],
        }))
      : [],
  };
}

function stripDataUrlsFromCourse(course: Course): Course {
  return {
    ...course,
    thumbnailUrl: course.thumbnailUrl?.startsWith('data:') ? '' : course.thumbnailUrl,
    units: Array.isArray(course.units)
      ? course.units.map((u: any) => ({
          ...u,
          lessons: Array.isArray(u?.lessons)
            ? u.lessons.map((l: any) => ({
                ...l,
                thumbnailUrl: l?.thumbnailUrl?.startsWith?.('data:') ? '' : l?.thumbnailUrl,
                images: Array.isArray(l?.images)
                  ? l.images.filter((img: string) => typeof img === 'string' && !img.startsWith('data:'))
                  : [],
              }))
            : [],
        }))
      : [],
  };
}

export function readEduSnapshot(): { subjects: any[]; courses: Course[]; savedAt?: number } {
  try {
    const raw = localStorage.getItem(EDU_SNAPSHOT_KEY);
    if (!raw) return { subjects: [], courses: [] };
    const parsed = JSON.parse(raw);
    return {
      subjects: Array.isArray(parsed?.subjects) ? parsed.subjects : [],
      courses: Array.isArray(parsed?.courses) ? parsed.courses : [],
      savedAt: Number(parsed?.savedAt || 0),
    };
  } catch {
    return { subjects: [], courses: [] };
  }
}

export async function readFullEduSnapshot(): Promise<{ subjects: any[]; courses: Course[]; savedAt?: number }> {
  const ls = readEduSnapshot();
  const idb = await readJsonSnapshotIdb<{ subjects?: any[]; courses?: Course[]; savedAt?: number }>(EDU_SNAPSHOT_KEY);
  if (!idb) return ls;
  const idbCourses = Array.isArray(idb.courses) ? idb.courses : [];
  const idbSubjects = Array.isArray(idb.subjects) ? idb.subjects : [];
  const map = new Map<string, Course>();
  for (const c of ls.courses) {
    if (c?.id) map.set(c.id, c);
  }
  for (const c of idbCourses) {
    if (c?.id) map.set(c.id, mergeCourseRecord(map.get(c.id), c));
  }
  const mergedCourses = Array.from(map.values());
  if ((idb.savedAt || 0) >= (ls.savedAt || 0) || idbCourses.length >= ls.courses.length) {
    return {
      subjects: idbSubjects.length ? idbSubjects : ls.subjects,
      courses: mergedCourses,
      savedAt: Math.max(Number(idb.savedAt || 0), Number(ls.savedAt || 0)),
    };
  }
  return {
    subjects: ls.subjects.length ? ls.subjects : idbSubjects,
    courses: mergedCourses,
    savedAt: Math.max(Number(idb.savedAt || 0), Number(ls.savedAt || 0)),
  };
}

export function writeEduSnapshot(subjects: any[], courses: Course[]): void {
  const savedAt = Date.now();
  void saveJsonSnapshotIdb(EDU_SNAPSHOT_KEY, { subjects, courses, savedAt });
  try {
    localStorage.setItem(EDU_SNAPSHOT_KEY, JSON.stringify({ subjects, courses, savedAt }));
  } catch {
    try {
      const keepCoverCourses = (Array.isArray(courses) ? courses : []).map(stripHeavyLessonGalleriesOnly);
      localStorage.setItem(
        EDU_SNAPSHOT_KEY,
        JSON.stringify({ subjects, courses: keepCoverCourses, savedAt })
      );
    } catch {
      try {
        const compactSubjects = (Array.isArray(subjects) ? subjects : []).map((s) => ({
          ...s,
          coverImageUrl: s?.coverImageUrl?.startsWith?.('data:') ? '' : s?.coverImageUrl,
        }));
        const compactCourses = (Array.isArray(courses) ? courses : []).map(stripDataUrlsFromCourse);
        localStorage.setItem(
          EDU_SNAPSHOT_KEY,
          JSON.stringify({ subjects: compactSubjects, courses: compactCourses, savedAt })
        );
      } catch {
        // IndexedDB still keeps the full unstripped snapshot safely
      }
    }
  }
}

export function readExamsSnapshot(): { exams: any[]; attempts: any[]; savedAt?: number } {
  try {
    const raw = localStorage.getItem(EXAMS_SNAPSHOT_KEY);
    if (!raw) return { exams: [], attempts: [] };
    const parsed = JSON.parse(raw);
    return {
      exams: Array.isArray(parsed?.exams) ? parsed.exams : [],
      attempts: Array.isArray(parsed?.attempts) ? parsed.attempts : [],
      savedAt: Number(parsed?.savedAt || 0),
    };
  } catch {
    return { exams: [], attempts: [] };
  }
}

export async function readFullExamsSnapshot(): Promise<{ exams: any[]; attempts: any[]; savedAt?: number }> {
  const ls = readExamsSnapshot();
  const idb = await readJsonSnapshotIdb<{ exams?: any[]; attempts?: any[]; savedAt?: number }>(EXAMS_SNAPSHOT_KEY);
  if (!idb) return ls;
  const idbExams = Array.isArray(idb.exams) ? idb.exams : [];
  const idbAttempts = Array.isArray(idb.attempts) ? idb.attempts : [];
  if ((idb.savedAt || 0) >= (ls.savedAt || 0) || idbExams.length >= ls.exams.length) {
    return {
      exams: idbExams.length ? idbExams : ls.exams,
      attempts: idbAttempts.length ? idbAttempts : ls.attempts,
      savedAt: idb.savedAt || ls.savedAt,
    };
  }
  return ls;
}

export function writeExamsSnapshot(exams: any[], attempts: any[]): void {
  const savedAt = Date.now();
  void saveJsonSnapshotIdb(EXAMS_SNAPSHOT_KEY, { exams, attempts, savedAt });
  try {
    localStorage.setItem(EXAMS_SNAPSHOT_KEY, JSON.stringify({ exams, attempts, savedAt }));
  } catch {
    try {
      const compactExams = (Array.isArray(exams) ? exams : []).map((ex) => ({
        ...ex,
        sections: compactExamSectionsForCloud(ex.sections || []).map((sec: any) => ({
          ...sec,
          questions: (sec.questions || []).map((q: any) => ({
            ...q,
            questionImageUrl: q.questionImageUrl?.startsWith?.('data:') ? '' : q.questionImageUrl,
            modelAnswerImageUrl: q.modelAnswerImageUrl?.startsWith?.('data:') ? '' : q.modelAnswerImageUrl,
            choiceImages: undefined,
          })),
        })),
      }));
      const compactAttempts = (Array.isArray(attempts) ? attempts : []).slice(0, 60).map((att) => ({
        ...att,
        answerImages: {},
      }));
      localStorage.setItem(
        EXAMS_SNAPSHOT_KEY,
        JSON.stringify({ exams: compactExams, attempts: compactAttempts, savedAt })
      );
    } catch {
      // IndexedDB still keeps the full unstripped snapshot safely
    }
  }
}

export function readAdminUsersSnapshot(): { users: UserProfile[]; roles: RoleDefinition[] } {
  try {
    const raw = localStorage.getItem(ADMIN_SNAPSHOT_KEY);
    if (!raw) return { users: [], roles: [] };
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed?.users) ? parsed.users : [],
      roles: Array.isArray(parsed?.roles) ? parsed.roles : [],
    };
  } catch {
    return { users: [], roles: [] };
  }
}

export function writeAdminUsersSnapshot(users: UserProfile[], roles: RoleDefinition[]): void {
  try {
    const compactUsers = users.map((u) => ({
      ...u,
      avatarUrl: u.avatarUrl?.startsWith('data:') ? '' : u.avatarUrl,
      coverUrl: u.coverUrl?.startsWith('data:') ? '' : u.coverUrl,
    }));
    localStorage.setItem(ADMIN_SNAPSHOT_KEY, JSON.stringify({ users: compactUsers, roles, savedAt: Date.now() }));
  } catch {
    // ignore
  }
}

export function readConfigSnapshot(): PlatformConfig | null {
  try {
    const raw = localStorage.getItem(CONFIG_SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as PlatformConfig) : null;
  } catch {
    return null;
  }
}

export function writeConfigSnapshot(config: PlatformConfig): void {
  try {
    localStorage.setItem(CONFIG_SNAPSHOT_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function readFilesSnapshot(): { files: FileAsset[]; folders: any[]; savedAt?: number } {
  try {
    const raw = localStorage.getItem(FILES_SNAPSHOT_KEY);
    if (!raw) return { files: [], folders: [] };
    const parsed = JSON.parse(raw);
    return {
      files: Array.isArray(parsed?.files) ? parsed.files : [],
      folders: Array.isArray(parsed?.folders) ? parsed.folders : [],
      savedAt: Number(parsed?.savedAt || 0),
    };
  } catch {
    return { files: [], folders: [] };
  }
}

export async function readFullFilesSnapshot(): Promise<{ files: FileAsset[]; folders: any[]; savedAt?: number }> {
  const ls = readFilesSnapshot();
  const idb = await readJsonSnapshotIdb<{ files?: FileAsset[]; folders?: any[]; savedAt?: number }>(FILES_SNAPSHOT_KEY);
  if (!idb) return ls;
  const idbFiles = Array.isArray(idb.files) ? idb.files : [];
  const idbFolders = Array.isArray(idb.folders) ? idb.folders : [];
  if ((idb.savedAt || 0) >= (ls.savedAt || 0) || idbFiles.length >= ls.files.length) {
    return {
      files: idbFiles.length ? idbFiles : ls.files,
      folders: idbFolders.length ? idbFolders : ls.folders,
      savedAt: idb.savedAt || ls.savedAt,
    };
  }
  return ls;
}

export function writeFilesSnapshot(files: FileAsset[], folders: any[]): void {
  const savedAt = Date.now();
  void saveJsonSnapshotIdb(FILES_SNAPSHOT_KEY, { files, folders, savedAt });
  try {
    const compactFiles = (Array.isArray(files) ? files : []).slice(0, 120).map((f) => ({
      ...f,
      thumbnailUrl: f.thumbnailUrl?.startsWith('data:') ? '' : f.thumbnailUrl,
    }));
    localStorage.setItem(FILES_SNAPSHOT_KEY, JSON.stringify({ files: compactFiles, folders, savedAt }));
  } catch {
    // IndexedDB keeps full snapshot safely
  }
}

export function readAssignmentsSnapshot(): { assignments: any[]; submissions: any[]; savedAt?: number } {
  try {
    const raw = localStorage.getItem(ASSIGNMENTS_SNAPSHOT_KEY);
    if (!raw) return { assignments: [], submissions: [] };
    const parsed = JSON.parse(raw);
    return {
      assignments: Array.isArray(parsed?.assignments) ? parsed.assignments : [],
      submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
      savedAt: Number(parsed?.savedAt || 0),
    };
  } catch {
    return { assignments: [], submissions: [] };
  }
}

export async function readFullAssignmentsSnapshot(): Promise<{ assignments: any[]; submissions: any[]; savedAt?: number }> {
  const ls = readAssignmentsSnapshot();
  const idb = await readJsonSnapshotIdb<{ assignments?: any[]; submissions?: any[]; savedAt?: number }>(
    ASSIGNMENTS_SNAPSHOT_KEY
  );
  if (!idb) return ls;
  return {
    assignments: Array.isArray(idb.assignments) && idb.assignments.length ? idb.assignments : ls.assignments,
    submissions: Array.isArray(idb.submissions) && idb.submissions.length ? idb.submissions : ls.submissions,
    savedAt: idb.savedAt || ls.savedAt,
  };
}

export function writeAssignmentsSnapshot(assignments: any[], submissions: any[]): void {
  const savedAt = Date.now();
  void saveJsonSnapshotIdb(ASSIGNMENTS_SNAPSHOT_KEY, { assignments, submissions, savedAt });
  try {
    localStorage.setItem(
      ASSIGNMENTS_SNAPSHOT_KEY,
      JSON.stringify({
        assignments: (assignments || []).slice(0, 100),
        submissions: (submissions || []).slice(0, 120),
        savedAt,
      })
    );
  } catch {
    // ignore
  }
}

export function readCommunitySnapshot(): {
  posts: any[];
  conversations: any[];
  messages: Record<string, any[]>;
  savedAt?: number;
} {
  try {
    const raw = localStorage.getItem(COMMUNITY_SNAPSHOT_KEY);
    if (!raw) return { posts: [], conversations: [], messages: {} };
    const parsed = JSON.parse(raw);
    return {
      posts: Array.isArray(parsed?.posts) ? parsed.posts : [],
      conversations: Array.isArray(parsed?.conversations) ? parsed.conversations : [],
      messages: parsed?.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
      savedAt: Number(parsed?.savedAt || 0),
    };
  } catch {
    return { posts: [], conversations: [], messages: {} };
  }
}

export async function readFullCommunitySnapshot(): Promise<{
  posts: any[];
  conversations: any[];
  messages: Record<string, any[]>;
  savedAt?: number;
}> {
  const ls = readCommunitySnapshot();
  const idb = await readJsonSnapshotIdb<{
    posts?: any[];
    conversations?: any[];
    messages?: Record<string, any[]>;
    savedAt?: number;
  }>(COMMUNITY_SNAPSHOT_KEY);
  if (!idb) return ls;
  return {
    posts: Array.isArray(idb.posts) && idb.posts.length ? idb.posts : ls.posts,
    conversations:
      Array.isArray(idb.conversations) && idb.conversations.length ? idb.conversations : ls.conversations,
    messages: idb.messages && Object.keys(idb.messages).length ? idb.messages : ls.messages,
    savedAt: idb.savedAt || ls.savedAt,
  };
}

export function writeCommunitySnapshot(
  posts: any[],
  conversations: any[],
  messages: Record<string, any[]>
): void {
  const savedAt = Date.now();
  void saveJsonSnapshotIdb(COMMUNITY_SNAPSHOT_KEY, { posts, conversations, messages, savedAt });
  try {
    const compactPosts = (Array.isArray(posts) ? posts : []).slice(0, 60).map((p) => ({
      ...p,
      imageUrl: p?.imageUrl?.startsWith?.('data:') ? '' : p?.imageUrl,
    }));
    localStorage.setItem(
      COMMUNITY_SNAPSHOT_KEY,
      JSON.stringify({ posts: compactPosts, conversations, messages, savedAt })
    );
  } catch {
    // IndexedDB holds full snapshot
  }
}

export function readSupportSnapshot(): { threads: any[]; savedAt?: number } {
  try {
    const raw = localStorage.getItem(SUPPORT_SNAPSHOT_KEY);
    if (!raw) return { threads: [] };
    const parsed = JSON.parse(raw);
    return {
      threads: Array.isArray(parsed?.threads) ? parsed.threads : [],
      savedAt: Number(parsed?.savedAt || 0),
    };
  } catch {
    return { threads: [] };
  }
}

export function writeSupportSnapshot(threads: any[]): void {
  const savedAt = Date.now();
  void saveJsonSnapshotIdb(SUPPORT_SNAPSHOT_KEY, { threads, savedAt });
  try {
    localStorage.setItem(SUPPORT_SNAPSHOT_KEY, JSON.stringify({ threads: (threads || []).slice(0, 40), savedAt }));
  } catch {
    // ignore
  }
}
