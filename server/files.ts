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
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  'application/octet-stream',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/svg+xml',
  'image/heic',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-msvideo',
  'video/x-matroska',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
  'audio/webm',
  'audio/mp4',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
]);

function isMimeAllowed(mime: string): boolean {
  const clean = String(mime || '').toLowerCase().trim();
  if (!clean) return true;
  if (ALLOWED_MIME_TYPES.has(clean)) return true;
  return (
    clean.startsWith('image/') ||
    clean.startsWith('video/') ||
    clean.startsWith('audio/') ||
    clean.startsWith('text/')
  );
}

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

// Upload file (no artificial file size or quota restrictions)
router.post('/upload', requireAuth, (req: AuthenticatedRequest, res) => {
  const {
    title,
    fileName,
    mimeType,
    base64Data,
    externalLocalUrl,
    sizeBytes: reportedSizeBytes,
    category,
    stage,
    folderId,
    visibility,
    textContent,
  } = req.body || {};
  const cleanMime = String(mimeType || 'application/octet-stream').trim();
  if (!title || (!base64Data && !externalLocalUrl)) {
    res.status(400).json({ error: 'بيانات الملف مطلوبة.' });
    return;
  }
  if (!isMimeAllowed(cleanMime)) {
    res.status(400).json({ error: 'صيغة الملف غير مسموح بها أمنياً.' });
    return;
  }

  const db = getDB();
  const user = db.users[req.user!.uid];
  const id = `file_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const ext = String(fileName || 'file.bin').split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10) || 'bin';
  const storedName = `${id}.${ext}`;

  let actualBytes = Number(reportedSizeBytes) || 0;
  let extractedPreview = String(textContent || '').slice(0, 10000);
  let resolvedDownloadUrl = `/api/files/${id}/content`;

  if (externalLocalUrl && String(externalLocalUrl).startsWith('idb://')) {
    resolvedDownloadUrl = String(externalLocalUrl);
  } else {
    const buffer = Buffer.from(String(base64Data || ''), 'base64');
    actualBytes = buffer.byteLength;
    const targetPath = safeResolveInDir(UPLOADS_DIR, storedName);
    fs.writeFileSync(targetPath, buffer);
    if (!extractedPreview && (cleanMime === 'text/plain' || cleanMime === 'text/markdown' || cleanMime === 'text/csv')) {
      extractedPreview = buffer.toString('utf8').slice(0, 10000);
    }
  }

  const record = {
    id,
    title: String(title).slice(0, 180),
    fileName: String(fileName || storedName).slice(0, 180),
    storedName,
    category: String(category || 'ملفات تعليمية').slice(0, 64),
    stage: String(stage || 'عام').slice(0, 64),
    folderId: String(folderId || 'folder_root'),
    mimeType: cleanMime,
    sizeBytes: actualBytes,
    textPreview: extractedPreview,
    ownerUid: req.user!.uid,
    ownerName: req.user!.displayName,
    ownerAiId: req.user!.aiId,
    visibility: visibility === 'private' ? 'private' : 'public',
    favoritedBy: [] as string[],
    recentViewedBy: [] as string[],
    downloadsCount: 0,
    downloadUrl: resolvedDownloadUrl,
    createdAt: new Date().toISOString(),
  };

  db.files.unshift(record);
  if (user) {
    user.storageUsedBytes += actualBytes;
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
