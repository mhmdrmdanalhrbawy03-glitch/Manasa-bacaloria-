import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { optionalAuth, requireAuth, type AuthenticatedRequest } from './auth.ts';
import { UPLOADS_DIR, getDB, safeResolveInDir, saveDB } from './store.ts';

const router = Router();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/png',
  'image/jpeg',
  'image/webp',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/webm',
  'text/plain',
  'text/markdown',
]);

// List files with filtering, pagination, and in-content search
router.get('/', optionalAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const uid = req.user?.uid || '';
  const isMod = Boolean(req.user && req.user.tier >= 1 && req.user.tier <= 6);

  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();
  const stage = String(req.query.stage || '').trim();
  const folderId = String(req.query.folderId || '').trim();
  const onlyFavorites = req.query.favorites === 'true';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 18));

  const visible = db.files.filter((f) => {
    if (f.visibility === 'public' || f.ownerUid === uid || isMod) return true;
    return false;
  });

  const filtered = visible.filter((f) => {
    if (category && category !== 'الكل' && f.category !== category) return false;
    if (stage && stage !== 'الكل' && f.stage !== stage) return false;
    if (folderId && folderId !== 'all' && f.folderId !== folderId) return false;
    if (onlyFavorites && !(f.favoritedBy || []).includes(uid)) return false;
    if (q) {
      const hay = `${f.title} ${f.category} ${f.stage} ${f.textPreview || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  const visibleFolders = db.folders.filter((fl) => fl.ownerUid === 'SYSTEM' || fl.ownerUid === uid || isMod);
  res.json({ files: items, folders: visibleFolders, total, page, pageSize });
});

// Create folder
router.post('/folders', requireAuth, (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name || name.length > 80) {
    res.status(400).json({ error: 'اسم المجلد غير صالح.' });
    return;
  }
  const db = getDB();
  const folder = {
    id: `fld_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name,
    ownerUid: req.user!.uid,
    parentId: req.body?.parentId || null,
    createdAt: new Date().toISOString(),
  };
  db.folders.push(folder);
  saveDB(db);
  res.status(201).json({ folder });
});

// Upload file (base64 payload up to 15MB)
router.post('/upload', requireAuth, (req: AuthenticatedRequest, res) => {
  const { title, fileName, mimeType, base64Data, category, stage, folderId, visibility, textContent } = req.body || {};
  if (!title || !mimeType || !base64Data) {
    res.status(400).json({ error: 'بيانات الملف مطلوبة.' });
    return;
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    res.status(400).json({ error: 'نوع الملف غير مدعوم. الأنواع المدعومة: PDF, Word, PowerPoint, صور, صوتيات, نصوص.' });
    return;
  }

  const buffer = Buffer.from(String(base64Data), 'base64');
  if (buffer.byteLength > 15 * 1024 * 1024) {
    res.status(413).json({ error: 'الحد الأقصى لحجم الملف الواحد هو 15 ميجابايت.' });
    return;
  }

  const db = getDB();
  const user = db.users[req.user!.uid];
  if (user && user.storageUsedBytes + buffer.byteLength > user.storageQuotaBytes) {
    res.status(403).json({ error: 'تجاوزت المساحة التخزينية المخصصة لحسابك.' });
    return;
  }

  const id = `file_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const ext = String(fileName || 'file.bin').split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'bin';
  const storedName = `${id}.${ext}`;
  const targetPath = safeResolveInDir(UPLOADS_DIR, storedName);
  fs.writeFileSync(targetPath, buffer);

  let extractedPreview = String(textContent || '').slice(0, 10000);
  if (!extractedPreview && (mimeType === 'text/plain' || mimeType === 'text/markdown')) {
    extractedPreview = buffer.toString('utf8').slice(0, 10000);
  }

  const record = {
    id,
    title: String(title).slice(0, 180),
    fileName: String(fileName || storedName).slice(0, 180),
    storedName,
    category: String(category || 'ملفات تعليمية').slice(0, 64),
    stage: String(stage || 'عام').slice(0, 64),
    folderId: String(folderId || 'folder_root'),
    mimeType,
    sizeBytes: buffer.byteLength,
    textPreview: extractedPreview,
    ownerUid: req.user!.uid,
    ownerName: req.user!.displayName,
    ownerAiId: req.user!.aiId,
    visibility: visibility === 'private' ? 'private' : 'public',
    favoritedBy: [] as string[],
    recentViewedBy: [] as string[],
    downloadsCount: 0,
    downloadUrl: `/api/files/${id}/content`,
    createdAt: new Date().toISOString(),
  };

  db.files.unshift(record);
  if (user) {
    user.storageUsedBytes += buffer.byteLength;
    user.updatedAt = new Date().toISOString();
  }
  saveDB(db);
  res.status(201).json({ file: record });
});

// Toggle favorite or mark recent
router.post('/:id/favorite', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const uid = req.user!.uid;
  file.favoritedBy = file.favoritedBy || [];
  const idx = file.favoritedBy.indexOf(uid);
  if (idx >= 0) file.favoritedBy.splice(idx, 1);
  else file.favoritedBy.push(uid);
  saveDB(db);
  res.json({ favorited: idx < 0, favoritedBy: file.favoritedBy });
});

// Preview or Download file content safely
router.get('/:id/content', optionalAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const uid = req.user?.uid || '';
  const isMod = Boolean(req.user && req.user.tier >= 1 && req.user.tier <= 6);
  if (file.visibility === 'private' && file.ownerUid !== uid && !isMod) {
    res.status(403).json({ error: 'لا تملك صلاحية الوصول لهذا الملف الخاص.' });
    return;
  }

  try {
    const filePath = safeResolveInDir(UPLOADS_DIR, file.storedName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'الملف الفعلي غير موجود على الخادم.' });
      return;
    }
    if (req.query.download === '1') {
      file.downloadsCount = (file.downloadsCount || 0) + 1;
      saveDB(db);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName || file.storedName)}`);
    } else {
      res.setHeader('Content-Disposition', 'inline');
    }
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.status(400).json({ error: 'مسار الملف غير صالح.' });
  }
});

// Update file metadata (title / visibility / category)
router.patch('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const file = db.files.find((f) => f.id === req.params.id);
  if (!file) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const canEdit = file.ownerUid === req.user!.uid || req.user!.tier === 1 || req.permissions?.canEditFiles;
  if (!canEdit) {
    res.status(403).json({ error: 'ليس لديك صلاحية تعديل هذا الملف.' });
    return;
  }
  const { title, visibility, category } = req.body || {};
  if (typeof title === 'string' && title.trim().length > 0) {
    file.title = title.trim().slice(0, 180);
  }
  if (visibility === 'public' || visibility === 'private') {
    file.visibility = visibility;
  }
  if (typeof category === 'string' && category.trim().length > 0) {
    file.category = category.trim().slice(0, 64);
  }
  saveDB(db);
  res.json({ file });
});

// Delete file
router.delete('/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDB();
  const idx = db.files.findIndex((f) => f.id === req.params.id);
  if (idx < 0) {
    res.status(404).json({ error: 'الملف غير موجود.' });
    return;
  }
  const file = db.files[idx];
  const canDelete = file.ownerUid === req.user!.uid || req.user!.tier === 1 || req.permissions?.canDeleteContent || req.permissions?.canEditFiles;
  if (!canDelete) {
    res.status(403).json({ error: 'ليس لديك صلاحية حذف هذا الملف.' });
    return;
  }
  try {
    const p = safeResolveInDir(UPLOADS_DIR, file.storedName);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore missing file on disk
  }
  const owner = db.users[file.ownerUid];
  if (owner) {
    owner.storageUsedBytes = Math.max(0, owner.storageUsedBytes - (file.sizeBytes || 0));
  }
  db.files.splice(idx, 1);
  saveDB(db);
  res.json({ deleted: true });
});

export default router;
